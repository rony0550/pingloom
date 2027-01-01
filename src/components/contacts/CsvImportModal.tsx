import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react';
import type {
  ContactCustomFieldRecord,
  ContactImportJobRecord,
  CsvDuplicateMode,
  LeadStatusStageConfig,
} from '../../../packages/shared/src/index.ts';
import { ApiClientError, apiClient } from '../../services/api.ts';
import { Button } from '../ui/button.tsx';

const TARGET_FIELD_OPTIONS = [
  { value: '', label: 'Ignore column' },
  { value: 'phoneNumber', label: 'Phone Number (Required)' },
  { value: 'displayName', label: 'Full Name' },
  { value: 'email', label: 'Email' },
  { value: 'companyName', label: 'Company' },
  { value: 'location', label: 'Location / Country' },
  { value: 'leadStatus', label: 'Lead Status' },
  { value: 'source', label: 'Source' },
  { value: 'optInStatus', label: 'WhatsApp Opt-In Status' },
  { value: 'tags', label: 'Tags (; or , separated)' },
  { value: 'notes', label: 'Notes' },
];

export function CsvImportModal({
  tenantId,
  stages,
  customFields,
  onClose,
  onImported,
}: {
  tenantId: string;
  stages: LeadStatusStageConfig[];
  customFields: ContactCustomFieldRecord[];
  onClose: () => void;
  onImported: () => void;
}) {
  const [fileName, setFileName] = useState('contacts.csv');
  const [csvContent, setCsvContent] = useState('');
  const [duplicateMode, setDuplicateMode] = useState<CsvDuplicateMode>('skip');
  const [defaultLeadStatus, setDefaultLeadStatus] = useState('NEW');
  const [defaultTagsInput, setDefaultTagsInput] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{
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
  } | null>(null);
  const [completedJob, setCompletedJob] = useState<ContactImportJobRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    setFileName(file.name);
    const text = await file.text();
    setCsvContent(text);
    setPreview(null);
    setCompletedJob(null);
  };

  const runPreview = async () => {
    if (!csvContent.trim()) {
      setError('Upload a CSV file or paste CSV data first.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.importContactsCsv(
        {
          fileName,
          csvContent,
          duplicateMode,
          columnMapping,
          defaultLeadStatus,
          defaultTags: defaultTagsInput
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          dryRun: true,
        },
        tenantId,
      );
      if (res.dryRun) {
        setHeaders(res.headers);
        setColumnMapping(
          Object.keys(columnMapping).length > 0 ? columnMapping : res.suggestedMapping,
        );
        setPreview({
          totalRows: res.totalRows,
          validRows: res.validRows,
          invalidRows: res.invalidRows,
          sampleRows: res.sampleRows,
          errors: res.errors,
        });
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to parse CSV content.');
    } finally {
      setLoading(false);
    }
  };

  const executeImport = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.importContactsCsv(
        {
          fileName,
          csvContent,
          duplicateMode,
          columnMapping,
          defaultLeadStatus,
          defaultTags: defaultTagsInput
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          dryRun: false,
        },
        tenantId,
      );
      if (!res.dryRun) {
        setCompletedJob(res.job);
        onImported();
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'CSV import failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-3xl max-h-[90dvh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-emerald-700" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">Import Contacts from CSV</h2>
              <p className="text-xs text-slate-500">
                Upload a CSV spreadsheet, map columns, validate phone numbers, and choose duplicate rules.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {completedJob ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
                <div className="flex items-center gap-2 text-emerald-800 font-semibold text-sm">
                  <CheckCircle2 className="h-5 w-5" />
                  <span>Import Completed ({completedJob.fileName})</span>
                </div>
                <p className="text-xs text-emerald-700">
                  Processed {completedJob.processedRows} of {completedJob.totalRows} rows.
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'Created', value: completedJob.createdCount, color: 'text-emerald-700' },
                  { label: 'Updated', value: completedJob.updatedCount, color: 'text-slate-900' },
                  { label: 'Skipped', value: completedJob.skippedCount, color: 'text-slate-600' },
                  { label: 'Failed', value: completedJob.failedCount, color: 'text-red-700' },
                ].map((stat) => (
                  <div key={stat.label} className="border border-slate-200 rounded-lg p-3">
                    <p className="text-xs text-slate-500">{stat.label}</p>
                    <p className={`text-xl font-bold mt-1 ${stat.color}`}>{stat.value}</p>
                  </div>
                ))}
              </div>
              {completedJob.errorSummary && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  <strong>Row Warnings:</strong> {completedJob.errorSummary}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Duplicate Phone Handling
                  </label>
                  <select
                    value={duplicateMode}
                    onChange={(e) => setDuplicateMode(e.target.value as CsvDuplicateMode)}
                    className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs bg-white"
                  >
                    <option value="skip">Skip existing contacts</option>
                    <option value="update">Update existing contacts</option>
                    <option value="new_only">Import new only</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Default Lead Status
                  </label>
                  <select
                    value={defaultLeadStatus}
                    onChange={(e) => setDefaultLeadStatus(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs bg-white"
                  >
                    {stages.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label} ({s.key})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Default Tags (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={defaultTagsInput}
                    onChange={(e) => setDefaultTagsInput(e.target.value)}
                    placeholder="imported, q4_campaign"
                    className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">CSV File or Content</label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 cursor-pointer hover:underline">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload .csv file</span>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={(e) => void handleFileUpload(e)}
                      className="hidden"
                    />
                  </label>
                </div>
                <textarea
                  rows={5}
                  value={csvContent}
                  onChange={(e) => {
                    setCsvContent(e.target.value);
                    setPreview(null);
                  }}
                  placeholder={`name,phone,email,lead_status,tags\nAlex Morgan,+15551234567,alex@acme.com,QUALIFIED,vip;inbound`}
                  className="w-full rounded-lg border border-slate-200 p-3 text-xs font-mono bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none"
                />
              </div>

              {headers.length > 0 && (
                <div className="border border-slate-200 rounded-lg p-3.5 space-y-2.5 bg-slate-50">
                  <p className="text-xs font-semibold text-slate-800">Column Mapping</p>
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    {headers.map((header) => (
                      <div key={header} className="flex items-center gap-2">
                        <span className="text-xs font-mono text-slate-600 truncate w-36 shrink-0">
                          {header}
                        </span>
                        <select
                          value={columnMapping[header] ?? ''}
                          onChange={(e) =>
                            setColumnMapping((prev) => ({ ...prev, [header]: e.target.value }))
                          }
                          className="flex-1 h-8 rounded border border-slate-200 bg-white px-2 text-xs"
                        >
                          {TARGET_FIELD_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                          {customFields.map((cf) => (
                            <option key={cf.id} value={`custom.${cf.fieldKey}`}>
                              Custom: {cf.label} ({cf.fieldKey})
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {preview && (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      Validation Preview ({preview.totalRows} rows)
                    </span>
                    <span className="text-slate-600">
                      <strong className="text-emerald-700">{preview.validRows} valid</strong> ·{' '}
                      <strong className={preview.invalidRows > 0 ? 'text-red-700' : 'text-slate-600'}>
                        {preview.invalidRows} invalid
                      </strong>
                    </span>
                  </div>
                  <div className="max-h-44 overflow-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-1.5">Row</th>
                          <th className="px-3 py-1.5">Phone</th>
                          <th className="px-3 py-1.5">Name</th>
                          <th className="px-3 py-1.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {preview.sampleRows.map((r) => (
                          <tr key={r.rowNumber}>
                            <td className="px-3 py-1.5 font-mono text-slate-500">{r.rowNumber}</td>
                            <td className="px-3 py-1.5 font-mono">{r.phoneNumber || '—'}</td>
                            <td className="px-3 py-1.5">{r.displayName || '—'}</td>
                            <td className="px-3 py-1.5">
                              {r.valid ? (
                                <span className="text-emerald-700 font-medium">Valid</span>
                              ) : (
                                <span className="text-red-700">{r.error}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>
            {completedJob ? 'Done' : 'Cancel'}
          </Button>
          {!completedJob && (
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={loading || !csvContent.trim()}
                onClick={() => void runPreview()}
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Validate & Preview</span>
              </Button>
              <Button
                size="sm"
                disabled={loading || !csvContent.trim()}
                onClick={() => void executeImport()}
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Import Contacts</span>
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
