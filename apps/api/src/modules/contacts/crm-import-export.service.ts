import type { Queue } from 'bullmq';
import {
  CONTACT_OPT_IN_STATUSES,
  CONTACT_SOURCES,
  type ContactImportJobRecord,
  type ContactImportRowRecord,
  type ContactOptInStatus,
  type ContactRecord,
  type ContactSource,
  type CsvDuplicateMode,
} from '../../../../../packages/shared/src/index.ts';
import type { AppEnv } from '../../config/env.ts';
import type { DataStore } from '../../services/datastore.interface.ts';
import {
  autoSuggestColumnMapping,
  buildCsvDocument,
  parseCsvText,
} from './crm-csv.util.ts';
import { normalizePhoneNumber, toWaId } from './crm-phone.util.ts';
import type { CrmActorContext, CrmService } from './crm.service.ts';

export interface CsvImportPreviewResult {
  dryRun: true;
  headers: string[];
  suggestedMapping: Record<string, string>;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  sampleRows: Array<{
    rowNumber: number;
    phoneNumber: string | null;
    displayName: string | null;
    email: string | null;
    leadStatus: string | null;
    valid: boolean;
    error: string | null;
  }>;
  errors: Array<{ rowNumber: number; error: string }>;
}

export interface CsvImportExecutionResult {
  dryRun: false;
  job: ContactImportJobRecord;
  rows: ContactImportRowRecord[];
}

export class CrmImportExportService {
  private queue: Queue | null = null;

  constructor(
    private readonly store: DataStore,
    private readonly crmService: CrmService,
    private readonly envConfig: AppEnv,
  ) {}

  private hasRedisQueue(): boolean {
    return Boolean(this.envConfig.REDIS_URL?.trim());
  }

  private getMappedValue(
    row: Record<string, string>,
    mapping: Record<string, string>,
    targetField: string,
  ): string | null {
    for (const [csvHeader, mappedField] of Object.entries(mapping)) {
      if (mappedField === targetField) {
        const val = row[csvHeader]?.trim();
        if (val) return val;
      }
    }
    return null;
  }

  private collectCustomFieldsFromRow(
    row: Record<string, string>,
    mapping: Record<string, string>,
  ): Record<string, unknown> {
    const customFields: Record<string, unknown> = {};
    for (const [csvHeader, mappedField] of Object.entries(mapping)) {
      if (mappedField.startsWith('custom.')) {
        const key = mappedField.slice(7).trim();
        const val = row[csvHeader]?.trim();
        if (key && val) {
          customFields[key] = val;
        }
      }
    }
    return customFields;
  }

  async importCsvContacts(
    tenantId: string,
    input: {
      fileName: string;
      csvContent: string;
      duplicateMode: CsvDuplicateMode;
      columnMapping: Record<string, string>;
      defaultSource: ContactSource;
      defaultLeadStatus: string;
      defaultTags: string[];
      dryRun: boolean;
    },
    actor: CrmActorContext,
  ): Promise<CsvImportPreviewResult | CsvImportExecutionResult> {
    const parsed = parseCsvText(input.csvContent, 5000);
    const customFields = await this.store.listCustomFields(tenantId, actor.token);
    const suggestedMapping = autoSuggestColumnMapping(
      parsed.headers,
      customFields.map((f) => f.fieldKey),
    );
    const activeMapping =
      Object.keys(input.columnMapping).length > 0 ? input.columnMapping : suggestedMapping;

    if (input.dryRun) {
      const sampleRows: CsvImportPreviewResult['sampleRows'] = [];
      const errors: Array<{ rowNumber: number; error: string }> = [];
      let validRows = 0;

      for (const row of parsed.rows) {
        const rawPhone = this.getMappedValue(row.values, activeMapping, 'phoneNumber');
        const displayName = this.getMappedValue(row.values, activeMapping, 'displayName');
        const email = this.getMappedValue(row.values, activeMapping, 'email');
        const leadStatus =
          this.getMappedValue(row.values, activeMapping, 'leadStatus') || input.defaultLeadStatus;

        let error: string | null = null;
        let normalizedPhone: string | null = rawPhone;
        if (!rawPhone) {
          error = 'Missing required phone number';
        } else {
          try {
            normalizedPhone = normalizePhoneNumber(rawPhone);
          } catch (err) {
            error = err instanceof Error ? err.message : 'Invalid phone number';
          }
        }

        if (error) {
          errors.push({ rowNumber: row.rowNumber, error });
        } else {
          validRows += 1;
        }

        if (sampleRows.length < 10) {
          sampleRows.push({
            rowNumber: row.rowNumber,
            phoneNumber: normalizedPhone,
            displayName,
            email,
            leadStatus,
            valid: !error,
            error,
          });
        }
      }

      return {
        dryRun: true,
        headers: parsed.headers,
        suggestedMapping,
        totalRows: parsed.rows.length,
        validRows,
        invalidRows: errors.length,
        sampleRows,
        errors: errors.slice(0, 50),
      };
    }

    const queueMode = this.hasRedisQueue() ? 'bullmq_redis' : 'synchronous_fallback';
    const job = await this.store.createContactImportJob(
      tenantId,
      {
        fileName: input.fileName,
        duplicateMode: input.duplicateMode,
        queueMode,
        totalRows: parsed.rows.length,
        createdBy: actor.actorId,
      },
      actor.token,
    );

    const processed = await this.executeImportJob(
      tenantId,
      job.id,
      parsed.rows,
      activeMapping,
      input,
      actor,
    );

    return {
      dryRun: false,
      job: processed.job,
      rows: processed.rows,
    };
  }

  private async executeImportJob(
    tenantId: string,
    jobId: string,
    rows: Array<{ rowNumber: number; values: Record<string, string> }>,
    mapping: Record<string, string>,
    options: {
      duplicateMode: CsvDuplicateMode;
      defaultSource: ContactSource;
      defaultLeadStatus: string;
      defaultTags: string[];
    },
    actor: CrmActorContext,
  ): Promise<{ job: ContactImportJobRecord; rows: ContactImportRowRecord[] }> {
    await this.store.updateContactImportJob(
      tenantId,
      jobId,
      { status: 'processing' },
      actor.token,
    );

    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    const rowResults: ContactImportRowRecord[] = [];
    const errorMessages: string[] = [];

    for (const row of rows) {
      const rawPhone = this.getMappedValue(row.values, mapping, 'phoneNumber');
      if (!rawPhone) {
        failedCount += 1;
        const msg = `Row ${row.rowNumber}: Missing phone number`;
        errorMessages.push(msg);
        rowResults.push(
          await this.store.recordContactImportRow(
            tenantId,
            {
              jobId,
              rowNumber: row.rowNumber,
              phoneNumber: null,
              status: 'failed',
              contactId: null,
              errorMessage: 'Missing phone number',
            },
            actor.token,
          ),
        );
        continue;
      }

      try {
        const normalizedPhone = normalizePhoneNumber(rawPhone);
        const waId = toWaId(normalizedPhone);
        const existing = await this.store.findContactByPhoneOrWaId(
          tenantId,
          normalizedPhone,
          waId,
          actor.token,
        );

        const displayName = this.getMappedValue(row.values, mapping, 'displayName');
        const email = this.getMappedValue(row.values, mapping, 'email');
        const companyName = this.getMappedValue(row.values, mapping, 'companyName');
        const location = this.getMappedValue(row.values, mapping, 'location');
        const leadStatus =
          this.getMappedValue(row.values, mapping, 'leadStatus') || options.defaultLeadStatus;
        const rawSource = this.getMappedValue(row.values, mapping, 'source');
        const source: ContactSource =
          rawSource && (CONTACT_SOURCES as readonly string[]).includes(rawSource)
            ? (rawSource as ContactSource)
            : options.defaultSource;
        const rawOptIn = this.getMappedValue(row.values, mapping, 'optInStatus');
        const optInStatus: ContactOptInStatus | undefined =
          rawOptIn && (CONTACT_OPT_IN_STATUSES as readonly string[]).includes(rawOptIn)
            ? (rawOptIn as ContactOptInStatus)
            : undefined;
        const notes = this.getMappedValue(row.values, mapping, 'notes');
        const rawTags = this.getMappedValue(row.values, mapping, 'tags');
        const rowTags = rawTags
          ? rawTags
              .split(/[;|,]/)
              .map((t) => t.trim())
              .filter(Boolean)
          : [];
        const combinedTags = Array.from(new Set([...options.defaultTags, ...rowTags]));
        const customFields = this.collectCustomFieldsFromRow(row.values, mapping);

        if (existing) {
          if (options.duplicateMode === 'skip' || options.duplicateMode === 'new_only') {
            skippedCount += 1;
            rowResults.push(
              await this.store.recordContactImportRow(
                tenantId,
                {
                  jobId,
                  rowNumber: row.rowNumber,
                  phoneNumber: normalizedPhone,
                  status: 'skipped',
                  contactId: existing.id,
                  errorMessage: 'Duplicate phone number skipped',
                },
                actor.token,
              ),
            );
            continue;
          }

          const mergedTags = Array.from(new Set([...(existing.tags ?? []), ...combinedTags]));
          const updated = await this.crmService.updateContact(
            tenantId,
            existing.id,
            {
              displayName: displayName ?? undefined,
              email: email ?? undefined,
              companyName: companyName ?? undefined,
              location: location ?? undefined,
              leadStatus: leadStatus ?? undefined,
              notes: notes ?? undefined,
              tags: mergedTags,
              customFields: Object.keys(customFields).length > 0 ? customFields : undefined,
            },
            { ...actor, actorType: 'import' },
          );
          updatedCount += 1;
          rowResults.push(
            await this.store.recordContactImportRow(
              tenantId,
              {
                jobId,
                rowNumber: row.rowNumber,
                phoneNumber: normalizedPhone,
                status: 'updated',
                contactId: updated.id,
                errorMessage: null,
              },
              actor.token,
            ),
          );
          continue;
        }

        const created = await this.crmService.createContact(
          tenantId,
          {
            phoneNumber: normalizedPhone,
            waId,
            displayName,
            email,
            companyName,
            location,
            source,
            leadStatus,
            optInStatus: optInStatus ?? 'unknown',
            optInSource: 'csv_import',
            notes,
            tags: combinedTags,
            customFields,
          },
          { ...actor, actorType: 'import' },
        );
        createdCount += 1;
        rowResults.push(
          await this.store.recordContactImportRow(
            tenantId,
            {
              jobId,
              rowNumber: row.rowNumber,
              phoneNumber: normalizedPhone,
              status: 'created',
              contactId: created.id,
              errorMessage: null,
            },
            actor.token,
          ),
        );
      } catch (err) {
        failedCount += 1;
        const reason = err instanceof Error ? err.message : 'Row import failed';
        errorMessages.push(`Row ${row.rowNumber}: ${reason}`);
        rowResults.push(
          await this.store.recordContactImportRow(
            tenantId,
            {
              jobId,
              rowNumber: row.rowNumber,
              phoneNumber: rawPhone,
              status: 'failed',
              contactId: null,
              errorMessage: reason.slice(0, 380),
            },
            actor.token,
          ),
        );
      }
    }

    const job = await this.store.updateContactImportJob(
      tenantId,
      jobId,
      {
        status: 'completed',
        processedRows: rows.length,
        createdCount,
        updatedCount,
        skippedCount,
        failedCount,
        errorSummary:
          errorMessages.length > 0 ? errorMessages.slice(0, 5).join(' | ').slice(0, 950) : null,
        completedAt: new Date().toISOString(),
      },
      actor.token,
    );

    return { job, rows: rowResults };
  }

  async exportContactsCsv(
    tenantId: string,
    contacts: ContactRecord[],
    selectedCustomFieldKeys?: string[],
    token?: string,
  ): Promise<{ fileName: string; csv: string; count: number }> {
    const allCustomFields = await this.store.listCustomFields(tenantId, token);
    const customFieldsToExport = selectedCustomFieldKeys?.length
      ? allCustomFields.filter((f) => selectedCustomFieldKeys.includes(f.fieldKey))
      : allCustomFields;

    const headers = [
      'id',
      'displayName',
      'phoneNumber',
      'email',
      'companyName',
      'leadStatus',
      'source',
      'location',
      'tags',
      'optInStatus',
      'assignedAgentName',
      'notes',
      'createdAt',
      'lastSeenAt',
      ...customFieldsToExport.map((cf) => `custom.${cf.fieldKey}`),
    ];

    const rows = contacts.map((c) => [
      c.id,
      c.displayName || c.profileName || '',
      c.phoneNumber,
      c.email || '',
      c.companyName || '',
      c.leadStatus || 'NEW',
      c.source || 'whatsapp',
      c.location || '',
      (c.tags ?? []).join('; '),
      c.optInStatus,
      c.assignedAgentName || '',
      c.notes || '',
      c.createdAt,
      c.lastSeenAt || '',
      ...customFieldsToExport.map((cf) => c.customFields?.[cf.fieldKey] ?? ''),
    ]);

    const csv = buildCsvDocument(headers, rows);
    const dateSlug = new Date().toISOString().slice(0, 10);
    return {
      fileName: `contacts-export-${dateSlug}.csv`,
      csv,
      count: contacts.length,
    };
  }

  async close(): Promise<void> {
    if (this.queue) {
      await this.queue.close();
      this.queue = null;
    }
  }
}
