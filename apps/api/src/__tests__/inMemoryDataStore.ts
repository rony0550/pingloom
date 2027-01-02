import crypto from 'node:crypto';
import {
  KNOWLEDGE_BASE_CATEGORIES,
  KNOWLEDGE_SOURCE_TYPES,
} from '../../../../packages/shared/src/index.ts';
import type {
  ActivityEvent,
  AIAssignmentStatus,
  AIBotKnowledgeBaseRecord,
  AIBotPersonality,
  AIBotPhoneAssignmentRecord,
  AIBotSettingsRecord,
  AIBotStatus,
  AIBotSummary,
  AIBotType,
  AIBotUsageRecord,
  AIBotUsageSummary,
  AIProviderId,
  AISupportedLanguage,
  BillingOrderRecord,
  BillingOrderStatus,
  PaidSubscriptionPlan,
  AutomationExecutionRecord,
  AutomationExecutionStatus,
  AutomationNodeExecutionRecord,
  AutomationNodeExecutionStatus,
  AutomationNodeType,
  AutomationRecord,
  AutomationScheduleRecord,
  AutomationScheduleStatus,
  AutomationStatus,
  AutomationTriggerRecord,
  AutomationTriggerType,
  AutomationVersionRecord,
  ContactActivityRecord,
  ContactActivityType,
  ContactAssignmentRecord,
  ContactConsentRecord,
  ContactCustomFieldRecord,
  ContactCustomFieldValueRecord,
  ContactImportJobRecord,
  ContactImportRowRecord,
  ContactNoteRecord,
  ContactOptInStatus,
  ContactRecord,
  ContactSegmentRecord,
  ContactSortField,
  ContactSource,
  ContactStatsSummary,
  ConversationAssignmentHistoryRecord,
  ConversationAssignmentRecord,
  ConversationDirection,
  ConversationHandoverRecord,
  ConversationHandlingMode,
  ConversationInternalNoteRecord,
  ConversationMessageRecord,
  ConversationMessageType,
  ConversationRecord,
  ConversationStatus,
  CsvDuplicateMode,
  CustomFieldType,
  DeliveryStatus,
  InvitationStatus,
  KnowledgeBaseCategory,
  KnowledgeBaseRecord,
  KnowledgeBaseUsageSummary,
  KnowledgeChunkRecord,
  KnowledgeSearchResultItem,
  KnowledgeSourceRecord,
  KnowledgeSourceType,
  LeadStatusStageConfig,
  MessageProcessingJobRecord,
  MessageProcessingJobStatus,
  MessagingUsageSummary,
  OnboardingSessionStatus,
  OutboundMessageAttemptRecord,
  PaginatedResult,
  SegmentConditionGroup,
  SubscriptionPlan,
  TagRecord,
  TeamAnalyticsSummary,
  TeamAuditLogRecord,
  TeamRole,
  TenantInvitationRecord,
  TenantMembership,
  TenantStatus,
  TenantWorkspace,
  UserNotificationPreference,
  UserProfile,
  UserRole,
  UserStatus,
  WebhookEventRecord,
  WebhookProcessingStatus,
  WhatsAppAccountSummary,
  WhatsAppConnectionSource,
  WhatsAppConnectionStatus,
  WhatsAppOnboardingSessionPublic,
  WhatsAppPhoneNumberSummary,
  WhatsAppPhoneRegistrationStatus,
  WorkflowDefinition,
  AgentPresenceStatus,
  AgentPresenceRecord,
  AgentNotificationRecord,
  AgentNotificationPreferenceRecord,
  AdminTenantListItem,
  AdminUserListItem,
  PlatformAdminRecord,
  PlatformAuditLogRecord,
  PlatformSettingsRecord,
} from '../../../../packages/shared/src/index.ts';
import { AppError, ConflictError, NotFoundError, ValidationError } from '../utils/errors.ts';
import {
  chunkKnowledgeText,
  computeTextEmbedding,
  scoreChunkRelevance,
} from '../modules/knowledge-base/knowledge-rag.ts';

interface MetaApiServicePhoneAssetCompat {
  phoneNumberId: string;
  displayPhoneNumber: string;
  verifiedName: string;
  qualityRating: string | null;
  codeVerificationStatus: string | null;
  status: 'pending' | 'verified' | 'disconnected';
  registrationStatus: WhatsAppPhoneRegistrationStatus;
  pinRequired: boolean;
}
import type {
  AppendConversationMessageInput,
  BootstrapInput,
  CreateAIBotInput,
  CreateContactStoreInput,
  CreateOnboardingSessionInput,
  DataStore,
  EncryptedWhatsAppCredentialRecord,
  RecordAIBotUsageInput,
  RecordWebhookEventInput,
  UpdateAIBotInput,
  UpdateAIBotSettingsInput,
  UpdateContactStoreInput,
  UpdateNotificationPreferencesInput,
  UpdateOnboardingSessionInput,
  UpdateTenantSettingsInput,
  UpdateUserProfileInput,
  UpsertWhatsAppConnectionInput,
  WhatsAppOnboardingSessionInternal,
} from '../services/datastore.interface.ts';

type FirestoreValue =
  | { stringValue: string }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { nullValue: null };

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

function toStringField(fields: Record<string, FirestoreValue> | undefined, key: string): string {
  const val = fields?.[key];
  if (!val) return '';
  if ('stringValue' in val) return val.stringValue;
  if ('timestampValue' in val) return val.timestampValue;
  return '';
}

function toNullableStringField(
  fields: Record<string, FirestoreValue> | undefined,
  key: string,
): string | null {
  const val = fields?.[key];
  if (!val || 'nullValue' in val) return null;
  if ('stringValue' in val) return val.stringValue;
  if ('timestampValue' in val) return val.timestampValue;
  return null;
}

function toBooleanField(
  fields: Record<string, FirestoreValue> | undefined,
  key: string,
  fallback = false,
): boolean {
  const val = fields?.[key];
  if (!val) return fallback;
  if ('booleanValue' in val) return val.booleanValue;
  return fallback;
}

function toNumberField(
  fields: Record<string, FirestoreValue> | undefined,
  key: string,
  fallback = 0,
): number {
  const val = fields?.[key];
  if (!val) return fallback;
  if ('integerValue' in val) {
    const n = Number(val.integerValue);
    return Number.isFinite(n) ? n : fallback;
  }
  if ('doubleValue' in val) {
    return Number.isFinite(val.doubleValue) ? val.doubleValue : fallback;
  }
  return fallback;
}

function toNullableNumberField(
  fields: Record<string, FirestoreValue> | undefined,
  key: string,
): number | null {
  const val = fields?.[key];
  if (!val || 'nullValue' in val) return null;
  if ('integerValue' in val) {
    const n = Number(val.integerValue);
    return Number.isFinite(n) ? n : null;
  }
  if ('doubleValue' in val) {
    return Number.isFinite(val.doubleValue) ? val.doubleValue : null;
  }
  return null;
}

function toOptionalFirestoreString(value: string | null | undefined): FirestoreValue {
  if (!value || !value.trim()) {
    return { nullValue: null };
  }
  return { stringValue: value.trim() };
}

function toStringArrayField(
  fields: Record<string, FirestoreValue> | undefined,
  key: string,
): string[] {
  const val = fields?.[key];
  if (!val || !('arrayValue' in val) || !Array.isArray(val.arrayValue?.values)) {
    return [];
  }
  return val.arrayValue.values
    .map((item) => ('stringValue' in item ? item.stringValue : ''))
    .filter(Boolean);
}

function toFirestoreStringArray(items: string[] | undefined, max = 20): FirestoreValue {
  const clean = Array.from(new Set((items ?? []).map((s) => s.trim()).filter(Boolean))).slice(0, max);
  return {
    arrayValue: {
      values: clean.map((s) => ({ stringValue: s })),
    },
  };
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function slugifyWorkspace(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'workspace'}-${suffix}`;
}

export class InMemoryDataStore implements DataStore {
  private readonly projectId: string;
  private readonly databaseId: string;
  private readonly baseUrl: string;
  private readonly docPrefix: string;

  constructor(projectId = 'in-memory', databaseId = '(default)') {
    this.projectId = projectId;
    this.databaseId = databaseId;
    this.docPrefix = `projects/${this.projectId}/databases/${this.databaseId}/documents`;
    this.baseUrl = `https://firestore.googleapis.com/v1/${this.docPrefix}`;
  }

  // Test-only store: never resolves a remote token, so every datastore method below
  // falls back to its in-memory map instead of issuing a network request.
  protected async resolveAuthToken(_token?: string): Promise<string | null> {
    return null;
  }

  private async getDoc(relativePath: string, token?: string): Promise<FirestoreDocument | null> {
    const authToken = await this.resolveAuthToken(token);
    if (!authToken) {
      return null;
    }

    const res = await fetch(`${this.baseUrl}/${relativePath}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
    });

    if (res.status === 404) {
      return null;
    }

    if (!res.ok) {
      const body = await res.text();
      if (res.status === 403) {
        throw new AppError(403, 'FIRESTORE_PERMISSION_DENIED', 'Access denied to requested resource');
      }
      throw new AppError(502, 'DATASTORE_ERROR', `Failed to query datastore (${res.status}): ${body}`);
    }

    return (await res.json()) as FirestoreDocument;
  }

  private async readSafeFirestoreError(res: Response): Promise<string> {
    try {
      const raw = await res.text();
      const parsed = JSON.parse(raw) as { error?: { status?: string; message?: string } };
      const status = typeof parsed?.error?.status === 'string' ? parsed.error.status.trim() : '';
      const message = typeof parsed?.error?.message === 'string' ? parsed.error.message.trim() : '';
      const combined = [status, message].filter(Boolean).join(': ');
      return combined ? combined.slice(0, 180) : 'PERMISSION_DENIED';
    } catch {
      return 'PERMISSION_DENIED';
    }
  }

  private async listDocs(relativePath: string, token?: string): Promise<FirestoreDocument[]> {
    const authToken = await this.resolveAuthToken(token);
    if (!authToken) {
      return [];
    }

    const res = await fetch(`${this.baseUrl}/${relativePath}?pageSize=100`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
    });

    if (res.status === 404) {
      return [];
    }

    if (!res.ok) {
      if (res.status === 403) {
        const detail = await this.readSafeFirestoreError(res);
        const collectionName = relativePath.split('/').filter(Boolean).pop() || 'collection';
        console.warn(`[Firestore] 403 ${detail} listing "${relativePath}"`);
        throw new AppError(
          403,
          'FIRESTORE_PERMISSION_DENIED',
          `Access denied to collection "${collectionName}" (${detail})`,
        );
      }
      throw new AppError(502, 'DATASTORE_ERROR', `Failed to list datastore (${res.status})`);
    }

    const json = (await res.json()) as { documents?: FirestoreDocument[] };
    return json.documents ?? [];
  }

  private async listDocsWhereEqual(
    parentRelativePath: string,
    collectionId: string,
    fieldPath: string,
    stringValue: string,
    token?: string,
    limit = 100,
  ): Promise<FirestoreDocument[]> {
    const authToken = await this.resolveAuthToken(token);
    if (!authToken) {
      return [];
    }

    const parentUrl = parentRelativePath
      ? `${this.baseUrl}/${parentRelativePath}:runQuery`
      : `${this.baseUrl}:runQuery`;

    const res = await fetch(parentUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          where: {
            fieldFilter: {
              field: { fieldPath },
              op: 'EQUAL',
              value: { stringValue },
            },
          },
          limit,
        },
      }),
    });

    if (res.status === 404) {
      return [];
    }

    if (!res.ok) {
      if (res.status === 403) {
        const detail = await this.readSafeFirestoreError(res);
        console.warn(
          `[Firestore] 403 ${detail} querying "${parentRelativePath}/${collectionId}" where ${fieldPath} == ...`,
        );
        throw new AppError(
          403,
          'FIRESTORE_PERMISSION_DENIED',
          `Access denied to collection "${collectionId}" (${detail})`,
        );
      }
      throw new AppError(502, 'DATASTORE_ERROR', `Failed to query datastore (${res.status})`);
    }

    const rows = (await res.json()) as Array<{ document?: FirestoreDocument }>;
    return rows.map((r) => r.document).filter((d): d is FirestoreDocument => Boolean(d));
  }

  private async commitWrites(writes: unknown[], token?: string): Promise<boolean> {
    const authToken = await this.resolveAuthToken(token);
    if (!authToken) {
      return false;
    }

    const res = await fetch(`${this.baseUrl}:commit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ writes }),
    });

    if (!res.ok) {
      const errText = await res.text();
      if (res.status === 409 || errText.includes('ALREADY_EXISTS')) {
        throw new ConflictError('Workspace slug or record already exists');
      }
      if (res.status === 403) {
        throw new AppError(403, 'FIRESTORE_PERMISSION_DENIED', 'Permission denied while writing record');
      }
      throw new AppError(502, 'DATASTORE_ERROR', `Failed to commit transaction (${res.status})`);
    }
    return true;
  }

  private async deleteDoc(relativePath: string, token?: string): Promise<boolean> {
    const authToken = await this.resolveAuthToken(token);
    if (!authToken) {
      return false;
    }

    const res = await fetch(`${this.baseUrl}/${relativePath}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
    });

    if (res.status === 404) {
      return true;
    }

    if (!res.ok) {
      if (res.status === 403) {
        throw new AppError(403, 'FIRESTORE_PERMISSION_DENIED', 'Permission denied while deleting record');
      }
      throw new AppError(502, 'DATASTORE_ERROR', `Failed to delete record (${res.status})`);
    }
    return true;
  }

  private mapUser(doc: FirestoreDocument): UserProfile {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      firebaseUid: toStringField(f, 'firebaseUid'),
      email: toStringField(f, 'email'),
      emailVerified: toBooleanField(f, 'emailVerified', false),
      fullName: toStringField(f, 'fullName'),
      avatarUrl: toNullableStringField(f, 'avatarUrl'),
      role: (toStringField(f, 'role') || 'owner') as UserRole,
      status: (toStringField(f, 'status') || 'active') as UserStatus,
      defaultTenantId: toStringField(f, 'defaultTenantId'),
      lastLoginAt: toNullableStringField(f, 'lastLoginAt'),
      profileUpdatedAt: toNullableStringField(f, 'profileUpdatedAt'),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapTenant(doc: FirestoreDocument): TenantWorkspace {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      name: toStringField(f, 'name'),
      businessName: toNullableStringField(f, 'businessName'),
      slug: toStringField(f, 'slug'),
      ownerId: toStringField(f, 'ownerId'),
      status: (toStringField(f, 'status') || 'active') as TenantStatus,
      subscriptionPlan: (toStringField(f, 'subscriptionPlan') || 'free') as SubscriptionPlan,
      businessEmail: toNullableStringField(f, 'businessEmail'),
      website: toNullableStringField(f, 'website'),
      country: toNullableStringField(f, 'country'),
      timezone: toNullableStringField(f, 'timezone'),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapMembership(doc: FirestoreDocument): TenantMembership {
    const f = doc.fields;
    const invitationId = toStringField(f, 'invitationId');
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      userId: toStringField(f, 'userId'),
      role: (toStringField(f, 'role') || 'owner') as UserRole,
      email: toStringField(f, 'email'),
      fullName: toStringField(f, 'fullName'),
      invitationStatus: (toStringField(f, 'invitationStatus') || 'active') as InvitationStatus,
      ...(invitationId ? { invitationId } : {}),
      joinedAt: toStringField(f, 'joinedAt') || toStringField(f, 'createdAt'),
      createdAt: toStringField(f, 'createdAt'),
    };
  }

  private mapNotificationPreferences(
    doc: FirestoreDocument | null,
    userId: string,
  ): UserNotificationPreference {
    if (!doc) {
      const now = new Date().toISOString();
      return {
        userId,
        emailNotifications: true,
        whatsappNotifications: true,
        automationAlerts: true,
        billingAlerts: true,
        createdAt: now,
        updatedAt: now,
      };
    }

    const f = doc.fields;
    return {
      userId: toStringField(f, 'userId') || userId,
      emailNotifications: toBooleanField(f, 'emailNotifications', true),
      whatsappNotifications: toBooleanField(f, 'whatsappNotifications', true),
      automationAlerts: toBooleanField(f, 'automationAlerts', true),
      billingAlerts: toBooleanField(f, 'billingAlerts', true),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapActivityEvent(doc: FirestoreDocument): ActivityEvent {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      actorId: toStringField(f, 'actorId'),
      action: toStringField(f, 'action'),
      summary: toStringField(f, 'summary'),
      createdAt: toStringField(f, 'createdAt'),
    };
  }

  async getUserByUid(uid: string, token: string): Promise<UserProfile | null> {
    const doc = await this.getDoc(`users/${uid}`, token);
    if (!doc) return null;
    return this.mapUser(doc);
  }

  async syncUserLoginState(
    uid: string,
    emailVerified: boolean,
    token: string,
  ): Promise<UserProfile | null> {
    const existing = await this.getUserByUid(uid, token);
    if (!existing) return null;

    await this.commitWrites(
      [
        {
          update: {
            name: `${this.docPrefix}/users/${uid}`,
            fields: {
              emailVerified: { booleanValue: emailVerified },
            },
          },
          updateMask: { fieldPaths: ['emailVerified'] },
          currentDocument: { exists: true },
          updateTransforms: [
            { fieldPath: 'lastLoginAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        },
      ],
      token,
    );

    return this.getUserByUid(uid, token);
  }

  async getTenantById(tenantId: string, token: string): Promise<TenantWorkspace | null> {
    const doc = await this.getDoc(`tenants/${tenantId}`, token);
    if (!doc) return null;
    const tenant = this.mapTenant(doc);
    const runtimePlan = this.runtimeTenantPlans.get(tenantId);
    return runtimePlan ? { ...tenant, subscriptionPlan: runtimePlan } : tenant;
  }

  async getTenantMembership(
    tenantId: string,
    userId: string,
    token?: string,
  ): Promise<TenantMembership | null> {
    const doc = await this.getDoc(`tenants/${tenantId}/members/${userId}`, token);
    if (!doc) return null;
    return this.mapMembership(doc);
  }

  async getNotificationPreferences(
    uid: string,
    token: string,
  ): Promise<UserNotificationPreference> {
    const doc = await this.getDoc(`users/${uid}/preferences/notifications`, token);
    if (doc) {
      return this.mapNotificationPreferences(doc, uid);
    }

    try {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/users/${uid}/preferences/notifications`,
              fields: {
                userId: { stringValue: uid },
                emailNotifications: { booleanValue: true },
                whatsappNotifications: { booleanValue: true },
                automationAlerts: { booleanValue: true },
                billingAlerts: { booleanValue: true },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
        token,
      );
    } catch (err) {
      if (!(err instanceof ConflictError)) {
        throw err;
      }
    }

    const createdDoc = await this.getDoc(`users/${uid}/preferences/notifications`, token);
    return this.mapNotificationPreferences(createdDoc, uid);
  }

  async updateNotificationPreferences(
    uid: string,
    input: UpdateNotificationPreferencesInput,
    token: string,
  ): Promise<UserNotificationPreference> {
    const existing = await this.getDoc(`users/${uid}/preferences/notifications`, token);
    if (!existing) {
      await this.getNotificationPreferences(uid, token);
    }

    await this.commitWrites(
      [
        {
          update: {
            name: `${this.docPrefix}/users/${uid}/preferences/notifications`,
            fields: {
              emailNotifications: { booleanValue: input.emailNotifications },
              whatsappNotifications: { booleanValue: input.whatsappNotifications },
              automationAlerts: { booleanValue: input.automationAlerts },
              billingAlerts: { booleanValue: input.billingAlerts },
            },
          },
          updateMask: {
            fieldPaths: [
              'emailNotifications',
              'whatsappNotifications',
              'automationAlerts',
              'billingAlerts',
            ],
          },
          currentDocument: { exists: true },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ],
      token,
    );

    const updated = await this.getDoc(`users/${uid}/preferences/notifications`, token);
    return this.mapNotificationPreferences(updated, uid);
  }

  async bootstrapUserAndTenant(
    input: BootstrapInput,
    token: string,
  ): Promise<{
    user: UserProfile;
    tenant: TenantWorkspace;
    membership: TenantMembership;
    notificationPreferences: UserNotificationPreference;
    created: boolean;
  }> {
    let existingUser = await this.getUserByUid(input.firebaseUid, token);
    if (existingUser && existingUser.defaultTenantId) {
      const [syncedUser, existingTenant, existingMembership, prefs] = await Promise.all([
        this.syncUserLoginState(input.firebaseUid, input.emailVerified, token),
        this.getTenantById(existingUser.defaultTenantId, token),
        this.getTenantMembership(existingUser.defaultTenantId, input.firebaseUid, token),
        this.getNotificationPreferences(input.firebaseUid, token),
      ]);

      if (syncedUser && existingTenant && existingMembership) {
        return {
          user: syncedUser,
          tenant: existingTenant,
          membership: existingMembership,
          notificationPreferences: prefs,
          created: false,
        };
      }

      // Recover gracefully if user document already exists but membership was incomplete
      if (syncedUser && existingTenant && !existingMembership) {
        try {
          await this.commitWrites(
            [
              {
                update: {
                  name: `${this.docPrefix}/tenants/${existingUser.defaultTenantId}/members/${input.firebaseUid}`,
                  fields: {
                    id: { stringValue: input.firebaseUid },
                    tenantId: { stringValue: existingUser.defaultTenantId },
                    userId: { stringValue: input.firebaseUid },
                    role: { stringValue: 'owner' },
                    email: { stringValue: syncedUser.email || input.email },
                    fullName: { stringValue: syncedUser.fullName || input.fullName },
                    invitationStatus: { stringValue: 'active' },
                  },
                },
                currentDocument: { exists: false },
                updateTransforms: [
                  { fieldPath: 'joinedAt', setToServerValue: 'REQUEST_TIME' },
                  { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                ],
              },
            ],
            token,
          );
        } catch (err) {
          if (!(err instanceof ConflictError)) {
            throw err;
          }
        }
        const recoveredMembership = await this.getTenantMembership(
          existingUser.defaultTenantId,
          input.firebaseUid,
          token,
        );
        if (recoveredMembership) {
          return {
            user: syncedUser,
            tenant: existingTenant,
            membership: recoveredMembership,
            notificationPreferences: prefs,
            created: false,
          };
        }
      }

      if (syncedUser) {
        existingUser = syncedUser;
      }
    }

    const businessName =
      input.businessName?.trim() ||
      input.workspaceName?.trim() ||
      `${input.fullName.split(' ')[0] || 'My'} Workspace`;
    const workspaceName = input.workspaceName?.trim() || businessName;
    const baseSlug = slugifyWorkspace(workspaceName);

    let resolvedTenantId =
      existingUser?.defaultTenantId ||
      `ten_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const tenantId =
        existingUser?.defaultTenantId ||
        (attempt === 0
          ? resolvedTenantId
          : `ten_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`);
      resolvedTenantId = tenantId;

      let candidateSlug =
        attempt === 0
          ? baseSlug
          : `${baseSlug.slice(0, 68)}-${crypto.randomUUID().replace(/-/g, '').slice(0, 6)}`;
      const existingSlugDoc = await this.getDoc(`tenant_slugs/${candidateSlug}`, token).catch(
        () => null,
      );
      if (existingSlugDoc) {
        candidateSlug = `${baseSlug.slice(0, 68)}-${crypto.randomUUID().replace(/-/g, '').slice(0, 6)}`;
      }

      const [existingTenantDoc, existingMemberDoc, existingPrefsDoc, currentUser] =
        await Promise.all([
          this.getDoc(`tenants/${tenantId}`, token).catch(() => null),
          this.getDoc(`tenants/${tenantId}/members/${input.firebaseUid}`, token).catch(() => null),
          this.getDoc(`users/${input.firebaseUid}/preferences/notifications`, token).catch(
            () => null,
          ),
          existingUser ? Promise.resolve(existingUser) : this.getUserByUid(input.firebaseUid, token),
        ]);

      if (currentUser) {
        existingUser = currentUser;
      }

      const activityId = `act_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
      const writes: unknown[] = [];

      if (!existingTenantDoc) {
        const platformSettings = await this.getPlatformSettings(token).catch(() => null);
        const initialPlan: SubscriptionPlan =
          platformSettings?.defaultPlan === 'pro' || platformSettings?.defaultPlan === 'enterprise'
            ? platformSettings.defaultPlan
            : 'free';

        writes.push(
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}`,
              fields: {
                id: { stringValue: tenantId },
                name: { stringValue: workspaceName },
                businessName: { stringValue: businessName },
                slug: { stringValue: candidateSlug },
                ownerId: { stringValue: input.firebaseUid },
                status: { stringValue: 'active' },
                subscriptionPlan: { stringValue: initialPlan },
                businessEmail: { nullValue: null },
                website: { nullValue: null },
                country: { nullValue: null },
                timezone: { stringValue: 'UTC' },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
          {
            update: {
              name: `${this.docPrefix}/tenant_slugs/${candidateSlug}`,
              fields: {
                slug: { stringValue: candidateSlug },
                tenantId: { stringValue: tenantId },
                ownerId: { stringValue: input.firebaseUid },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
          },
        );
      }

      if (!existingMemberDoc) {
        writes.push({
          update: {
            name: `${this.docPrefix}/tenants/${tenantId}/members/${input.firebaseUid}`,
            fields: {
              id: { stringValue: input.firebaseUid },
              tenantId: { stringValue: tenantId },
              userId: { stringValue: input.firebaseUid },
              role: { stringValue: 'owner' },
              email: { stringValue: input.email },
              fullName: { stringValue: input.fullName },
              invitationStatus: { stringValue: 'active' },
            },
          },
          currentDocument: { exists: false },
          updateTransforms: [
            { fieldPath: 'joinedAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          ],
        });
      }

      if (!existingUser) {
        writes.push({
          update: {
            name: `${this.docPrefix}/users/${input.firebaseUid}`,
            fields: {
              id: { stringValue: input.firebaseUid },
              firebaseUid: { stringValue: input.firebaseUid },
              email: { stringValue: input.email },
              emailVerified: { booleanValue: input.emailVerified },
              fullName: { stringValue: input.fullName },
              avatarUrl: toOptionalFirestoreString(input.avatarUrl),
              role: { stringValue: 'owner' },
              status: { stringValue: 'active' },
              defaultTenantId: { stringValue: tenantId },
              profileUpdatedAt: { nullValue: null },
            },
          },
          currentDocument: { exists: false },
          updateTransforms: [
            { fieldPath: 'lastLoginAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        });
      }

      if (!existingPrefsDoc) {
        writes.push({
          update: {
            name: `${this.docPrefix}/users/${input.firebaseUid}/preferences/notifications`,
            fields: {
              userId: { stringValue: input.firebaseUid },
              emailNotifications: { booleanValue: true },
              whatsappNotifications: { booleanValue: true },
              automationAlerts: { booleanValue: true },
              billingAlerts: { booleanValue: true },
            },
          },
          currentDocument: { exists: false },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        });
      }

      if (writes.length > 0) {
        if (!existingTenantDoc || !existingMemberDoc) {
          writes.push({
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/activity/${activityId}`,
              fields: {
                id: { stringValue: activityId },
                tenantId: { stringValue: tenantId },
                actorId: { stringValue: input.firebaseUid },
                action: { stringValue: 'workspace.created' },
                summary: { stringValue: `Created workspace "${workspaceName}"` },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
          });
        }

        try {
          await this.commitWrites(writes, token);
          break;
        } catch (err) {
          if (err instanceof ConflictError) {
            // Handle concurrent bootstrap calls idempotently by reading the winning transaction's records
            const racedUser = await this.getUserByUid(input.firebaseUid, token);
            if (racedUser) {
              existingUser = racedUser;
            }
            if (racedUser && racedUser.defaultTenantId) {
              const [racedTenant, racedMembership, racedPrefs] = await Promise.all([
                this.getTenantById(racedUser.defaultTenantId, token),
                this.getTenantMembership(racedUser.defaultTenantId, input.firebaseUid, token),
                this.getNotificationPreferences(input.firebaseUid, token),
              ]);
              if (racedTenant && racedMembership) {
                return {
                  user: racedUser,
                  tenant: racedTenant,
                  membership: racedMembership,
                  notificationPreferences: racedPrefs,
                  created: false,
                };
              }
            }

            if (attempt < 4) {
              continue;
            }
          }
          throw err;
        }
      } else {
        break;
      }
    }

    const [user, tenant, membership, notificationPreferences] = await Promise.all([
      this.getUserByUid(input.firebaseUid, token),
      this.getTenantById(resolvedTenantId, token),
      this.getTenantMembership(resolvedTenantId, input.firebaseUid, token),
      this.getNotificationPreferences(input.firebaseUid, token),
    ]);

    if (!user || !tenant || !membership) {
      throw new AppError(500, 'BOOTSTRAP_FAILED', 'User workspace creation could not be verified');
    }

    return { user, tenant, membership, notificationPreferences, created: true };
  }

  async updateUserProfile(
    uid: string,
    input: UpdateUserProfileInput,
    token: string,
  ): Promise<UserProfile> {
    await this.commitWrites(
      [
        {
          update: {
            name: `${this.docPrefix}/users/${uid}`,
            fields: {
              fullName: { stringValue: input.fullName },
              avatarUrl: toOptionalFirestoreString(input.avatarUrl),
            },
          },
          updateMask: { fieldPaths: ['fullName', 'avatarUrl'] },
          currentDocument: { exists: true },
          updateTransforms: [
            { fieldPath: 'profileUpdatedAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        },
      ],
      token,
    );

    const updated = await this.getUserByUid(uid, token);
    if (!updated) {
      throw new NotFoundError('User profile not found');
    }
    return updated;
  }

  async updateTenantSettings(
    tenantId: string,
    input: UpdateTenantSettingsInput,
    token: string,
  ): Promise<TenantWorkspace> {
    await this.commitWrites(
      [
        {
          update: {
            name: `${this.docPrefix}/tenants/${tenantId}`,
            fields: {
              name: { stringValue: input.name },
              businessName: toOptionalFirestoreString(input.businessName),
              businessEmail: toOptionalFirestoreString(input.businessEmail),
              website: toOptionalFirestoreString(input.website),
              country: toOptionalFirestoreString(input.country),
              timezone: toOptionalFirestoreString(input.timezone),
            },
          },
          updateMask: {
            fieldPaths: [
              'name',
              'businessName',
              'businessEmail',
              'website',
              'country',
              'timezone',
            ],
          },
          currentDocument: { exists: true },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ],
      token,
    );

    const updated = await this.getTenantById(tenantId, token);
    if (!updated) {
      throw new NotFoundError('Tenant workspace not found');
    }
    return updated;
  }

  async listTenantMembers(
    tenantId: string,
    page: number,
    limit: number,
    token?: string,
  ): Promise<PaginatedResult<TenantMembership>> {
    const docs = await this.listDocs(`tenants/${tenantId}/members`, token);
    const all = docs
      .map((doc) => this.mapMembership(doc))
      .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));

    const total = all.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;

    return {
      items: all.slice(offset, offset + limit),
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  async listTenantActivity(
    tenantId: string,
    page: number,
    limit: number,
    token: string,
  ): Promise<PaginatedResult<ActivityEvent>> {
    const docs = await this.listDocs(`tenants/${tenantId}/activity`, token);
    const all = docs
      .map((doc) => this.mapActivityEvent(doc))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const total = all.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;

    return {
      items: all.slice(offset, offset + limit),
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  async recordActivityEvent(
    tenantId: string,
    actorId: string,
    action: string,
    summary: string,
    token: string,
  ): Promise<ActivityEvent> {
    const eventId = `act_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;

    await this.commitWrites(
      [
        {
          update: {
            name: `${this.docPrefix}/tenants/${tenantId}/activity/${eventId}`,
            fields: {
              id: { stringValue: eventId },
              tenantId: { stringValue: tenantId },
              actorId: { stringValue: actorId },
              action: { stringValue: action },
              summary: { stringValue: summary.slice(0, 240) },
            },
          },
          currentDocument: { exists: false },
          updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ],
      token,
    );

    return {
      id: eventId,
      tenantId,
      actorId,
      action,
      summary: summary.slice(0, 240),
      createdAt: new Date().toISOString(),
    };
  }

  private readonly assetTenantIndex = new Map<
    string,
    { tenantId: string; whatsappAccountId: string; active: boolean }
  >();
  private readonly webhookVerifyTokenHashes = new Set<string>();
  private readonly runtimeWebhookEvents = new Map<string, WebhookEventRecord>();
  private readonly runtimeAccounts = new Map<string, WhatsAppAccountSummary[]>();
  private readonly runtimePhones = new Map<string, WhatsAppPhoneNumberSummary[]>();
  private readonly runtimeCredentials = new Map<string, EncryptedWhatsAppCredentialRecord>();
  private readonly runtimeBots = new Map<string, AIBotSummary[]>();
  private readonly runtimeBotSettings = new Map<string, AIBotSettingsRecord>();
  private readonly runtimeBotAssignments = new Map<string, AIBotPhoneAssignmentRecord[]>();
  private readonly runtimeContacts = new Map<string, ContactRecord>();
  protected readonly runtimeConversations = new Map<string, ConversationRecord>();
  protected readonly runtimeMessages = new Map<string, ConversationMessageRecord>();
  private readonly runtimeJobs = new Map<string, MessageProcessingJobRecord>();
  private readonly runtimeAttempts = new Map<string, OutboundMessageAttemptRecord>();
  private readonly runtimeUsage = new Map<string, AIBotUsageRecord[]>();
  private readonly runtimeAutomations = new Map<string, AutomationRecord>();
  private readonly runtimeAutomationVersions = new Map<string, AutomationVersionRecord>();
  private readonly runtimeAutomationTriggers = new Map<string, AutomationTriggerRecord>();
  private readonly runtimeAutomationExecutions = new Map<string, AutomationExecutionRecord>();
  private readonly runtimeAutomationNodeExecs = new Map<string, AutomationNodeExecutionRecord>();
  private readonly runtimeAutomationSchedules = new Map<string, AutomationScheduleRecord>();
  private readonly runtimeTags = new Map<string, TagRecord>();
  private readonly runtimeContactTags = new Map<
    string,
    { id: string; tenantId: string; contactId: string; tagId: string; createdAt: string }
  >();
  private readonly runtimeCustomFields = new Map<string, ContactCustomFieldRecord>();
  private readonly runtimeCustomFieldValues = new Map<string, ContactCustomFieldValueRecord>();
  private readonly runtimeSegments = new Map<string, ContactSegmentRecord>();
  private readonly runtimeNotes = new Map<string, ContactNoteRecord>();
  private readonly runtimeActivities = new Map<string, ContactActivityRecord>();
  private readonly runtimeConsents = new Map<string, ContactConsentRecord>();
  private readonly runtimeAssignments = new Map<string, ContactAssignmentRecord>();
  private readonly runtimeLeadStages = new Map<string, LeadStatusStageConfig[]>();
  private readonly runtimeImportJobs = new Map<string, ContactImportJobRecord>();
  private readonly runtimeImportRows = new Map<string, ContactImportRowRecord>();
  private readonly runtimeBillingOrders = new Map<string, BillingOrderRecord>();
  private readonly activatedPaymentIds = new Map<string, string>();
  private readonly runtimeTenantPlans = new Map<string, SubscriptionPlan>();

  private deterministicDocId(prefix: string, ...parts: string[]): string {
    const hash = crypto.createHash('sha256').update(parts.join(':')).digest('hex').slice(0, 20);
    return `${prefix}_${hash}`;
  }

  private toOptionalFirestoreTimestamp(iso: string | null | undefined): FirestoreValue {
    if (!iso || !iso.trim()) {
      return { nullValue: null };
    }
    return { timestampValue: iso };
  }

  private indexAccountAssets(
    tenantId: string,
    accountId: string,
    wabaId: string,
    phoneNumberIds: string[],
    active: boolean,
  ): void {
    this.assetTenantIndex.set(`waba:${wabaId}`, {
      tenantId,
      whatsappAccountId: accountId,
      active,
    });
    for (const phoneId of phoneNumberIds) {
      if (phoneId) {
        this.assetTenantIndex.set(`phone:${phoneId}`, {
          tenantId,
          whatsappAccountId: accountId,
          active,
        });
      }
    }
  }

  private mapWhatsAppAccount(doc: FirestoreDocument): WhatsAppAccountSummary {
    const f = doc.fields;
    const status = (toStringField(f, 'connectionStatus') ||
      toStringField(f, 'status') ||
      'not_connected') as WhatsAppConnectionStatus;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      wabaId: toStringField(f, 'wabaId'),
      businessPortfolioId: toNullableStringField(f, 'businessPortfolioId'),
      displayName: toStringField(f, 'displayName'),
      phoneNumber: toNullableStringField(f, 'phoneNumber'),
      phoneNumberId: toNullableStringField(f, 'phoneNumberId'),
      status,
      connectionStatus: status,
      connectionSource: (toStringField(f, 'connectionSource') ||
        'embedded_signup') as WhatsAppConnectionSource,
      webhookVerifyTokenSet: Boolean(toStringField(f, 'webhookVerifyTokenHash')),
      connectedAt: toNullableStringField(f, 'connectedAt'),
      disconnectedAt: toNullableStringField(f, 'disconnectedAt'),
      lastValidatedAt: toNullableStringField(f, 'lastValidatedAt'),
      errorMessage: toNullableStringField(f, 'errorMessage'),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapPhoneNumber(doc: FirestoreDocument): WhatsAppPhoneNumberSummary {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      whatsappAccountId: toStringField(f, 'whatsappAccountId'),
      phoneNumberId: toStringField(f, 'phoneNumberId'),
      displayPhoneNumber: toStringField(f, 'displayPhoneNumber'),
      verifiedName: toStringField(f, 'verifiedName'),
      qualityRating: toNullableStringField(f, 'qualityRating'),
      codeVerificationStatus: toNullableStringField(f, 'codeVerificationStatus'),
      status: toStringField(f, 'status') || 'pending',
      registrationStatus: (toStringField(f, 'registrationStatus') ||
        'unregistered') as WhatsAppPhoneRegistrationStatus,
      pinRequired: toBooleanField(f, 'pinRequired', false),
      lastRegisteredAt: toNullableStringField(f, 'lastRegisteredAt'),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapOnboardingSession(doc: FirestoreDocument): WhatsAppOnboardingSessionInternal {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      userId: toStringField(f, 'userId'),
      stateHash: toStringField(f, 'stateHash'),
      csrfTokenHash: toStringField(f, 'csrfTokenHash'),
      featureType: toStringField(f, 'featureType') || 'whatsapp_embedded_signup',
      status: (toStringField(f, 'status') || 'created') as OnboardingSessionStatus,
      failureReason: toNullableStringField(f, 'failureReason'),
      currentStep: toNullableStringField(f, 'currentStep'),
      wabaId: toNullableStringField(f, 'wabaId'),
      phoneNumberId: toNullableStringField(f, 'phoneNumberId'),
      expiresAt: toStringField(f, 'expiresAt'),
      completedAt: toNullableStringField(f, 'completedAt'),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapWebhookEvent(doc: FirestoreDocument): WebhookEventRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toNullableStringField(f, 'tenantId'),
      whatsappAccountId: toNullableStringField(f, 'whatsappAccountId'),
      eventType: toStringField(f, 'eventType'),
      eventCategory: toStringField(f, 'eventCategory') || 'unknown',
      eventId: toStringField(f, 'eventId'),
      wabaId: toNullableStringField(f, 'wabaId'),
      phoneNumberId: toNullableStringField(f, 'phoneNumberId'),
      matched: toBooleanField(f, 'matched', false),
      processingStatus: (toStringField(f, 'processingStatus') ||
        'received') as WebhookProcessingStatus,
      payloadSummary: toStringField(f, 'payloadSummary'),
      errorMessage: toNullableStringField(f, 'errorMessage'),
      receivedAt: toStringField(f, 'receivedAt'),
      processedAt: toNullableStringField(f, 'processedAt'),
    };
  }

  async listWhatsAppAccounts(
    tenantId: string,
    token?: string,
  ): Promise<WhatsAppAccountSummary[]> {
    const authToken = await this.resolveAuthToken(token);
    if (!authToken) {
      return this.runtimeAccounts.get(tenantId) ?? [];
    }

    const [accountDocs, phoneDocs] = await Promise.all([
      this.listDocs(`tenants/${tenantId}/whatsapp_accounts`, authToken),
      this.listDocs(`tenants/${tenantId}/whatsapp_phone_numbers`, authToken),
    ]);

    const phones = phoneDocs.map((d) => this.mapPhoneNumber(d));
    this.runtimePhones.set(tenantId, phones);

    const phonesByAccount = new Map<string, WhatsAppPhoneNumberSummary[]>();
    for (const phone of phones) {
      const list = phonesByAccount.get(phone.whatsappAccountId) ?? [];
      list.push(phone);
      phonesByAccount.set(phone.whatsappAccountId, list);
    }

    const accounts = accountDocs
      .map((doc) => {
        const account = this.mapWhatsAppAccount(doc);
        const accountPhones = phonesByAccount.get(account.id) ?? [];
        const active = account.status === 'connected' || account.status === 'action_required';
        this.indexAccountAssets(
          tenantId,
          account.id,
          account.wabaId,
          accountPhones.map((p) => p.phoneNumberId),
          active,
        );
        return {
          ...account,
          phoneNumber: account.phoneNumber || accountPhones[0]?.displayPhoneNumber || null,
          phoneNumberId: account.phoneNumberId || accountPhones[0]?.phoneNumberId || null,
          phoneNumbers: accountPhones,
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    this.runtimeAccounts.set(tenantId, accounts);
    return accounts;
  }

  async getWhatsAppAccountById(
    tenantId: string,
    accountId: string,
    token?: string,
  ): Promise<WhatsAppAccountSummary | null> {
    const authToken = await this.resolveAuthToken(token);
    if (!authToken) {
      return (this.runtimeAccounts.get(tenantId) ?? []).find((a) => a.id === accountId) ?? null;
    }

    const doc = await this.getDoc(`tenants/${tenantId}/whatsapp_accounts/${accountId}`, authToken);
    if (!doc) return null;
    const account = this.mapWhatsAppAccount(doc);
    const phoneNumbers = await this.listWhatsAppPhoneNumbers(tenantId, accountId, authToken);
    this.indexAccountAssets(
      tenantId,
      account.id,
      account.wabaId,
      phoneNumbers.map((p) => p.phoneNumberId),
      account.status === 'connected' || account.status === 'action_required',
    );
    return {
      ...account,
      phoneNumber: account.phoneNumber || phoneNumbers[0]?.displayPhoneNumber || null,
      phoneNumberId: account.phoneNumberId || phoneNumbers[0]?.phoneNumberId || null,
      phoneNumbers,
    };
  }

  async listWhatsAppPhoneNumbers(
    tenantId: string,
    accountId: string,
    token?: string,
  ): Promise<WhatsAppPhoneNumberSummary[]> {
    const all = await this.listTenantWhatsAppPhoneNumbers(tenantId, token);
    return all.filter((p) => p.whatsappAccountId === accountId);
  }

  async createOnboardingSession(
    input: CreateOnboardingSessionInput,
    token: string,
  ): Promise<WhatsAppOnboardingSessionPublic> {
    const sessionId = `obs_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;

    await this.commitWrites(
      [
        {
          update: {
            name: `${this.docPrefix}/tenants/${input.tenantId}/onboarding_sessions/${sessionId}`,
            fields: {
              id: { stringValue: sessionId },
              tenantId: { stringValue: input.tenantId },
              userId: { stringValue: input.userId },
              stateHash: { stringValue: input.stateHash },
              csrfTokenHash: { stringValue: input.csrfTokenHash },
              featureType: { stringValue: input.featureType.slice(0, 64) },
              status: { stringValue: 'created' },
              failureReason: { nullValue: null },
              currentStep: { nullValue: null },
              wabaId: { nullValue: null },
              phoneNumberId: { nullValue: null },
              businessPortfolioId: { nullValue: null },
              expiresAt: { timestampValue: input.expiresAt },
              completedAt: { nullValue: null },
            },
          },
          currentDocument: { exists: false },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        },
      ],
      token,
    );

    const created = await this.getOnboardingSession(input.tenantId, sessionId, token);
    if (!created) {
      throw new AppError(500, 'ONBOARDING_SESSION_CREATE_FAILED', 'Failed to create onboarding session');
    }

    const { stateHash: _s, csrfTokenHash: _c, ...publicView } = created;
    return publicView;
  }

  async getOnboardingSession(
    tenantId: string,
    sessionId: string,
    token: string,
  ): Promise<WhatsAppOnboardingSessionInternal | null> {
    const doc = await this.getDoc(`tenants/${tenantId}/onboarding_sessions/${sessionId}`, token);
    if (!doc) return null;
    return this.mapOnboardingSession(doc);
  }

  async updateOnboardingSession(
    tenantId: string,
    sessionId: string,
    input: UpdateOnboardingSessionInput,
    token: string,
  ): Promise<WhatsAppOnboardingSessionPublic> {
    await this.commitWrites(
      [
        {
          update: {
            name: `${this.docPrefix}/tenants/${tenantId}/onboarding_sessions/${sessionId}`,
            fields: {
              status: { stringValue: input.status },
              failureReason: toOptionalFirestoreString(input.failureReason),
              currentStep: toOptionalFirestoreString(input.currentStep),
              wabaId: toOptionalFirestoreString(input.wabaId),
              phoneNumberId: toOptionalFirestoreString(input.phoneNumberId),
              businessPortfolioId: toOptionalFirestoreString(input.businessPortfolioId),
              completedAt: this.toOptionalFirestoreTimestamp(input.completedAt),
            },
          },
          updateMask: {
            fieldPaths: [
              'status',
              'failureReason',
              'currentStep',
              'wabaId',
              'phoneNumberId',
              'businessPortfolioId',
              'completedAt',
            ],
          },
          currentDocument: { exists: true },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ],
      token,
    );

    const updated = await this.getOnboardingSession(tenantId, sessionId, token);
    if (!updated) {
      throw new NotFoundError('Onboarding session not found');
    }
    const { stateHash: _s, csrfTokenHash: _c, ...publicView } = updated;
    return publicView;
  }

  async upsertWhatsAppConnection(
    input: UpsertWhatsAppConnectionInput,
    token: string,
  ): Promise<WhatsAppAccountSummary> {
    const accountId = this.deterministicDocId('wa', input.tenantId, input.wabaId);
    const existingAccount = await this.getDoc(
      `tenants/${input.tenantId}/whatsapp_accounts/${accountId}`,
      token,
    );
    const existingCred = await this.getDoc(
      `tenants/${input.tenantId}/whatsapp_credentials/${accountId}`,
      token,
    );

    const primaryPhone = input.phoneNumbers[0];
    const nowIso = new Date().toISOString();

    const accountFields: Record<string, FirestoreValue> = {
      businessPortfolioId: toOptionalFirestoreString(input.businessPortfolioId),
      displayName: { stringValue: input.displayName.slice(0, 120) },
      phoneNumber: toOptionalFirestoreString(primaryPhone?.displayPhoneNumber ?? null),
      phoneNumberId: toOptionalFirestoreString(primaryPhone?.phoneNumberId ?? null),
      status: { stringValue: input.status },
      connectionStatus: { stringValue: input.status },
      connectionSource: { stringValue: input.connectionSource ?? 'embedded_signup' },
      webhookVerifyTokenHash: toOptionalFirestoreString(input.webhookVerifyTokenHash ?? null),
      connectedAt: { timestampValue: input.connectedAt },
      disconnectedAt: { nullValue: null },
      lastValidatedAt: { timestampValue: nowIso },
      errorMessage: toOptionalFirestoreString(input.errorMessage),
    };

    const credFields: Record<string, FirestoreValue> = {
      encryptedAccessToken: { stringValue: input.encryptedCredential.encryptedAccessToken },
      encryptionIv: { stringValue: input.encryptedCredential.encryptionIv },
      encryptionAuthTag: { stringValue: input.encryptedCredential.encryptionAuthTag },
      encryptionAlgorithm: { stringValue: input.encryptedCredential.encryptionAlgorithm },
      encryptionKeyVersion: { stringValue: input.encryptedCredential.encryptionKeyVersion },
      tokenType: { stringValue: input.encryptedCredential.tokenType },
      tokenExpiresAt: this.toOptionalFirestoreTimestamp(input.encryptedCredential.tokenExpiresAt),
      lastValidatedAt: { timestampValue: nowIso },
      revokedAt: { nullValue: null },
    };

    const writes: unknown[] = [
      existingAccount
        ? {
            update: {
              name: `${this.docPrefix}/tenants/${input.tenantId}/whatsapp_accounts/${accountId}`,
              fields: accountFields,
            },
            updateMask: { fieldPaths: Object.keys(accountFields) },
            currentDocument: { exists: true },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          }
        : {
            update: {
              name: `${this.docPrefix}/tenants/${input.tenantId}/whatsapp_accounts/${accountId}`,
              fields: {
                id: { stringValue: accountId },
                tenantId: { stringValue: input.tenantId },
                wabaId: { stringValue: input.wabaId },
                ...accountFields,
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
      existingCred
        ? {
            update: {
              name: `${this.docPrefix}/tenants/${input.tenantId}/whatsapp_credentials/${accountId}`,
              fields: credFields,
            },
            updateMask: { fieldPaths: Object.keys(credFields) },
            currentDocument: { exists: true },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          }
        : {
            update: {
              name: `${this.docPrefix}/tenants/${input.tenantId}/whatsapp_credentials/${accountId}`,
              fields: {
                id: { stringValue: accountId },
                tenantId: { stringValue: input.tenantId },
                whatsappAccountId: { stringValue: accountId },
                ...credFields,
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
    ];

    for (const phone of input.phoneNumbers) {
      const phoneDocId = this.deterministicDocId('ph', accountId, phone.phoneNumberId);
      const existingPhone = await this.getDoc(
        `tenants/${input.tenantId}/whatsapp_phone_numbers/${phoneDocId}`,
        token,
      );
      const phoneFields: Record<string, FirestoreValue> = {
        displayPhoneNumber: { stringValue: phone.displayPhoneNumber.slice(0, 40) },
        verifiedName: { stringValue: phone.verifiedName.slice(0, 120) },
        qualityRating: toOptionalFirestoreString(phone.qualityRating),
        codeVerificationStatus: toOptionalFirestoreString(phone.codeVerificationStatus),
        status: { stringValue: phone.status },
        registrationStatus: { stringValue: phone.registrationStatus },
        pinRequired: { booleanValue: phone.pinRequired },
        lastRegisteredAt:
          phone.registrationStatus === 'registered'
            ? { timestampValue: nowIso }
            : { nullValue: null },
      };

      writes.push(
        existingPhone
          ? {
              update: {
                name: `${this.docPrefix}/tenants/${input.tenantId}/whatsapp_phone_numbers/${phoneDocId}`,
                fields: phoneFields,
              },
              updateMask: { fieldPaths: Object.keys(phoneFields) },
              currentDocument: { exists: true },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            }
          : {
              update: {
                name: `${this.docPrefix}/tenants/${input.tenantId}/whatsapp_phone_numbers/${phoneDocId}`,
                fields: {
                  id: { stringValue: phoneDocId },
                  tenantId: { stringValue: input.tenantId },
                  whatsappAccountId: { stringValue: accountId },
                  phoneNumberId: { stringValue: phone.phoneNumberId },
                  ...phoneFields,
                },
              },
              currentDocument: { exists: false },
              updateTransforms: [
                { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
              ],
            },
      );
    }

    await this.commitWrites(writes, token);

    if (input.webhookVerifyTokenHash) {
      this.webhookVerifyTokenHashes.add(input.webhookVerifyTokenHash);
    }

    const saved = await this.getWhatsAppAccountById(input.tenantId, accountId, token);
    if (!saved) {
      throw new AppError(500, 'WHATSAPP_PERSIST_FAILED', 'Failed to load persisted WhatsApp account');
    }
    this.indexAccountAssets(
      input.tenantId,
      accountId,
      input.wabaId,
      input.phoneNumbers.map((p) => p.phoneNumberId),
      true,
    );
    return saved;
  }

  async getEncryptedWhatsAppCredential(
    tenantId: string,
    accountId: string,
    token?: string,
  ): Promise<EncryptedWhatsAppCredentialRecord | null> {
    const cacheKey = `${tenantId}:${accountId}`;
    const authToken = await this.resolveAuthToken(token);
    if (!authToken) {
      return this.runtimeCredentials.get(cacheKey) ?? null;
    }

    const doc = await this.getDoc(
      `tenants/${tenantId}/whatsapp_credentials/${accountId}`,
      authToken,
    );
    if (!doc) return null;
    const f = doc.fields;
    const record: EncryptedWhatsAppCredentialRecord = {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      whatsappAccountId: toStringField(f, 'whatsappAccountId'),
      encryptedAccessToken: toStringField(f, 'encryptedAccessToken'),
      encryptionIv: toStringField(f, 'encryptionIv'),
      encryptionAuthTag: toStringField(f, 'encryptionAuthTag'),
      encryptionAlgorithm: 'aes-256-gcm',
      encryptionKeyVersion: toStringField(f, 'encryptionKeyVersion') || 'v1',
      tokenType: toStringField(f, 'tokenType') || 'bearer',
      tokenExpiresAt: toNullableStringField(f, 'tokenExpiresAt'),
      lastValidatedAt: toNullableStringField(f, 'lastValidatedAt'),
      revokedAt: toNullableStringField(f, 'revokedAt'),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
    this.runtimeCredentials.set(cacheKey, record);
    return record;
  }

  async updateWhatsAppValidationState(
    input: {
      tenantId: string;
      accountId: string;
      status: WhatsAppConnectionStatus;
      displayName?: string;
      businessPortfolioId?: string | null;
      lastValidatedAt: string;
      errorMessage: string | null;
      phoneNumbers?: MetaApiServicePhoneAssetCompat[];
    },
    token: string,
  ): Promise<WhatsAppAccountSummary> {
    const accountFields: Record<string, FirestoreValue> = {
      status: { stringValue: input.status },
      connectionStatus: { stringValue: input.status },
      lastValidatedAt: { timestampValue: input.lastValidatedAt },
      errorMessage: toOptionalFirestoreString(input.errorMessage),
    };
    if (input.displayName) {
      accountFields.displayName = { stringValue: input.displayName.slice(0, 120) };
    }
    if (input.businessPortfolioId !== undefined) {
      accountFields.businessPortfolioId = toOptionalFirestoreString(input.businessPortfolioId);
    }

    const writes: unknown[] = [
      {
        update: {
          name: `${this.docPrefix}/tenants/${input.tenantId}/whatsapp_accounts/${input.accountId}`,
          fields: accountFields,
        },
        updateMask: { fieldPaths: Object.keys(accountFields) },
        currentDocument: { exists: true },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      },
      {
        update: {
          name: `${this.docPrefix}/tenants/${input.tenantId}/whatsapp_credentials/${input.accountId}`,
          fields: {
            lastValidatedAt: { timestampValue: input.lastValidatedAt },
          },
        },
        updateMask: { fieldPaths: ['lastValidatedAt'] },
        currentDocument: { exists: true },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      },
    ];

    if (input.phoneNumbers && input.phoneNumbers.length > 0) {
      for (const phone of input.phoneNumbers) {
        const phoneDocId = this.deterministicDocId('ph', input.accountId, phone.phoneNumberId);
        const existingPhone = await this.getDoc(
          `tenants/${input.tenantId}/whatsapp_phone_numbers/${phoneDocId}`,
          token,
        );
        const phoneFields: Record<string, FirestoreValue> = {
          displayPhoneNumber: { stringValue: phone.displayPhoneNumber.slice(0, 40) },
          verifiedName: { stringValue: phone.verifiedName.slice(0, 120) },
          qualityRating: toOptionalFirestoreString(phone.qualityRating),
          codeVerificationStatus: toOptionalFirestoreString(phone.codeVerificationStatus),
          status: { stringValue: phone.status },
          registrationStatus: { stringValue: phone.registrationStatus },
          pinRequired: { booleanValue: phone.pinRequired },
        };
        if (existingPhone) {
          writes.push({
            update: {
              name: `${this.docPrefix}/tenants/${input.tenantId}/whatsapp_phone_numbers/${phoneDocId}`,
              fields: phoneFields,
            },
            updateMask: { fieldPaths: Object.keys(phoneFields) },
            currentDocument: { exists: true },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          });
        }
      }
    }

    await this.commitWrites(writes, token);
    const updated = await this.getWhatsAppAccountById(input.tenantId, input.accountId, token);
    if (!updated) {
      throw new NotFoundError('WhatsApp account not found');
    }
    return updated;
  }

  async updatePhoneRegistrationState(
    input: {
      tenantId: string;
      accountId: string;
      phoneNumberId: string;
      status: 'pending' | 'verified' | 'disconnected';
      registrationStatus: WhatsAppPhoneRegistrationStatus;
      pinRequired: boolean;
      lastRegisteredAt: string | null;
    },
    token: string,
  ): Promise<WhatsAppPhoneNumberSummary> {
    const phoneDocId = this.deterministicDocId('ph', input.accountId, input.phoneNumberId);
    const existing = await this.getDoc(
      `tenants/${input.tenantId}/whatsapp_phone_numbers/${phoneDocId}`,
      token,
    );
    if (!existing) {
      throw new NotFoundError('WhatsApp phone number not found');
    }

    const fields: Record<string, FirestoreValue> = {
      status: { stringValue: input.status },
      registrationStatus: { stringValue: input.registrationStatus },
      pinRequired: { booleanValue: input.pinRequired },
      lastRegisteredAt: this.toOptionalFirestoreTimestamp(input.lastRegisteredAt),
    };

    const writes: unknown[] = [
      {
        update: {
          name: `${this.docPrefix}/tenants/${input.tenantId}/whatsapp_phone_numbers/${phoneDocId}`,
          fields,
        },
        updateMask: { fieldPaths: Object.keys(fields) },
        currentDocument: { exists: true },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      },
    ];

    if (input.registrationStatus === 'registered') {
      writes.push({
        update: {
          name: `${this.docPrefix}/tenants/${input.tenantId}/whatsapp_accounts/${input.accountId}`,
          fields: {
            status: { stringValue: 'connected' },
            connectionStatus: { stringValue: 'connected' },
            errorMessage: { nullValue: null },
          },
        },
        updateMask: { fieldPaths: ['status', 'connectionStatus', 'errorMessage'] },
        currentDocument: { exists: true },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      });
    }

    await this.commitWrites(writes, token);
    const updated = await this.getDoc(
      `tenants/${input.tenantId}/whatsapp_phone_numbers/${phoneDocId}`,
      token,
    );
    if (!updated) {
      throw new NotFoundError('WhatsApp phone number not found');
    }
    return this.mapPhoneNumber(updated);
  }

  async disconnectWhatsAppAccount(
    tenantId: string,
    accountId: string,
    token: string,
  ): Promise<WhatsAppAccountSummary> {
    const account = await this.getWhatsAppAccountById(tenantId, accountId, token);
    if (!account) {
      throw new NotFoundError('WhatsApp account not found');
    }

    const nowIso = new Date().toISOString();
    const writes: unknown[] = [
      {
        update: {
          name: `${this.docPrefix}/tenants/${tenantId}/whatsapp_accounts/${accountId}`,
          fields: {
            status: { stringValue: 'disconnected' },
            connectionStatus: { stringValue: 'disconnected' },
            disconnectedAt: { timestampValue: nowIso },
            errorMessage: { nullValue: null },
          },
        },
        updateMask: {
          fieldPaths: ['status', 'connectionStatus', 'disconnectedAt', 'errorMessage'],
        },
        currentDocument: { exists: true },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      },
    ];

    const credDoc = await this.getDoc(`tenants/${tenantId}/whatsapp_credentials/${accountId}`, token);
    if (credDoc) {
      writes.push({
        update: {
          name: `${this.docPrefix}/tenants/${tenantId}/whatsapp_credentials/${accountId}`,
          fields: {
            revokedAt: { timestampValue: nowIso },
          },
        },
        updateMask: { fieldPaths: ['revokedAt'] },
        currentDocument: { exists: true },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      });
    }

    for (const phone of account.phoneNumbers ?? []) {
      writes.push({
        update: {
          name: `${this.docPrefix}/tenants/${tenantId}/whatsapp_phone_numbers/${phone.id}`,
          fields: {
            status: { stringValue: 'disconnected' },
            registrationStatus: { stringValue: 'unregistered' },
            pinRequired: { booleanValue: false },
          },
        },
        updateMask: { fieldPaths: ['status', 'registrationStatus', 'pinRequired'] },
        currentDocument: { exists: true },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      });
    }

    await this.commitWrites(writes, token);
    this.indexAccountAssets(
      tenantId,
      accountId,
      account.wabaId,
      (account.phoneNumbers ?? []).map((p) => p.phoneNumberId),
      false,
    );

    const updated = await this.getWhatsAppAccountById(tenantId, accountId, token);
    if (!updated) {
      throw new NotFoundError('WhatsApp account not found');
    }
    return updated;
  }

  async resolveTenantByMetaAssets(params: {
    wabaId?: string | null;
    phoneNumberId?: string | null;
  }): Promise<{ tenantId: string; whatsappAccountId: string } | null> {
    if (params.wabaId) {
      const byWaba = this.assetTenantIndex.get(`waba:${params.wabaId}`);
      if (byWaba && byWaba.active) {
        return { tenantId: byWaba.tenantId, whatsappAccountId: byWaba.whatsappAccountId };
      }
    }
    if (params.phoneNumberId) {
      const byPhone = this.assetTenantIndex.get(`phone:${params.phoneNumberId}`);
      if (byPhone && byPhone.active) {
        return { tenantId: byPhone.tenantId, whatsappAccountId: byPhone.whatsappAccountId };
      }
    }
    return null;
  }

  async hasMatchingWebhookVerifyToken(tokenHash: string): Promise<boolean> {
    return Boolean(tokenHash) && this.webhookVerifyTokenHashes.has(tokenHash);
  }

  async recordWebhookEvent(
    input: RecordWebhookEventInput,
    token?: string,
  ): Promise<{ event: WebhookEventRecord; duplicate: boolean }> {
    const existingRuntime = this.runtimeWebhookEvents.get(input.eventId);
    if (existingRuntime) {
      return {
        event: { ...existingRuntime, processingStatus: 'duplicate' },
        duplicate: true,
      };
    }

    const nowIso = new Date().toISOString();
    const docId = this.deterministicDocId('whk', input.eventId);
    const record: WebhookEventRecord = {
      id: docId,
      tenantId: input.tenantId,
      whatsappAccountId: input.whatsappAccountId,
      eventType: input.eventType.slice(0, 64),
      eventCategory: input.eventCategory.slice(0, 64),
      eventId: input.eventId.slice(0, 200),
      wabaId: input.wabaId,
      phoneNumberId: input.phoneNumberId,
      matched: input.matched,
      processingStatus: input.processingStatus,
      payloadSummary: input.payloadSummary.slice(0, 500),
      errorMessage: input.errorMessage ?? null,
      receivedAt: nowIso,
      processedAt: input.matched ? nowIso : null,
    };

    if (token && input.tenantId && input.whatsappAccountId) {
      try {
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${input.tenantId}/webhook_events/${docId}`,
                fields: {
                  id: { stringValue: docId },
                  tenantId: { stringValue: input.tenantId },
                  whatsappAccountId: { stringValue: input.whatsappAccountId },
                  eventType: { stringValue: record.eventType },
                  eventCategory: { stringValue: record.eventCategory },
                  eventId: { stringValue: record.eventId },
                  wabaId: toOptionalFirestoreString(record.wabaId),
                  phoneNumberId: toOptionalFirestoreString(record.phoneNumberId),
                  matched: { booleanValue: record.matched },
                  processingStatus: { stringValue: record.processingStatus },
                  payloadSummary: { stringValue: record.payloadSummary },
                  errorMessage: toOptionalFirestoreString(record.errorMessage),
                  processedAt: this.toOptionalFirestoreTimestamp(record.processedAt),
                },
              },
              currentDocument: { exists: false },
              updateTransforms: [{ fieldPath: 'receivedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
          token,
        );
      } catch (err) {
        if (err instanceof ConflictError) {
          return {
            event: { ...record, processingStatus: 'duplicate' },
            duplicate: true,
          };
        }
        throw err;
      }
    }

    // Bound memory buffer in runtime webhook store cleanly
    if (this.runtimeWebhookEvents.size >= 1000) {
      const oldestKey = this.runtimeWebhookEvents.keys().next().value;
      if (oldestKey) this.runtimeWebhookEvents.delete(oldestKey);
    }
    this.runtimeWebhookEvents.set(input.eventId, record);

    return { event: record, duplicate: false };
  }

  async listTenantWebhookEvents(
    tenantId: string,
    accountId: string | undefined,
    page: number,
    limit: number,
    token: string,
  ): Promise<PaginatedResult<WebhookEventRecord>> {
    const docs = await this.listDocs(`tenants/${tenantId}/webhook_events`, token);
    const mergedById = new Map<string, WebhookEventRecord>();

    for (const doc of docs) {
      const rec = this.mapWebhookEvent(doc);
      mergedById.set(rec.eventId, rec);
    }
    for (const rec of this.runtimeWebhookEvents.values()) {
      if (rec.tenantId === tenantId) {
        mergedById.set(rec.eventId, rec);
      }
    }

    const filtered = Array.from(mergedById.values())
      .filter((e) => !accountId || e.whatsappAccountId === accountId)
      .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;

    return {
      items: filtered.slice(offset, offset + limit),
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  async listTenantWhatsAppPhoneNumbers(
    tenantId: string,
    token?: string,
  ): Promise<WhatsAppPhoneNumberSummary[]> {
    const authToken = await this.resolveAuthToken(token);
    if (!authToken) {
      return this.runtimePhones.get(tenantId) ?? [];
    }
    const docs = await this.listDocs(`tenants/${tenantId}/whatsapp_phone_numbers`, authToken);
    const phones = docs.map((d) => this.mapPhoneNumber(d));
    this.runtimePhones.set(tenantId, phones);
    return phones;
  }

  async getTenantPhoneNumberByMetaId(
    tenantId: string,
    phoneNumberId: string,
    token?: string,
  ): Promise<WhatsAppPhoneNumberSummary | null> {
    const phones = await this.listTenantWhatsAppPhoneNumbers(tenantId, token);
    return (
      phones.find((p) => p.phoneNumberId === phoneNumberId || p.id === phoneNumberId) ?? null
    );
  }

  private mapAIBot(
    doc: FirestoreDocument,
    assignment?: AIBotPhoneAssignmentRecord | null,
    phone?: WhatsAppPhoneNumberSummary | null,
  ): AIBotSummary {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      name: toStringField(f, 'name'),
      description: toStringField(f, 'description'),
      status: (toStringField(f, 'status') || 'draft') as AIBotStatus,
      botType: (toStringField(f, 'botType') || 'customer_support') as AIBotType,
      systemPrompt: toStringField(f, 'systemPrompt'),
      language: (toStringField(f, 'language') || 'English') as AISupportedLanguage,
      personality: (toStringField(f, 'personality') || 'professional') as AIBotPersonality,
      provider: (toStringField(f, 'provider') || 'gemini') as AIProviderId,
      modelId: toStringField(f, 'modelId'),
      temperature: toNumberField(f, 'temperature', 0.4),
      maxOutputTokens: Math.trunc(toNumberField(f, 'maxOutputTokens', 1024)),
      fallbackMessage: toStringField(f, 'fallbackMessage'),
      welcomeMessage: toStringField(f, 'welcomeMessage'),
      responseEnabled: toBooleanField(f, 'responseEnabled', true),
      assignedPhoneNumberId: assignment?.whatsappPhoneNumberId ?? null,
      assignedDisplayPhoneNumber: phone?.displayPhoneNumber ?? null,
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapAIBotSettings(doc: FirestoreDocument): AIBotSettingsRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      botId: toStringField(f, 'botId'),
      tenantId: toStringField(f, 'tenantId'),
      responseLanguage: (toStringField(f, 'responseLanguage') || 'English') as AISupportedLanguage,
      detectUserLanguage: toBooleanField(f, 'detectUserLanguage', false),
      useConversationHistory: toBooleanField(f, 'useConversationHistory', true),
      conversationHistoryLimit: Math.trunc(toNumberField(f, 'conversationHistoryLimit', 10)),
      responseDelaySeconds: Math.trunc(toNumberField(f, 'responseDelaySeconds', 0)),
      typingIndicatorEnabled: toBooleanField(f, 'typingIndicatorEnabled', true),
      welcomeMessageEnabled: toBooleanField(f, 'welcomeMessageEnabled', true),
      fallbackEnabled: toBooleanField(f, 'fallbackEnabled', true),
      maximumResponseLength: Math.trunc(toNumberField(f, 'maximumResponseLength', 1200)),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapAIBotAssignment(
    doc: FirestoreDocument,
    phone?: WhatsAppPhoneNumberSummary | null,
  ): AIBotPhoneAssignmentRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      botId: toStringField(f, 'botId'),
      whatsappPhoneNumberId: toStringField(f, 'whatsappPhoneNumberId'),
      displayPhoneNumber: phone?.displayPhoneNumber ?? null,
      verifiedName: phone?.verifiedName ?? null,
      phoneNumberStatus: phone?.status ?? null,
      isPrimary: toBooleanField(f, 'isPrimary', true),
      status: (toStringField(f, 'status') || 'active') as AIAssignmentStatus,
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapAIBotUsage(doc: FirestoreDocument): AIBotUsageRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      botId: toStringField(f, 'botId'),
      provider: (toStringField(f, 'provider') || 'gemini') as AIProviderId,
      modelId: toStringField(f, 'modelId'),
      inputTokens: Math.trunc(toNumberField(f, 'inputTokens', 0)),
      outputTokens: Math.trunc(toNumberField(f, 'outputTokens', 0)),
      estimatedCost: toNumberField(f, 'estimatedCost', 0),
      status: (toStringField(f, 'status') || 'success') as 'success' | 'error',
      createdAt: toStringField(f, 'createdAt'),
    };
  }

  private mapConversation(doc: FirestoreDocument): ConversationRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      botId: toNullableStringField(f, 'botId'),
      whatsappPhoneNumberId: toStringField(f, 'whatsappPhoneNumberId'),
      contactId: toNullableStringField(f, 'contactId'),
      contactPhoneNumber: toStringField(f, 'contactPhoneNumber'),
      status: (toStringField(f, 'status') || 'open') as ConversationStatus,
      handlingMode: (toStringField(f, 'handlingMode') || 'AI_ACTIVE') as ConversationHandlingMode,
      assignedAgentId: toNullableStringField(f, 'assignedAgentId'),
      assignedAgentName: toNullableStringField(f, 'assignedAgentName'),
      unreadCount: Math.max(0, Math.trunc(toNumberField(f, 'unreadCount', 0))),
      lastInboundMessageAt: toNullableStringField(f, 'lastInboundMessageAt'),
      serviceWindowExpiresAt: toNullableStringField(f, 'serviceWindowExpiresAt'),
      lastMessagePreview: toNullableStringField(f, 'lastMessagePreview'),
      lastMessageAt: toStringField(f, 'lastMessageAt'),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapConversationMessage(doc: FirestoreDocument): ConversationMessageRecord {
    const f = doc.fields;
    const provider = toNullableStringField(f, 'provider');
    const rawMetadataJson = toNullableStringField(f, 'rawMetadataJson');
    let rawMetadata: Record<string, unknown> | null = null;
    if (rawMetadataJson) {
      try {
        rawMetadata = JSON.parse(rawMetadataJson) as Record<string, unknown>;
      } catch {
        rawMetadata = null;
      }
    }

    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      conversationId: toStringField(f, 'conversationId'),
      direction: (toStringField(f, 'direction') || 'inbound') as ConversationDirection,
      messageType: (toStringField(f, 'messageType') || 'text') as ConversationMessageType,
      content: toStringField(f, 'content'),
      metaMessageId: toNullableStringField(f, 'metaMessageId'),
      rawMetadata,
      deliveryStatus: (toNullableStringField(f, 'deliveryStatus') || null) as DeliveryStatus | null,
      sentAt: toNullableStringField(f, 'sentAt'),
      deliveredAt: toNullableStringField(f, 'deliveredAt'),
      readAt: toNullableStringField(f, 'readAt'),
      failedAt: toNullableStringField(f, 'failedAt'),
      failureCode: toNullableStringField(f, 'failureCode'),
      provider: provider as AIProviderId | null,
      modelId: toNullableStringField(f, 'modelId'),
      inputTokens: toNullableNumberField(f, 'inputTokens'),
      outputTokens: toNullableNumberField(f, 'outputTokens'),
      createdAt: toStringField(f, 'createdAt'),
    };
  }

  private mapContact(doc: FirestoreDocument): ContactRecord {
    const f = doc.fields;
    const customFieldsRaw = toNullableStringField(f, 'customFieldsJson');
    const customFields = customFieldsRaw
      ? safeJsonParse<Record<string, unknown>>(customFieldsRaw, {})
      : {};
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      phoneNumber: toStringField(f, 'phoneNumber'),
      waId: toNullableStringField(f, 'waId'),
      displayName: toNullableStringField(f, 'displayName'),
      profileName: toNullableStringField(f, 'profileName'),
      email: toNullableStringField(f, 'email'),
      companyName: toNullableStringField(f, 'companyName'),
      source: (toNullableStringField(f, 'source') || 'whatsapp') as ContactSource,
      location: toNullableStringField(f, 'location'),
      leadStatus: toNullableStringField(f, 'leadStatus') || 'NEW',
      assignedAgentId: toNullableStringField(f, 'assignedAgentId'),
      assignedAgentName: toNullableStringField(f, 'assignedAgentName'),
      optInStatus: (toStringField(f, 'optInStatus') || 'opted_in') as ContactOptInStatus,
      tags: toStringArrayField(f, 'tags'),
      customFields,
      lastSeenAt: toNullableStringField(f, 'lastSeenAt'),
      blockedAt: toNullableStringField(f, 'blockedAt'),
      archivedAt: toNullableStringField(f, 'archivedAt'),
      notes: toNullableStringField(f, 'notes'),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapMessageProcessingJob(doc: FirestoreDocument): MessageProcessingJobRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      whatsappAccountId: toStringField(f, 'whatsappAccountId'),
      whatsappPhoneNumberId: toStringField(f, 'whatsappPhoneNumberId'),
      webhookEventId: toStringField(f, 'webhookEventId'),
      metaMessageId: toStringField(f, 'metaMessageId'),
      conversationId: toNullableStringField(f, 'conversationId'),
      contactId: toNullableStringField(f, 'contactId'),
      status: (toStringField(f, 'status') || 'RECEIVED') as MessageProcessingJobStatus,
      attempts: Math.max(0, Math.trunc(toNumberField(f, 'attempts', 0))),
      errorCode: toNullableStringField(f, 'errorCode'),
      errorMessage: toNullableStringField(f, 'errorMessage'),
      startedAt: toNullableStringField(f, 'startedAt'),
      completedAt: toNullableStringField(f, 'completedAt'),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapOutboundMessageAttempt(doc: FirestoreDocument): OutboundMessageAttemptRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      conversationId: toStringField(f, 'conversationId'),
      messageId: toStringField(f, 'messageId'),
      attemptNumber: Math.max(1, Math.trunc(toNumberField(f, 'attemptNumber', 1))),
      status: (toStringField(f, 'status') || 'PENDING') as 'PENDING' | 'SENT' | 'FAILED',
      metaMessageId: toNullableStringField(f, 'metaMessageId'),
      errorCode: toNullableStringField(f, 'errorCode'),
      errorMessage: toNullableStringField(f, 'errorMessage'),
      createdAt: toStringField(f, 'createdAt'),
    };
  }

  private async assertEligibleTenantPhone(
    tenantId: string,
    phoneIdentifier: string,
    token: string,
  ): Promise<WhatsAppPhoneNumberSummary> {
    const [phones, accounts] = await Promise.all([
      this.listTenantWhatsAppPhoneNumbers(tenantId, token),
      this.listWhatsAppAccounts(tenantId, token),
    ]);

    const phone = phones.find(
      (p) => p.id === phoneIdentifier || p.phoneNumberId === phoneIdentifier,
    );
    if (!phone) {
      throw new NotFoundError(
        'WhatsApp phone number does not exist in this workspace.',
        'WHATSAPP_PHONE_NOT_FOUND',
      );
    }

    const parentAccount = accounts.find((a) => a.id === phone.whatsappAccountId);
    if (
      !parentAccount ||
      parentAccount.status === 'disconnected' ||
      parentAccount.status === 'expired' ||
      phone.status === 'disconnected'
    ) {
      throw new ConflictError(
        'Cannot assign a disconnected or expired WhatsApp phone number to an AI bot.',
        'WHATSAPP_PHONE_DISCONNECTED',
      );
    }

    return phone;
  }

  private async assertNoActivePrimaryPhoneConflict(
    tenantId: string,
    botId: string,
    phoneIds: string[],
    token: string,
  ): Promise<void> {
    if (phoneIds.length === 0) return;

    const [botDocs, assignmentDocs] = await Promise.all([
      this.listDocs(`tenants/${tenantId}/ai_bots`, token),
      this.listDocs(`tenants/${tenantId}/ai_bot_assignments`, token),
    ]);

    const activeBotIds = new Set(
      botDocs
        .map((d) => this.mapAIBot(d))
        .filter((b) => b.id !== botId && b.status === 'active')
        .map((b) => b.id),
    );

    const conflict = assignmentDocs
      .map((d) => this.mapAIBotAssignment(d))
      .find(
        (a) =>
          a.botId !== botId &&
          a.status === 'active' &&
          a.isPrimary &&
          activeBotIds.has(a.botId) &&
          phoneIds.includes(a.whatsappPhoneNumberId),
      );

    if (conflict) {
      throw new ConflictError(
        'Another active primary AI bot is already assigned to this WhatsApp phone number. Pause or unassign it first.',
        'BOT_PHONE_CONFLICT',
      );
    }
  }

  async listAIBots(tenantId: string, token?: string): Promise<AIBotSummary[]> {
    const authToken = await this.resolveAuthToken(token);
    if (!authToken) {
      return this.runtimeBots.get(tenantId) ?? [];
    }

    const [botDocs, assignmentDocs, phones] = await Promise.all([
      this.listDocs(`tenants/${tenantId}/ai_bots`, authToken),
      this.listDocs(`tenants/${tenantId}/ai_bot_assignments`, authToken),
      this.listTenantWhatsAppPhoneNumbers(tenantId, authToken),
    ]);

    const phoneById = new Map(phones.map((p) => [p.id, p]));
    const parsedAssignments = assignmentDocs.map((doc) => {
      const phoneId = toStringField(doc.fields, 'whatsappPhoneNumberId');
      return this.mapAIBotAssignment(doc, phoneById.get(phoneId) ?? null);
    });
    this.runtimeBotAssignments.set(tenantId, parsedAssignments);

    const activeAssignmentByBot = new Map<string, AIBotPhoneAssignmentRecord>();
    for (const assignment of parsedAssignments) {
      if (assignment.status === 'active') {
        const existing = activeAssignmentByBot.get(assignment.botId);
        if (!existing || assignment.isPrimary) {
          activeAssignmentByBot.set(assignment.botId, assignment);
        }
      }
    }

    const bots = botDocs
      .map((doc) => {
        const botId = toStringField(doc.fields, 'id');
        const assignment = activeAssignmentByBot.get(botId) ?? null;
        const phone = assignment ? phoneById.get(assignment.whatsappPhoneNumberId) ?? null : null;
        return this.mapAIBot(doc, assignment, phone);
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    this.runtimeBots.set(tenantId, bots);
    return bots;
  }

  async getAIBotById(
    tenantId: string,
    botId: string,
    token?: string,
  ): Promise<AIBotSummary | null> {
    const authToken = await this.resolveAuthToken(token);
    if (!authToken) {
      return (this.runtimeBots.get(tenantId) ?? []).find((b) => b.id === botId) ?? null;
    }

    const doc = await this.getDoc(`tenants/${tenantId}/ai_bots/${botId}`, authToken);
    if (!doc) return null;

    const [assignments, phones] = await Promise.all([
      this.listAIBotPhoneAssignments(tenantId, botId, authToken),
      this.listTenantWhatsAppPhoneNumbers(tenantId, authToken),
    ]);
    const activeAssignment =
      assignments.find((a) => a.status === 'active' && a.isPrimary) ??
      assignments.find((a) => a.status === 'active') ??
      null;
    const phone = activeAssignment
      ? phones.find((p) => p.id === activeAssignment.whatsappPhoneNumberId) ?? null
      : null;

    return this.mapAIBot(doc, activeAssignment, phone);
  }

  async createAIBot(input: CreateAIBotInput, token: string): Promise<AIBotSummary> {
    const botId = `bot_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    let verifiedPhone: WhatsAppPhoneNumberSummary | null = null;
    if (input.whatsappPhoneNumberId) {
      verifiedPhone = await this.assertEligibleTenantPhone(
        input.tenantId,
        input.whatsappPhoneNumberId,
        token,
      );
    }

    const writes: unknown[] = [
      {
        update: {
          name: `${this.docPrefix}/tenants/${input.tenantId}/ai_bots/${botId}`,
          fields: {
            id: { stringValue: botId },
            tenantId: { stringValue: input.tenantId },
            name: { stringValue: input.name.slice(0, 120) },
            description: { stringValue: input.description.slice(0, 500) },
            status: { stringValue: 'draft' },
            botType: { stringValue: input.botType },
            systemPrompt: { stringValue: input.systemPrompt.slice(0, 12000) },
            language: { stringValue: input.language },
            personality: { stringValue: input.personality },
            provider: { stringValue: input.provider },
            modelId: { stringValue: input.modelId.slice(0, 128) },
            temperature: { doubleValue: Number(input.temperature) },
            maxOutputTokens: { integerValue: String(Math.trunc(input.maxOutputTokens)) },
            fallbackMessage: { stringValue: input.fallbackMessage.slice(0, 1000) },
            welcomeMessage: { stringValue: input.welcomeMessage.slice(0, 1000) },
            responseEnabled: { booleanValue: input.responseEnabled },
          },
        },
        currentDocument: { exists: false },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      },
      {
        update: {
          name: `${this.docPrefix}/tenants/${input.tenantId}/ai_bot_settings/${botId}`,
          fields: {
            id: { stringValue: botId },
            botId: { stringValue: botId },
            tenantId: { stringValue: input.tenantId },
            responseLanguage: { stringValue: input.language },
            detectUserLanguage: { booleanValue: false },
            useConversationHistory: { booleanValue: true },
            conversationHistoryLimit: { integerValue: '10' },
            responseDelaySeconds: { integerValue: '0' },
            typingIndicatorEnabled: { booleanValue: true },
            welcomeMessageEnabled: { booleanValue: Boolean(input.welcomeMessage.trim()) },
            fallbackEnabled: { booleanValue: true },
            maximumResponseLength: { integerValue: '1200' },
          },
        },
        currentDocument: { exists: false },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      },
    ];

    if (verifiedPhone) {
      const assignmentId = this.deterministicDocId('asg', botId, verifiedPhone.id);
      writes.push({
        update: {
          name: `${this.docPrefix}/tenants/${input.tenantId}/ai_bot_assignments/${assignmentId}`,
          fields: {
            id: { stringValue: assignmentId },
            tenantId: { stringValue: input.tenantId },
            botId: { stringValue: botId },
            whatsappPhoneNumberId: { stringValue: verifiedPhone.id },
            isPrimary: { booleanValue: true },
            status: { stringValue: 'active' },
          },
        },
        currentDocument: { exists: false },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      });
    }

    await this.commitWrites(writes, token);
    const created = await this.getAIBotById(input.tenantId, botId, token);
    if (!created) {
      throw new AppError(500, 'AI_BOT_CREATE_FAILED', 'Failed to load created AI bot');
    }
    return created;
  }

  async updateAIBot(
    tenantId: string,
    botId: string,
    input: UpdateAIBotInput,
    token: string,
  ): Promise<AIBotSummary> {
    const existing = await this.getAIBotById(tenantId, botId, token);
    if (!existing) {
      throw new NotFoundError('AI bot not found');
    }

    const fields: Record<string, FirestoreValue> = {};
    if (input.name !== undefined) fields.name = { stringValue: input.name.slice(0, 120) };
    if (input.description !== undefined)
      fields.description = { stringValue: input.description.slice(0, 500) };
    if (input.botType !== undefined) fields.botType = { stringValue: input.botType };
    if (input.provider !== undefined) fields.provider = { stringValue: input.provider };
    if (input.modelId !== undefined) fields.modelId = { stringValue: input.modelId.slice(0, 128) };
    if (input.systemPrompt !== undefined)
      fields.systemPrompt = { stringValue: input.systemPrompt.slice(0, 12000) };
    if (input.language !== undefined) fields.language = { stringValue: input.language };
    if (input.personality !== undefined) fields.personality = { stringValue: input.personality };
    if (input.temperature !== undefined)
      fields.temperature = { doubleValue: Number(input.temperature) };
    if (input.maxOutputTokens !== undefined)
      fields.maxOutputTokens = { integerValue: String(Math.trunc(input.maxOutputTokens)) };
    if (input.welcomeMessage !== undefined)
      fields.welcomeMessage = { stringValue: input.welcomeMessage.slice(0, 1000) };
    if (input.fallbackMessage !== undefined)
      fields.fallbackMessage = { stringValue: input.fallbackMessage.slice(0, 1000) };
    if (input.responseEnabled !== undefined)
      fields.responseEnabled = { booleanValue: input.responseEnabled };

    if (Object.keys(fields).length > 0) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/ai_bots/${botId}`,
              fields,
            },
            updateMask: { fieldPaths: Object.keys(fields) },
            currentDocument: { exists: true },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        token,
      );
    }

    const updated = await this.getAIBotById(tenantId, botId, token);
    if (!updated) throw new NotFoundError('AI bot not found');
    return updated;
  }

  async updateAIBotStatus(
    tenantId: string,
    botId: string,
    status: AIBotStatus,
    token: string,
  ): Promise<AIBotSummary> {
    const existing = await this.getAIBotById(tenantId, botId, token);
    if (!existing) throw new NotFoundError('AI bot not found');

    await this.commitWrites(
      [
        {
          update: {
            name: `${this.docPrefix}/tenants/${tenantId}/ai_bots/${botId}`,
            fields: {
              status: { stringValue: status },
            },
          },
          updateMask: { fieldPaths: ['status'] },
          currentDocument: { exists: true },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ],
      token,
    );

    const updated = await this.getAIBotById(tenantId, botId, token);
    if (!updated) throw new NotFoundError('AI bot not found');
    return updated;
  }

  async archiveAIBot(tenantId: string, botId: string, token: string): Promise<AIBotSummary> {
    const existing = await this.getAIBotById(tenantId, botId, token);
    if (!existing) throw new NotFoundError('AI bot not found');

    const assignments = await this.listAIBotPhoneAssignments(tenantId, botId, token);
    const writes: unknown[] = [
      {
        update: {
          name: `${this.docPrefix}/tenants/${tenantId}/ai_bots/${botId}`,
          fields: {
            status: { stringValue: 'archived' },
            responseEnabled: { booleanValue: false },
          },
        },
        updateMask: { fieldPaths: ['status', 'responseEnabled'] },
        currentDocument: { exists: true },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      },
    ];

    for (const assignment of assignments) {
      if (assignment.status === 'active') {
        writes.push({
          update: {
            name: `${this.docPrefix}/tenants/${tenantId}/ai_bot_assignments/${assignment.id}`,
            fields: {
              status: { stringValue: 'inactive' },
            },
          },
          updateMask: { fieldPaths: ['status'] },
          currentDocument: { exists: true },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        });
      }
    }

    await this.commitWrites(writes, token);
    const updated = await this.getAIBotById(tenantId, botId, token);
    if (!updated) throw new NotFoundError('AI bot not found');
    return updated;
  }

  async deleteAIBot(tenantId: string, botId: string, token: string): Promise<AIBotSummary> {
    const existing = await this.getAIBotById(tenantId, botId, token);
    if (!existing) throw new NotFoundError('AI bot not found');

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const [assignmentDocs, usageDocs, kbDocs] = await Promise.all([
        this.listDocs(`tenants/${tenantId}/ai_bot_assignments`, token),
        this.listDocs(`tenants/${tenantId}/ai_bot_usage`, token),
        this.listDocs(`tenants/${tenantId}/ai_bot_knowledge_bases`, token),
      ]);

      const deletes: unknown[] = [
        { delete: `${this.docPrefix}/tenants/${tenantId}/ai_bots/${botId}` },
        { delete: `${this.docPrefix}/tenants/${tenantId}/ai_bot_settings/${botId}` },
      ];
      for (const doc of [...assignmentDocs, ...usageDocs, ...kbDocs]) {
        if (toStringField(doc.fields, 'botId') === botId && doc.name) {
          deletes.push({ delete: doc.name });
        }
      }

      await this.commitWritesInBatches(deletes, token);
      return existing;
    }

    this.runtimeBots.set(
      tenantId,
      (this.runtimeBots.get(tenantId) ?? []).filter((b) => b.id !== botId),
    );
    this.runtimeBotAssignments.set(
      tenantId,
      (this.runtimeBotAssignments.get(tenantId) ?? []).filter((a) => a.botId !== botId),
    );
    this.runtimeBotSettings.delete(`${tenantId}:${botId}`);
    for (const [mapKey, list] of this.runtimeBotKbs.entries()) {
      if (mapKey.startsWith(`${tenantId}:`)) {
        this.runtimeBotKbs.set(
          mapKey,
          list.filter((a) => a.botId !== botId),
        );
      }
    }
    return existing;
  }

  async duplicateAIBot(tenantId: string, botId: string, token: string): Promise<AIBotSummary> {
    const source = await this.getAIBotById(tenantId, botId, token);
    if (!source) throw new NotFoundError('AI bot not found');

    const settings = await this.getAIBotSettings(tenantId, botId, token);
    const clone = await this.createAIBot(
      {
        tenantId,
        name: `${source.name.slice(0, 108)} (Copy)`,
        description: source.description,
        botType: source.botType,
        whatsappPhoneNumberId: null,
        provider: source.provider,
        modelId: source.modelId,
        systemPrompt: source.systemPrompt,
        language: source.language,
        personality: source.personality,
        temperature: source.temperature,
        maxOutputTokens: source.maxOutputTokens,
        welcomeMessage: source.welcomeMessage,
        fallbackMessage: source.fallbackMessage,
        responseEnabled: source.responseEnabled,
      },
      token,
    );

    await this.updateAIBotSettings(
      tenantId,
      clone.id,
      {
        responseLanguage: settings.responseLanguage,
        detectUserLanguage: settings.detectUserLanguage,
        useConversationHistory: settings.useConversationHistory,
        conversationHistoryLimit: settings.conversationHistoryLimit,
        responseDelaySeconds: settings.responseDelaySeconds,
        typingIndicatorEnabled: settings.typingIndicatorEnabled,
        welcomeMessageEnabled: settings.welcomeMessageEnabled,
        fallbackEnabled: settings.fallbackEnabled,
        maximumResponseLength: settings.maximumResponseLength,
      },
      token,
    );

    return clone;
  }

  async getAIBotSettings(
    tenantId: string,
    botId: string,
    token?: string,
  ): Promise<AIBotSettingsRecord> {
    const authToken = await this.resolveAuthToken(token);
    const cacheKey = `${tenantId}:${botId}`;
    if (!authToken) {
      const cached = this.runtimeBotSettings.get(cacheKey);
      if (cached) return cached;
      const now = new Date().toISOString();
      const bot = (this.runtimeBots.get(tenantId) ?? []).find((b) => b.id === botId);
      const fallback: AIBotSettingsRecord = {
        id: botId,
        botId,
        tenantId,
        responseLanguage: bot?.language ?? 'English',
        detectUserLanguage: false,
        useConversationHistory: true,
        conversationHistoryLimit: 10,
        responseDelaySeconds: 0,
        typingIndicatorEnabled: true,
        welcomeMessageEnabled: Boolean(bot?.welcomeMessage?.trim()),
        fallbackEnabled: true,
        maximumResponseLength: 1200,
        createdAt: now,
        updatedAt: now,
      };
      this.runtimeBotSettings.set(cacheKey, fallback);
      return fallback;
    }

    const botDoc = await this.getDoc(`tenants/${tenantId}/ai_bots/${botId}`, authToken);
    if (!botDoc) throw new NotFoundError('AI bot not found');

    const doc = await this.getDoc(`tenants/${tenantId}/ai_bot_settings/${botId}`, authToken);
    if (doc) {
      const mapped = this.mapAIBotSettings(doc);
      this.runtimeBotSettings.set(cacheKey, mapped);
      return mapped;
    }

    const bot = this.mapAIBot(botDoc);
    await this.commitWrites(
      [
        {
          update: {
            name: `${this.docPrefix}/tenants/${tenantId}/ai_bot_settings/${botId}`,
            fields: {
              id: { stringValue: botId },
              botId: { stringValue: botId },
              tenantId: { stringValue: tenantId },
              responseLanguage: { stringValue: bot.language },
              detectUserLanguage: { booleanValue: false },
              useConversationHistory: { booleanValue: true },
              conversationHistoryLimit: { integerValue: '10' },
              responseDelaySeconds: { integerValue: '0' },
              typingIndicatorEnabled: { booleanValue: true },
              welcomeMessageEnabled: { booleanValue: Boolean(bot.welcomeMessage.trim()) },
              fallbackEnabled: { booleanValue: true },
              maximumResponseLength: { integerValue: '1200' },
            },
          },
          currentDocument: { exists: false },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        },
      ],
      authToken,
    );

    const created = await this.getDoc(`tenants/${tenantId}/ai_bot_settings/${botId}`, authToken);
    if (!created) {
      throw new AppError(500, 'AI_BOT_SETTINGS_FAILED', 'Failed to initialize bot settings');
    }
    const mapped = this.mapAIBotSettings(created);
    this.runtimeBotSettings.set(cacheKey, mapped);
    return mapped;
  }

  async updateAIBotSettings(
    tenantId: string,
    botId: string,
    input: UpdateAIBotSettingsInput,
    token: string,
  ): Promise<AIBotSettingsRecord> {
    await this.getAIBotSettings(tenantId, botId, token);

    const fields: Record<string, FirestoreValue> = {};
    if (input.responseLanguage !== undefined)
      fields.responseLanguage = { stringValue: input.responseLanguage };
    if (input.detectUserLanguage !== undefined)
      fields.detectUserLanguage = { booleanValue: input.detectUserLanguage };
    if (input.useConversationHistory !== undefined)
      fields.useConversationHistory = { booleanValue: input.useConversationHistory };
    if (input.conversationHistoryLimit !== undefined)
      fields.conversationHistoryLimit = {
        integerValue: String(Math.trunc(input.conversationHistoryLimit)),
      };
    if (input.responseDelaySeconds !== undefined)
      fields.responseDelaySeconds = {
        integerValue: String(Math.trunc(input.responseDelaySeconds)),
      };
    if (input.typingIndicatorEnabled !== undefined)
      fields.typingIndicatorEnabled = { booleanValue: input.typingIndicatorEnabled };
    if (input.welcomeMessageEnabled !== undefined)
      fields.welcomeMessageEnabled = { booleanValue: input.welcomeMessageEnabled };
    if (input.fallbackEnabled !== undefined)
      fields.fallbackEnabled = { booleanValue: input.fallbackEnabled };
    if (input.maximumResponseLength !== undefined)
      fields.maximumResponseLength = {
        integerValue: String(Math.trunc(input.maximumResponseLength)),
      };

    if (Object.keys(fields).length > 0) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/ai_bot_settings/${botId}`,
              fields,
            },
            updateMask: { fieldPaths: Object.keys(fields) },
            currentDocument: { exists: true },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        token,
      );
    }

    const updated = await this.getDoc(`tenants/${tenantId}/ai_bot_settings/${botId}`, token);
    if (!updated) throw new NotFoundError('AI bot settings not found');
    return this.mapAIBotSettings(updated);
  }

  async listAIBotPhoneAssignments(
    tenantId: string,
    botId: string,
    token: string,
  ): Promise<AIBotPhoneAssignmentRecord[]> {
    const [docs, phones] = await Promise.all([
      this.listDocs(`tenants/${tenantId}/ai_bot_assignments`, token),
      this.listTenantWhatsAppPhoneNumbers(tenantId, token),
    ]);
    const phoneById = new Map(phones.map((p) => [p.id, p]));

    return docs
      .map((d) => {
        const phoneId = toStringField(d.fields, 'whatsappPhoneNumberId');
        return this.mapAIBotAssignment(d, phoneById.get(phoneId) ?? null);
      })
      .filter((a) => a.botId === botId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async assignBotPhoneNumber(
    tenantId: string,
    botId: string,
    whatsappPhoneNumberId: string,
    isPrimary: boolean,
    token: string,
  ): Promise<AIBotPhoneAssignmentRecord> {
    const bot = await this.getAIBotById(tenantId, botId, token);
    if (!bot) throw new NotFoundError('AI bot not found');
    if (bot.status === 'archived') {
      throw new ConflictError('Cannot assign a WhatsApp phone number to an archived bot.');
    }

    const phone = await this.assertEligibleTenantPhone(tenantId, whatsappPhoneNumberId, token);

    if (bot.status === 'active' && isPrimary) {
      await this.assertNoActivePrimaryPhoneConflict(tenantId, botId, [phone.id], token);
    }

    const assignmentId = this.deterministicDocId('asg', botId, phone.id);
    const existing = await this.getDoc(
      `tenants/${tenantId}/ai_bot_assignments/${assignmentId}`,
      token,
    );

    const writes: unknown[] = [
      existing
        ? {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/ai_bot_assignments/${assignmentId}`,
              fields: {
                isPrimary: { booleanValue: isPrimary },
                status: { stringValue: 'active' },
              },
            },
            updateMask: { fieldPaths: ['isPrimary', 'status'] },
            currentDocument: { exists: true },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          }
        : {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/ai_bot_assignments/${assignmentId}`,
              fields: {
                id: { stringValue: assignmentId },
                tenantId: { stringValue: tenantId },
                botId: { stringValue: botId },
                whatsappPhoneNumberId: { stringValue: phone.id },
                isPrimary: { booleanValue: isPrimary },
                status: { stringValue: 'active' },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
    ];

    await this.commitWrites(writes, token);
    const saved = await this.getDoc(
      `tenants/${tenantId}/ai_bot_assignments/${assignmentId}`,
      token,
    );
    if (!saved) {
      throw new AppError(500, 'BOT_ASSIGNMENT_FAILED', 'Failed to persist bot phone assignment');
    }
    return this.mapAIBotAssignment(saved, phone);
  }

  async unassignBotPhoneNumber(
    tenantId: string,
    botId: string,
    whatsappPhoneNumberId: string,
    token: string,
  ): Promise<void> {
    const bot = await this.getAIBotById(tenantId, botId, token);
    if (!bot) throw new NotFoundError('AI bot not found');

    const assignments = await this.listAIBotPhoneAssignments(tenantId, botId, token);
    const phones = await this.listTenantWhatsAppPhoneNumbers(tenantId, token);
    const matchedPhone = phones.find(
      (p) => p.id === whatsappPhoneNumberId || p.phoneNumberId === whatsappPhoneNumberId,
    );
    const normalizedPhoneId = matchedPhone?.id ?? whatsappPhoneNumberId;

    const target = assignments.find(
      (a) =>
        (a.whatsappPhoneNumberId === normalizedPhoneId ||
          a.whatsappPhoneNumberId === whatsappPhoneNumberId) &&
        a.status === 'active',
    );
    if (!target) {
      throw new NotFoundError('Phone number assignment not found for this bot.');
    }

    const remainingActive = assignments.filter(
      (a) => a.id !== target.id && a.status === 'active',
    );
    const writes: unknown[] = [
      {
        update: {
          name: `${this.docPrefix}/tenants/${tenantId}/ai_bot_assignments/${target.id}`,
          fields: {
            status: { stringValue: 'inactive' },
          },
        },
        updateMask: { fieldPaths: ['status'] },
        currentDocument: { exists: true },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      },
    ];

    if (bot.status === 'active' && remainingActive.length === 0) {
      writes.push({
        update: {
          name: `${this.docPrefix}/tenants/${tenantId}/ai_bots/${botId}`,
          fields: {
            status: { stringValue: 'paused' },
          },
        },
        updateMask: { fieldPaths: ['status'] },
        currentDocument: { exists: true },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      });
    }

    await this.commitWrites(writes, token);
  }

  async activateAIBot(tenantId: string, botId: string, token: string): Promise<AIBotSummary> {
    const bot = await this.getAIBotById(tenantId, botId, token);
    if (!bot) throw new NotFoundError('AI bot not found');
    if (bot.status === 'archived') {
      throw new ConflictError('Archived bots cannot be activated.');
    }
    if (bot.systemPrompt.trim().length < 10) {
      throw new ConflictError('Bot must have a valid system prompt before activation.');
    }

    const assignments = await this.listAIBotPhoneAssignments(tenantId, botId, token);
    const activeAssignments = assignments.filter((a) => a.status === 'active');
    if (activeAssignments.length === 0) {
      throw new ConflictError(
        'Assign at least one connected WhatsApp Business phone number before activating this bot.',
        'BOT_PHONE_REQUIRED',
      );
    }

    for (const assignment of activeAssignments) {
      await this.assertEligibleTenantPhone(tenantId, assignment.whatsappPhoneNumberId, token);
    }

    const primaryPhoneIds = activeAssignments
      .filter((a) => a.isPrimary)
      .map((a) => a.whatsappPhoneNumberId);
    await this.assertNoActivePrimaryPhoneConflict(tenantId, botId, primaryPhoneIds, token);

    await this.commitWrites(
      [
        {
          update: {
            name: `${this.docPrefix}/tenants/${tenantId}/ai_bots/${botId}`,
            fields: {
              status: { stringValue: 'active' },
              responseEnabled: { booleanValue: true },
            },
          },
          updateMask: { fieldPaths: ['status', 'responseEnabled'] },
          currentDocument: { exists: true },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ],
      token,
    );

    const updated = await this.getAIBotById(tenantId, botId, token);
    if (!updated) throw new NotFoundError('AI bot not found');
    return updated;
  }

  async resolveActiveBotForPhoneNumber(
    tenantId: string,
    whatsappPhoneNumberId: string,
    token?: string,
  ): Promise<AIBotSummary | null> {
    const authToken = await this.resolveAuthToken(token);
    if (!authToken) {
      const phones = this.runtimePhones.get(tenantId) ?? [];
      const bots = this.runtimeBots.get(tenantId) ?? [];
      const assignments = this.runtimeBotAssignments.get(tenantId) ?? [];

      const matchedPhone = phones.find(
        (p) => p.id === whatsappPhoneNumberId || p.phoneNumberId === whatsappPhoneNumberId,
      );
      const targetIds = new Set(
        [whatsappPhoneNumberId, matchedPhone?.id, matchedPhone?.phoneNumberId].filter(
          Boolean,
        ) as string[],
      );

      const activeBotsById = new Map(
        bots.filter((b) => b.status === 'active').map((b) => [b.id, b]),
      );

      const matchingAssignment = assignments.find(
        (a) =>
          a.status === 'active' &&
          a.isPrimary &&
          targetIds.has(a.whatsappPhoneNumberId) &&
          activeBotsById.has(a.botId),
      );
      return matchingAssignment ? activeBotsById.get(matchingAssignment.botId) ?? null : null;
    }

    const [phones, assignmentDocs, bots] = await Promise.all([
      this.listTenantWhatsAppPhoneNumbers(tenantId, authToken),
      this.listDocs(`tenants/${tenantId}/ai_bot_assignments`, authToken),
      this.listAIBots(tenantId, authToken),
    ]);

    const matchedPhone = phones.find(
      (p) => p.id === whatsappPhoneNumberId || p.phoneNumberId === whatsappPhoneNumberId,
    );
    const targetIds = new Set(
      [whatsappPhoneNumberId, matchedPhone?.id, matchedPhone?.phoneNumberId].filter(
        Boolean,
      ) as string[],
    );

    const activeBotsById = new Map(
      bots.filter((b) => b.status === 'active').map((b) => [b.id, b]),
    );

    const matchingAssignment = assignmentDocs
      .map((d) => this.mapAIBotAssignment(d))
      .find(
        (a) =>
          a.status === 'active' &&
          a.isPrimary &&
          targetIds.has(a.whatsappPhoneNumberId) &&
          activeBotsById.has(a.botId),
      );

    if (!matchingAssignment) return null;
    return activeBotsById.get(matchingAssignment.botId) ?? null;
  }

  async recordAIBotUsage(
    input: RecordAIBotUsageInput,
    token?: string,
  ): Promise<AIBotUsageRecord> {
    const usageId = `usg_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const nowIso = new Date().toISOString();
    const record: AIBotUsageRecord = {
      id: usageId,
      tenantId: input.tenantId,
      botId: input.botId,
      provider: input.provider,
      modelId: input.modelId,
      inputTokens: Math.max(0, Math.trunc(input.inputTokens)),
      outputTokens: Math.max(0, Math.trunc(input.outputTokens)),
      estimatedCost: Math.max(0, Number(input.estimatedCost)),
      status: input.status,
      createdAt: nowIso,
    };

    const existing = this.runtimeUsage.get(input.tenantId) ?? [];
    this.runtimeUsage.set(input.tenantId, [record, ...existing].slice(0, 500));

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${input.tenantId}/ai_bot_usage/${usageId}`,
              fields: {
                id: { stringValue: usageId },
                tenantId: { stringValue: input.tenantId },
                botId: { stringValue: input.botId },
                provider: { stringValue: input.provider },
                modelId: { stringValue: input.modelId.slice(0, 128) },
                inputTokens: { integerValue: String(record.inputTokens) },
                outputTokens: { integerValue: String(record.outputTokens) },
                estimatedCost: { doubleValue: record.estimatedCost },
                status: { stringValue: input.status },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        authToken,
      );
    }

    return record;
  }

  async listAIBotUsage(
    tenantId: string,
    botId: string | undefined,
    limit: number,
    token?: string,
  ): Promise<AIBotUsageRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, AIBotUsageRecord>();
    for (const r of this.runtimeUsage.get(tenantId) ?? []) {
      merged.set(r.id, r);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/ai_bot_usage`, authToken);
      for (const d of docs) {
        const mapped = this.mapAIBotUsage(d);
        merged.set(mapped.id, mapped);
      }
    }
    return Array.from(merged.values())
      .filter((u) => !botId || u.botId === botId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, Math.max(1, limit));
  }

  async getAIBotUsageSummary(
    tenantId: string,
    botId: string | undefined,
    token: string,
  ): Promise<AIBotUsageSummary> {
    const records = await this.listAIBotUsage(tenantId, botId, 500, token);
    const totalInputTokens = records.reduce((sum, r) => sum + r.inputTokens, 0);
    const totalOutputTokens = records.reduce((sum, r) => sum + r.outputTokens, 0);
    const estimatedCost = Number(
      records.reduce((sum, r) => sum + r.estimatedCost, 0).toFixed(6),
    );
    return {
      tenantId,
      totalRequests: records.length,
      successfulRequests: records.filter((r) => r.status === 'success').length,
      failedRequests: records.filter((r) => r.status === 'error').length,
      totalInputTokens,
      totalOutputTokens,
      totalTokens: totalInputTokens + totalOutputTokens,
      estimatedCost,
    };
  }

  async getOrCreateConversation(
    params: {
      tenantId: string;
      botId: string | null;
      whatsappPhoneNumberId: string;
      contactPhoneNumber: string;
      contactId?: string | null;
    },
    token?: string,
  ): Promise<ConversationRecord> {
    const convId = this.deterministicDocId(
      'cnv',
      params.tenantId,
      params.botId || 'unassigned',
      params.whatsappPhoneNumberId,
      params.contactPhoneNumber,
    );

    const existingRuntime = this.runtimeConversations.get(convId);
    if (existingRuntime && existingRuntime.tenantId === params.tenantId) {
      return existingRuntime;
    }

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const existing = await this.getDoc(
        `tenants/${params.tenantId}/conversations/${convId}`,
        authToken,
      );
      if (existing) {
        const mapped = this.mapConversation(existing);
        this.runtimeConversations.set(convId, mapped);
        return mapped;
      }

      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${params.tenantId}/conversations/${convId}`,
              fields: {
                id: { stringValue: convId },
                tenantId: { stringValue: params.tenantId },
                botId: params.botId ? { stringValue: params.botId } : { nullValue: null },
                whatsappPhoneNumberId: { stringValue: params.whatsappPhoneNumberId },
                contactId: params.contactId
                  ? { stringValue: params.contactId }
                  : { nullValue: null },
                contactPhoneNumber: { stringValue: params.contactPhoneNumber.slice(0, 64) },
                status: { stringValue: 'open' },
                handlingMode: { stringValue: 'AI_ACTIVE' },
                assignedAgentId: { nullValue: null },
                assignedAgentName: { nullValue: null },
                unreadCount: { integerValue: '0' },
                lastInboundMessageAt: { nullValue: null },
                serviceWindowExpiresAt: { nullValue: null },
                lastMessagePreview: { nullValue: null },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'lastMessageAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
        authToken,
      );

      const created = await this.getDoc(
        `tenants/${params.tenantId}/conversations/${convId}`,
        authToken,
      );
      if (created) {
        const mapped = this.mapConversation(created);
        this.runtimeConversations.set(convId, mapped);
        return mapped;
      }
    }

    const nowIso = new Date().toISOString();
    const record: ConversationRecord = {
      id: convId,
      tenantId: params.tenantId,
      botId: params.botId,
      whatsappPhoneNumberId: params.whatsappPhoneNumberId,
      contactId: params.contactId ?? null,
      contactPhoneNumber: params.contactPhoneNumber.slice(0, 64),
      status: 'open',
      handlingMode: 'AI_ACTIVE',
      assignedAgentId: null,
      assignedAgentName: null,
      unreadCount: 0,
      lastInboundMessageAt: null,
      serviceWindowExpiresAt: null,
      lastMessagePreview: null,
      lastMessageAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.runtimeConversations.set(convId, record);
    return record;
  }

  async findOrCreateWhatsAppConversation(
    params: {
      tenantId: string;
      whatsappPhoneNumberId: string;
      contactPhoneNumber: string;
      contactId: string | null;
      botId: string | null;
      isInboundCustomerMessage?: boolean;
      lastInboundMessageAt?: string | null;
      serviceWindowExpiresAt?: string | null;
    },
    token?: string,
  ): Promise<ConversationRecord> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, ConversationRecord>();
    for (const c of this.runtimeConversations.values()) {
      if (c.tenantId === params.tenantId) {
        merged.set(c.id, c);
      }
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${params.tenantId}/conversations`, authToken);
      for (const d of docs) {
        const mapped = this.mapConversation(d);
        merged.set(mapped.id, mapped);
        this.runtimeConversations.set(mapped.id, mapped);
      }
    }

    const existingOpen = Array.from(merged.values()).find(
      (c) =>
        c.tenantId === params.tenantId &&
        c.whatsappPhoneNumberId === params.whatsappPhoneNumberId &&
        c.contactPhoneNumber === params.contactPhoneNumber &&
        c.status === 'open',
    );

    const nowIso = new Date().toISOString();
    if (existingOpen) {
      const updated: ConversationRecord = {
        ...existingOpen,
        contactId: params.contactId ?? existingOpen.contactId,
        botId: params.botId ?? existingOpen.botId,
        lastInboundMessageAt: params.isInboundCustomerMessage
          ? params.lastInboundMessageAt ?? nowIso
          : existingOpen.lastInboundMessageAt,
        serviceWindowExpiresAt: params.isInboundCustomerMessage
          ? params.serviceWindowExpiresAt ?? existingOpen.serviceWindowExpiresAt
          : existingOpen.serviceWindowExpiresAt,
        updatedAt: nowIso,
      };
      this.runtimeConversations.set(existingOpen.id, updated);

      if (authToken) {
        const fields: Record<string, FirestoreValue> = {};
        if (updated.contactId !== existingOpen.contactId) {
          fields.contactId = toOptionalFirestoreString(updated.contactId);
        }
        if (updated.botId !== existingOpen.botId) {
          fields.botId = toOptionalFirestoreString(updated.botId);
        }
        if (params.isInboundCustomerMessage) {
          fields.lastInboundMessageAt = this.toOptionalFirestoreTimestamp(
            updated.lastInboundMessageAt,
          );
          fields.serviceWindowExpiresAt = this.toOptionalFirestoreTimestamp(
            updated.serviceWindowExpiresAt,
          );
        }
        if (Object.keys(fields).length > 0) {
          await this.commitWrites(
            [
              {
                update: {
                  name: `${this.docPrefix}/tenants/${params.tenantId}/conversations/${existingOpen.id}`,
                  fields,
                },
                updateMask: { fieldPaths: Object.keys(fields) },
                currentDocument: { exists: true },
                updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
              },
            ],
            authToken,
          ).catch(() => {});
        }
      }
      return updated;
    }

    const convId = this.deterministicDocId(
      'wa_cnv',
      params.tenantId,
      params.whatsappPhoneNumberId,
      params.contactPhoneNumber,
      String(Date.now()),
    );

    const record: ConversationRecord = {
      id: convId,
      tenantId: params.tenantId,
      botId: params.botId,
      whatsappPhoneNumberId: params.whatsappPhoneNumberId,
      contactId: params.contactId,
      contactPhoneNumber: params.contactPhoneNumber.slice(0, 64),
      status: 'open',
      handlingMode: 'AI_ACTIVE',
      assignedAgentId: null,
      assignedAgentName: null,
      unreadCount: 0,
      lastInboundMessageAt: params.isInboundCustomerMessage
        ? params.lastInboundMessageAt ?? nowIso
        : null,
      serviceWindowExpiresAt: params.isInboundCustomerMessage
        ? params.serviceWindowExpiresAt ?? null
        : null,
      lastMessagePreview: null,
      lastMessageAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.runtimeConversations.set(convId, record);

    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${params.tenantId}/conversations/${convId}`,
              fields: {
                id: { stringValue: convId },
                tenantId: { stringValue: params.tenantId },
                botId: toOptionalFirestoreString(record.botId),
                whatsappPhoneNumberId: { stringValue: record.whatsappPhoneNumberId },
                contactId: toOptionalFirestoreString(record.contactId),
                contactPhoneNumber: { stringValue: record.contactPhoneNumber },
                status: { stringValue: 'open' },
                handlingMode: { stringValue: 'AI_ACTIVE' },
                assignedAgentId: { nullValue: null },
                assignedAgentName: { nullValue: null },
                unreadCount: { integerValue: '0' },
                lastInboundMessageAt: this.toOptionalFirestoreTimestamp(
                  record.lastInboundMessageAt,
                ),
                serviceWindowExpiresAt: this.toOptionalFirestoreTimestamp(
                  record.serviceWindowExpiresAt,
                ),
                lastMessagePreview: { nullValue: null },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'lastMessageAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return record;
  }

  async appendConversationMessage(
    params: AppendConversationMessageInput,
    token?: string,
  ): Promise<ConversationMessageRecord> {
    const messageId = `msg_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const nowIso = new Date().toISOString();
    const cleanContent = params.content.slice(0, 12000);
    const preview = cleanContent.slice(0, 160);

    const message: ConversationMessageRecord = {
      id: messageId,
      tenantId: params.tenantId,
      conversationId: params.conversationId,
      direction: params.direction,
      messageType: params.messageType,
      content: cleanContent,
      metaMessageId: params.metaMessageId ?? null,
      rawMetadata: params.rawMetadata ?? null,
      deliveryStatus: params.deliveryStatus ?? null,
      sentAt: params.sentAt ?? null,
      deliveredAt: null,
      readAt: null,
      failedAt: params.deliveryStatus === 'FAILED' ? nowIso : null,
      failureCode: params.failureCode ?? null,
      provider: params.provider,
      modelId: params.modelId,
      inputTokens: params.inputTokens,
      outputTokens: params.outputTokens,
      createdAt: nowIso,
    };

    this.runtimeMessages.set(messageId, message);

    const existingConv = this.runtimeConversations.get(params.conversationId);
    if (existingConv && existingConv.tenantId === params.tenantId) {
      this.runtimeConversations.set(params.conversationId, {
        ...existingConv,
        status: existingConv.status === 'archived' ? 'archived' : 'open',
        unreadCount: params.incrementUnread ? existingConv.unreadCount + 1 : existingConv.unreadCount,
        lastInboundMessageAt:
          params.lastInboundMessageAt ?? existingConv.lastInboundMessageAt,
        serviceWindowExpiresAt:
          params.serviceWindowExpiresAt ?? existingConv.serviceWindowExpiresAt,
        lastMessagePreview: preview,
        lastMessageAt: nowIso,
        updatedAt: nowIso,
      });
    }

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const rawMetadataJson = params.rawMetadata
        ? JSON.stringify(params.rawMetadata).slice(0, 4000)
        : null;
      const convFields: Record<string, FirestoreValue> = {
        status: { stringValue: existingConv?.status === 'archived' ? 'archived' : 'open' },
        lastMessagePreview: { stringValue: preview },
      };
      if (params.incrementUnread) {
        const nextUnread = (existingConv?.unreadCount ?? 0) + 1;
        convFields.unreadCount = { integerValue: String(nextUnread) };
      }
      if (params.lastInboundMessageAt) {
        convFields.lastInboundMessageAt = { timestampValue: params.lastInboundMessageAt };
      }
      if (params.serviceWindowExpiresAt) {
        convFields.serviceWindowExpiresAt = { timestampValue: params.serviceWindowExpiresAt };
      }

      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${params.tenantId}/conversation_messages/${messageId}`,
              fields: {
                id: { stringValue: messageId },
                tenantId: { stringValue: params.tenantId },
                conversationId: { stringValue: params.conversationId },
                direction: { stringValue: params.direction },
                messageType: { stringValue: params.messageType },
                content: { stringValue: cleanContent },
                metaMessageId: toOptionalFirestoreString(message.metaMessageId),
                rawMetadataJson: toOptionalFirestoreString(rawMetadataJson),
                deliveryStatus: toOptionalFirestoreString(message.deliveryStatus),
                sentAt: this.toOptionalFirestoreTimestamp(message.sentAt),
                deliveredAt: { nullValue: null },
                readAt: { nullValue: null },
                failedAt: this.toOptionalFirestoreTimestamp(message.failedAt),
                failureCode: toOptionalFirestoreString(message.failureCode),
                provider: params.provider ? { stringValue: params.provider } : { nullValue: null },
                modelId: toOptionalFirestoreString(params.modelId),
                inputTokens:
                  params.inputTokens !== null
                    ? { integerValue: String(Math.max(0, Math.trunc(params.inputTokens))) }
                    : { nullValue: null },
                outputTokens:
                  params.outputTokens !== null
                    ? { integerValue: String(Math.max(0, Math.trunc(params.outputTokens))) }
                    : { nullValue: null },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
          },
          {
            update: {
              name: `${this.docPrefix}/tenants/${params.tenantId}/conversations/${params.conversationId}`,
              fields: convFields,
            },
            updateMask: { fieldPaths: Object.keys(convFields) },
            currentDocument: { exists: true },
            updateTransforms: [
              { fieldPath: 'lastMessageAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return message;
  }

  async listConversationMessages(
    tenantId: string,
    conversationId: string,
    limit: number,
    token?: string,
  ): Promise<ConversationMessageRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, ConversationMessageRecord>();
    for (const m of this.runtimeMessages.values()) {
      if (m.tenantId === tenantId && m.conversationId === conversationId) {
        merged.set(m.id, m);
      }
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/conversation_messages`, authToken);
      for (const d of docs) {
        const mapped = this.mapConversationMessage(d);
        if (mapped.conversationId === conversationId) {
          merged.set(mapped.id, mapped);
          this.runtimeMessages.set(mapped.id, mapped);
        }
      }
    }

    return Array.from(merged.values())
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(-Math.max(1, limit));
  }

  async upsertContactFromWebhook(
    params: {
      tenantId: string;
      phoneNumber: string;
      waId?: string | null;
      profileName?: string | null;
      lastSeenAt: string;
    },
    token?: string,
  ): Promise<ContactRecord> {
    const contactId = this.deterministicDocId('cnt', params.tenantId, params.phoneNumber);
    const nowIso = new Date().toISOString();
    const authToken = await this.resolveAuthToken(token);

    let existing = this.runtimeContacts.get(contactId) ?? null;
    if (!existing && authToken) {
      const doc = await this.getDoc(`tenants/${params.tenantId}/contacts/${contactId}`, authToken);
      if (doc) {
        existing = this.mapContact(doc);
      }
    }

    const cleanProfileName = params.profileName?.trim() || null;
    const cleanWaId = params.waId?.trim() || null;

    if (existing) {
      const updated: ContactRecord = {
        ...existing,
        waId: cleanWaId || existing.waId,
        profileName: cleanProfileName || existing.profileName,
        displayName: existing.displayName || cleanProfileName || existing.phoneNumber,
        lastSeenAt: params.lastSeenAt,
        updatedAt: nowIso,
      };
      this.runtimeContacts.set(contactId, updated);

      if (authToken) {
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${params.tenantId}/contacts/${contactId}`,
                fields: {
                  waId: toOptionalFirestoreString(updated.waId),
                  profileName: toOptionalFirestoreString(updated.profileName),
                  displayName: toOptionalFirestoreString(updated.displayName),
                  lastSeenAt: this.toOptionalFirestoreTimestamp(updated.lastSeenAt),
                },
              },
              updateMask: { fieldPaths: ['waId', 'profileName', 'displayName', 'lastSeenAt'] },
              currentDocument: { exists: true },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
          authToken,
        ).catch(() => {});
      }
      return updated;
    }

    const created: ContactRecord = {
      id: contactId,
      tenantId: params.tenantId,
      phoneNumber: params.phoneNumber.slice(0, 64),
      waId: cleanWaId,
      displayName: cleanProfileName || params.phoneNumber.slice(0, 64),
      profileName: cleanProfileName,
      email: null,
      companyName: null,
      source: 'whatsapp',
      location: null,
      leadStatus: 'NEW',
      assignedAgentId: null,
      assignedAgentName: null,
      optInStatus: 'opted_in',
      tags: [],
      customFields: {},
      lastSeenAt: params.lastSeenAt,
      blockedAt: null,
      archivedAt: null,
      notes: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.runtimeContacts.set(contactId, created);

    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${params.tenantId}/contacts/${contactId}`,
              fields: {
                id: { stringValue: created.id },
                tenantId: { stringValue: created.tenantId },
                phoneNumber: { stringValue: created.phoneNumber },
                waId: toOptionalFirestoreString(created.waId),
                displayName: toOptionalFirestoreString(created.displayName),
                profileName: toOptionalFirestoreString(created.profileName),
                email: { nullValue: null },
                companyName: { nullValue: null },
                source: { stringValue: 'whatsapp' },
                location: { nullValue: null },
                leadStatus: { stringValue: 'NEW' },
                assignedAgentId: { nullValue: null },
                assignedAgentName: { nullValue: null },
                optInStatus: { stringValue: created.optInStatus },
                tags: toFirestoreStringArray(created.tags, 20),
                customFieldsJson: { stringValue: '{}' },
                lastSeenAt: this.toOptionalFirestoreTimestamp(created.lastSeenAt),
                blockedAt: { nullValue: null },
                archivedAt: { nullValue: null },
                notes: { nullValue: null },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return created;
  }

  private async loadAllTenantContacts(tenantId: string, token?: string): Promise<ContactRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, ContactRecord>();
    for (const c of this.runtimeContacts.values()) {
      if (c.tenantId === tenantId) {
        merged.set(c.id, c);
      }
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/contacts`, authToken);
      for (const d of docs) {
        const mapped = this.mapContact(d);
        merged.set(mapped.id, mapped);
        this.runtimeContacts.set(mapped.id, mapped);
      }
    }
    return Array.from(merged.values());
  }

  async listContacts(
    tenantId: string,
    query: {
      page: number;
      limit: number;
      search?: string;
      optInStatus?: string;
      leadStatus?: string;
      source?: string;
      assignedAgentId?: string;
      tags?: string[];
      createdFrom?: string;
      createdTo?: string;
      archived?: 'exclude' | 'only' | 'all';
      sortBy?: ContactSortField;
      sortDir?: 'asc' | 'desc';
    },
    token: string,
  ): Promise<PaginatedResult<ContactRecord>> {
    const allContacts = await this.loadAllTenantContacts(tenantId, token);
    const allTags = await this.listTags(tenantId, token);
    const tagByNameOrSlug = new Map<string, TagRecord>();
    for (const t of allTags) {
      tagByNameOrSlug.set(t.name.toLowerCase(), t);
      tagByNameOrSlug.set(t.slug.toLowerCase(), t);
    }

    const searchLower = query.search?.trim().toLowerCase() ?? '';
    const filterTagsLower = (query.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean);
    const archivedMode = query.archived ?? 'exclude';

    const filtered = allContacts
      .filter((c) => {
        if (archivedMode === 'exclude' && c.archivedAt) return false;
        if (archivedMode === 'only' && !c.archivedAt) return false;
        if (query.optInStatus && query.optInStatus !== 'all' && c.optInStatus !== query.optInStatus) {
          return false;
        }
        if (query.leadStatus && query.leadStatus !== 'all' && (c.leadStatus || 'NEW') !== query.leadStatus) {
          return false;
        }
        if (query.source && query.source !== 'all' && (c.source || 'whatsapp') !== query.source) {
          return false;
        }
        if (query.assignedAgentId && query.assignedAgentId !== 'all') {
          if (query.assignedAgentId === 'unassigned') {
            if (c.assignedAgentId) return false;
          } else if (c.assignedAgentId !== query.assignedAgentId) {
            return false;
          }
        }
        if (filterTagsLower.length > 0) {
          const contactTagLower = (c.tags ?? []).map((t) => t.toLowerCase());
          const hasAny = filterTagsLower.some((t) => contactTagLower.includes(t));
          if (!hasAny) return false;
        }
        if (query.createdFrom && c.createdAt < query.createdFrom) return false;
        if (query.createdTo && c.createdAt > query.createdTo) return false;
        if (searchLower) {
          const hay = [
            c.phoneNumber,
            c.displayName ?? '',
            c.profileName ?? '',
            c.email ?? '',
            c.companyName ?? '',
            c.location ?? '',
            (c.tags ?? []).join(' '),
          ]
            .join(' ')
            .toLowerCase();
          return hay.includes(searchLower);
        }
        return true;
      })
      .map((c) => ({
        ...c,
        leadStatus: c.leadStatus || 'NEW',
        source: c.source || 'whatsapp',
        tagObjects: (c.tags ?? []).map((name) => {
          const found = tagByNameOrSlug.get(name.toLowerCase());
          return found
            ? { id: found.id, name: found.name, slug: found.slug, color: found.color }
            : {
                id: name,
                name,
                slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                color: '#475569',
              };
        }),
      }));

    const sortBy = query.sortBy ?? 'last_interaction';
    const dir = query.sortDir === 'asc' ? 1 : -1;

    filtered.sort((a, b) => {
      if (sortBy === 'name') {
        const na = (a.displayName || a.profileName || a.phoneNumber).toLowerCase();
        const nb = (b.displayName || b.profileName || b.phoneNumber).toLowerCase();
        return na.localeCompare(nb) * dir;
      }
      if (sortBy === 'newest') {
        return b.createdAt.localeCompare(a.createdAt) * (query.sortDir === 'asc' ? -1 : 1);
      }
      if (sortBy === 'oldest') {
        return a.createdAt.localeCompare(b.createdAt) * (query.sortDir === 'desc' ? -1 : 1);
      }
      if (sortBy === 'lead_status') {
        return (a.leadStatus || 'NEW').localeCompare(b.leadStatus || 'NEW') * dir;
      }
      const la = a.lastSeenAt || a.updatedAt;
      const lb = b.lastSeenAt || b.updatedAt;
      return lb.localeCompare(la) * (query.sortDir === 'asc' ? -1 : 1);
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    const offset = (query.page - 1) * query.limit;

    return {
      items: filtered.slice(offset, offset + query.limit),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
      },
    };
  }

  async getContactById(
    tenantId: string,
    contactId: string,
    token?: string,
  ): Promise<ContactRecord | null> {
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const doc = await this.getDoc(`tenants/${tenantId}/contacts/${contactId}`, authToken);
      if (doc) {
        const mapped = this.mapContact(doc);
        this.runtimeContacts.set(contactId, mapped);
        return mapped;
      }
    }
    const cached = this.runtimeContacts.get(contactId);
    return cached && cached.tenantId === tenantId ? cached : null;
  }

  async findContactByPhoneOrWaId(
    tenantId: string,
    phoneNumber: string,
    waId?: string | null,
    token?: string,
  ): Promise<ContactRecord | null> {
    const all = await this.loadAllTenantContacts(tenantId, token);
    const digitsOnly = (v: string | null | undefined) => (v ? v.replace(/\D+/g, '') : '');
    const targetDigits = digitsOnly(phoneNumber);
    const targetWaDigits = digitsOnly(waId);

    return (
      all.find((c) => {
        if (c.phoneNumber === phoneNumber) return true;
        if (targetDigits && digitsOnly(c.phoneNumber) === targetDigits) return true;
        if (targetWaDigits && c.waId && digitsOnly(c.waId) === targetWaDigits) return true;
        if (targetDigits && c.waId && digitsOnly(c.waId) === targetDigits) return true;
        return false;
      }) ?? null
    );
  }

  async createContact(input: CreateContactStoreInput, token?: string): Promise<ContactRecord> {
    const contactId = this.deterministicDocId('cnt', input.tenantId, input.phoneNumber);
    const existing = await this.findContactByPhoneOrWaId(
      input.tenantId,
      input.phoneNumber,
      input.waId,
      token,
    );
    if (existing) {
      throw new ConflictError('A contact with this phone number already exists in your workspace.', 'DUPLICATE_CONTACT_PHONE');
    }

    const nowIso = new Date().toISOString();
    const cleanTags = Array.from(new Set((input.tags ?? []).map((t) => t.trim()).filter(Boolean))).slice(0, 20);
    const customFields = input.customFields ?? {};
    const record: ContactRecord = {
      id: contactId,
      tenantId: input.tenantId,
      phoneNumber: input.phoneNumber.slice(0, 64),
      waId: input.waId ?? input.phoneNumber.replace(/\D+/g, ''),
      displayName: input.displayName?.trim() || input.phoneNumber.slice(0, 64),
      profileName: input.profileName?.trim() || null,
      email: input.email ?? null,
      companyName: input.companyName ?? null,
      source: input.source ?? 'manual',
      location: input.location ?? null,
      leadStatus: input.leadStatus || 'NEW',
      assignedAgentId: input.assignedAgentId ?? null,
      assignedAgentName: input.assignedAgentName ?? null,
      optInStatus: input.optInStatus ?? 'unknown',
      tags: cleanTags,
      customFields,
      lastSeenAt: null,
      blockedAt: null,
      archivedAt: null,
      notes: input.notes ?? null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.runtimeContacts.set(contactId, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${input.tenantId}/contacts/${contactId}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: record.tenantId },
                phoneNumber: { stringValue: record.phoneNumber },
                waId: toOptionalFirestoreString(record.waId),
                displayName: toOptionalFirestoreString(record.displayName),
                profileName: toOptionalFirestoreString(record.profileName),
                email: toOptionalFirestoreString(record.email),
                companyName: toOptionalFirestoreString(record.companyName),
                source: { stringValue: record.source ?? 'manual' },
                location: toOptionalFirestoreString(record.location),
                leadStatus: { stringValue: record.leadStatus ?? 'NEW' },
                assignedAgentId: toOptionalFirestoreString(record.assignedAgentId),
                assignedAgentName: toOptionalFirestoreString(record.assignedAgentName),
                optInStatus: { stringValue: record.optInStatus },
                tags: toFirestoreStringArray(record.tags, 20),
                customFieldsJson: { stringValue: JSON.stringify(customFields).slice(0, 20000) },
                lastSeenAt: { nullValue: null },
                blockedAt: { nullValue: null },
                archivedAt: { nullValue: null },
                notes: toOptionalFirestoreString(record.notes),
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return record;
  }

  async updateContact(
    tenantId: string,
    contactId: string,
    input: UpdateContactStoreInput,
    token?: string,
  ): Promise<ContactRecord> {
    const existing = await this.getContactById(tenantId, contactId, token);
    if (!existing) {
      throw new NotFoundError('Contact not found in this workspace');
    }

    const nowIso = new Date().toISOString();
    const mergedCustomFields =
      input.customFields !== undefined
        ? { ...(existing.customFields ?? {}), ...input.customFields }
        : existing.customFields ?? {};

    const updated: ContactRecord = {
      ...existing,
      waId: input.waId !== undefined ? input.waId : existing.waId,
      displayName: input.displayName !== undefined ? input.displayName : existing.displayName,
      profileName: input.profileName !== undefined ? input.profileName : existing.profileName,
      email: input.email !== undefined ? input.email : existing.email ?? null,
      companyName:
        input.companyName !== undefined ? input.companyName : existing.companyName ?? null,
      source: input.source !== undefined ? input.source : existing.source ?? 'whatsapp',
      location: input.location !== undefined ? input.location : existing.location ?? null,
      leadStatus: input.leadStatus !== undefined ? input.leadStatus : existing.leadStatus ?? 'NEW',
      assignedAgentId:
        input.assignedAgentId !== undefined
          ? input.assignedAgentId
          : existing.assignedAgentId ?? null,
      assignedAgentName:
        input.assignedAgentName !== undefined
          ? input.assignedAgentName
          : existing.assignedAgentName ?? null,
      optInStatus: input.optInStatus !== undefined ? input.optInStatus : existing.optInStatus,
      tags:
        input.tags !== undefined
          ? Array.from(new Set(input.tags.map((t) => t.trim()).filter(Boolean))).slice(0, 20)
          : existing.tags ?? [],
      customFields: mergedCustomFields,
      blockedAt:
        input.blocked !== undefined ? (input.blocked ? nowIso : null) : existing.blockedAt,
      archivedAt:
        input.archivedAt !== undefined ? input.archivedAt : existing.archivedAt ?? null,
      notes: input.notes !== undefined ? input.notes : existing.notes,
      updatedAt: nowIso,
    };
    this.runtimeContacts.set(contactId, updated);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const fields: Record<string, FirestoreValue> = {
        waId: toOptionalFirestoreString(updated.waId),
        displayName: toOptionalFirestoreString(updated.displayName),
        profileName: toOptionalFirestoreString(updated.profileName),
        email: toOptionalFirestoreString(updated.email),
        companyName: toOptionalFirestoreString(updated.companyName),
        source: { stringValue: updated.source || 'whatsapp' },
        location: toOptionalFirestoreString(updated.location),
        leadStatus: { stringValue: updated.leadStatus || 'NEW' },
        assignedAgentId: toOptionalFirestoreString(updated.assignedAgentId),
        assignedAgentName: toOptionalFirestoreString(updated.assignedAgentName),
        optInStatus: { stringValue: updated.optInStatus },
        tags: toFirestoreStringArray(updated.tags, 20),
        customFieldsJson: {
          stringValue: JSON.stringify(mergedCustomFields).slice(0, 20000),
        },
        blockedAt: this.toOptionalFirestoreTimestamp(updated.blockedAt),
        archivedAt: this.toOptionalFirestoreTimestamp(updated.archivedAt),
        notes: toOptionalFirestoreString(updated.notes),
      };
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/contacts/${contactId}`,
              fields,
            },
            updateMask: { fieldPaths: Object.keys(fields) },
            currentDocument: { exists: true },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return updated;
  }

  async archiveContact(tenantId: string, contactId: string, token?: string): Promise<ContactRecord> {
    return this.updateContact(
      tenantId,
      contactId,
      { archivedAt: new Date().toISOString() },
      token,
    );
  }

  async restoreContact(tenantId: string, contactId: string, token?: string): Promise<ContactRecord> {
    return this.updateContact(tenantId, contactId, { archivedAt: null }, token);
  }

  async deleteContact(tenantId: string, contactId: string, token?: string): Promise<void> {
    const existing = await this.getContactById(tenantId, contactId, token);
    if (!existing) {
      throw new NotFoundError('Contact not found in this workspace');
    }

    this.runtimeContacts.delete(contactId);
    for (const [k, link] of this.runtimeContactTags.entries()) {
      if (link.tenantId === tenantId && link.contactId === contactId) {
        this.runtimeContactTags.delete(k);
      }
    }
    for (const [k, val] of this.runtimeCustomFieldValues.entries()) {
      if (val.tenantId === tenantId && val.contactId === contactId) {
        this.runtimeCustomFieldValues.delete(k);
      }
    }
    for (const [k, note] of this.runtimeNotes.entries()) {
      if (note.tenantId === tenantId && note.contactId === contactId) {
        this.runtimeNotes.delete(k);
      }
    }
    for (const [k, act] of this.runtimeActivities.entries()) {
      if (act.tenantId === tenantId && act.contactId === contactId) {
        this.runtimeActivities.delete(k);
      }
    }
    this.runtimeConsents.delete(contactId);

    for (const [convId, conv] of this.runtimeConversations.entries()) {
      if (conv.tenantId === tenantId && conv.contactId === contactId) {
        this.runtimeConversations.set(convId, { ...conv, contactId: null });
      }
    }

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.deleteDoc(`tenants/${tenantId}/contacts/${contactId}`, authToken).catch(() => {});
      await this.deleteDoc(`tenants/${tenantId}/contact_consents/${contactId}`, authToken).catch(() => {});
    }
  }

  async getContactStats(tenantId: string, token?: string): Promise<ContactStatsSummary> {
    const all = await this.loadAllTenantContacts(tenantId, token);
    const active = all.filter((c) => !c.archivedAt);
    const byLeadStatus: Record<string, number> = {};
    for (const c of active) {
      const status = c.leadStatus || 'NEW';
      byLeadStatus[status] = (byLeadStatus[status] ?? 0) + 1;
    }
    return {
      total: active.length,
      optedIn: active.filter((c) => c.optInStatus === 'opted_in').length,
      optedOut: active.filter((c) => c.optInStatus === 'opted_out').length,
      blocked: active.filter((c) => Boolean(c.blockedAt)).length,
      archived: all.filter((c) => Boolean(c.archivedAt)).length,
      byLeadStatus,
    };
  }

  async listConversations(
    tenantId: string,
    query: {
      page: number;
      limit: number;
      status?: string;
      handlingMode?: string;
      assignedAgentId?: string;
      unassignedOnly?: boolean;
      unreadOnly?: boolean;
      search?: string;
    },
    token: string,
  ): Promise<PaginatedResult<ConversationRecord>> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, ConversationRecord>();
    for (const c of this.runtimeConversations.values()) {
      if (c.tenantId === tenantId) {
        merged.set(c.id, c);
      }
    }

    let bots: AIBotSummary[] = this.runtimeBots.get(tenantId) ?? [];
    let phones: WhatsAppPhoneNumberSummary[] = this.runtimePhones.get(tenantId) ?? [];
    const contactsById = new Map<string, ContactRecord>();
    for (const c of this.runtimeContacts.values()) {
      if (c.tenantId === tenantId) contactsById.set(c.id, c);
    }

    if (authToken) {
      const [convDocs, loadedBots, loadedPhones, contactDocs] = await Promise.all([
        this.listDocs(`tenants/${tenantId}/conversations`, authToken),
        this.listAIBots(tenantId, authToken),
        this.listTenantWhatsAppPhoneNumbers(tenantId, authToken),
        this.listDocs(`tenants/${tenantId}/contacts`, authToken),
      ]);
      bots = loadedBots;
      phones = loadedPhones;
      for (const cd of contactDocs) {
        const contact = this.mapContact(cd);
        contactsById.set(contact.id, contact);
        this.runtimeContacts.set(contact.id, contact);
      }
      for (const d of convDocs) {
        const mapped = this.mapConversation(d);
        merged.set(mapped.id, mapped);
        this.runtimeConversations.set(mapped.id, mapped);
      }
    }

    const botNameById = new Map(bots.map((b) => [b.id, b.name]));
    const phoneDisplayById = new Map(phones.map((p) => [p.id, p.displayPhoneNumber]));

    const searchLower = query.search?.trim().toLowerCase() ?? '';
    const enriched = Array.from(merged.values()).map((c) => {
      const contact = c.contactId ? contactsById.get(c.contactId) : undefined;
      return {
        ...c,
        botName: c.botId ? botNameById.get(c.botId) ?? c.botName ?? null : null,
        displayPhoneNumber:
          phoneDisplayById.get(c.whatsappPhoneNumberId) ?? c.displayPhoneNumber ?? null,
        contactName: contact?.displayName || contact?.profileName || c.contactName || null,
        assignedAgentId: c.assignedAgentId ?? null,
        assignedAgentName: c.assignedAgentName ?? null,
      };
    });

    const filtered = enriched
      .filter((c) => {
        if (query.status && query.status !== 'all' && c.status !== query.status) return false;
        if (query.handlingMode && query.handlingMode !== 'all' && c.handlingMode !== query.handlingMode)
          return false;
        if (query.assignedAgentId && c.assignedAgentId !== query.assignedAgentId) return false;
        if (query.unassignedOnly && c.assignedAgentId) return false;
        if (query.unreadOnly && c.unreadCount <= 0) return false;
        if (searchLower) {
          const hay = `${c.contactPhoneNumber} ${c.contactName ?? ''} ${c.lastMessagePreview ?? ''}`.toLowerCase();
          return hay.includes(searchLower);
        }
        return true;
      })
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    const offset = (query.page - 1) * query.limit;

    return {
      items: filtered.slice(offset, offset + query.limit),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
      },
    };
  }

  async getConversationById(
    tenantId: string,
    conversationId: string,
    token?: string,
  ): Promise<ConversationRecord | null> {
    const authToken = await this.resolveAuthToken(token);
    let conv: ConversationRecord | null = null;
    if (authToken) {
      const doc = await this.getDoc(
        `tenants/${tenantId}/conversations/${conversationId}`,
        authToken,
      );
      if (doc) {
        conv = this.mapConversation(doc);
        this.runtimeConversations.set(conversationId, conv);
      }
    }
    if (!conv) {
      const cached = this.runtimeConversations.get(conversationId);
      conv = cached && cached.tenantId === tenantId ? cached : null;
    }
    if (!conv || conv.tenantId !== tenantId) return null;

    const [contact, bot, phones] = await Promise.all([
      conv.contactId ? this.getContactById(tenantId, conv.contactId, authToken ?? undefined) : null,
      conv.botId ? this.getAIBotById(tenantId, conv.botId, authToken ?? undefined) : null,
      this.listTenantWhatsAppPhoneNumbers(tenantId, authToken ?? undefined),
    ]);
    const phone = phones.find((p) => p.id === conv!.whatsappPhoneNumberId || p.phoneNumberId === conv!.whatsappPhoneNumberId);

    return {
      ...conv,
      botName: bot?.name ?? conv.botName ?? null,
      displayPhoneNumber: phone?.displayPhoneNumber ?? conv.displayPhoneNumber ?? null,
      contactName: contact?.displayName || contact?.profileName || conv.contactName || null,
    };
  }

  async updateConversation(
    tenantId: string,
    conversationId: string,
    input: {
      status?: ConversationStatus;
      handlingMode?: ConversationHandlingMode;
      unreadCount?: number;
      botId?: string | null;
      assignedAgentId?: string | null;
      assignedAgentName?: string | null;
    },
    token?: string,
  ): Promise<ConversationRecord> {
    const existing = await this.getConversationById(tenantId, conversationId, token);
    if (!existing) {
      throw new NotFoundError('Conversation not found in this workspace');
    }

    const nowIso = new Date().toISOString();
    const updated: ConversationRecord = {
      ...existing,
      status: input.status !== undefined ? input.status : existing.status,
      handlingMode: input.handlingMode !== undefined ? input.handlingMode : existing.handlingMode,
      unreadCount:
        input.unreadCount !== undefined
          ? Math.max(0, Math.trunc(input.unreadCount))
          : existing.unreadCount,
      botId: input.botId !== undefined ? input.botId : existing.botId,
      assignedAgentId:
        input.assignedAgentId !== undefined ? input.assignedAgentId : existing.assignedAgentId ?? null,
      assignedAgentName:
        input.assignedAgentName !== undefined
          ? input.assignedAgentName
          : existing.assignedAgentName ?? null,
      updatedAt: nowIso,
    };
    this.runtimeConversations.set(conversationId, updated);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const fields: Record<string, FirestoreValue> = {};
      if (input.status !== undefined) fields.status = { stringValue: updated.status };
      if (input.handlingMode !== undefined)
        fields.handlingMode = { stringValue: updated.handlingMode };
      if (input.unreadCount !== undefined)
        fields.unreadCount = { integerValue: String(updated.unreadCount) };
      if (input.botId !== undefined) fields.botId = toOptionalFirestoreString(updated.botId);
      if (input.assignedAgentId !== undefined)
        fields.assignedAgentId = toOptionalFirestoreString(updated.assignedAgentId);
      if (input.assignedAgentName !== undefined)
        fields.assignedAgentName = toOptionalFirestoreString(updated.assignedAgentName);

      if (Object.keys(fields).length > 0) {
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${tenantId}/conversations/${conversationId}`,
                fields,
              },
              updateMask: { fieldPaths: Object.keys(fields) },
              currentDocument: { exists: true },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
          authToken,
        ).catch(() => {});
      }
    }

    return updated;
  }

  async findConversationMessageByMetaId(
    tenantId: string,
    metaMessageId: string,
    token?: string,
  ): Promise<ConversationMessageRecord | null> {
    for (const msg of this.runtimeMessages.values()) {
      if (msg.tenantId === tenantId && msg.metaMessageId === metaMessageId) {
        return msg;
      }
    }

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/conversation_messages`, authToken);
      for (const d of docs) {
        const mapped = this.mapConversationMessage(d);
        this.runtimeMessages.set(mapped.id, mapped);
        if (mapped.metaMessageId === metaMessageId) {
          return mapped;
        }
      }
    }

    return null;
  }

  async updateMessageDeliveryStatus(
    params: {
      tenantId: string;
      metaMessageId: string;
      status: DeliveryStatus;
      timestampIso: string;
      failureCode?: string | null;
      errorMessage?: string | null;
    },
    token?: string,
  ): Promise<ConversationMessageRecord | null> {
    const existing = await this.findConversationMessageByMetaId(
      params.tenantId,
      params.metaMessageId,
      token,
    );
    if (!existing) return null;

    const RANK: Record<DeliveryStatus, number> = {
      PENDING: 1,
      SENT: 2,
      DELIVERED: 3,
      READ: 4,
      FAILED: 0,
    };

    const currentStatus = existing.deliveryStatus ?? 'PENDING';
    let nextStatus: DeliveryStatus = currentStatus;

    if (params.status === 'FAILED') {
      // Never regress a message that is already DELIVERED or READ
      if (currentStatus === 'DELIVERED' || currentStatus === 'READ') {
        return existing;
      }
      nextStatus = 'FAILED';
    } else if (RANK[params.status] > RANK[currentStatus]) {
      nextStatus = params.status;
    }

    const updated: ConversationMessageRecord = {
      ...existing,
      deliveryStatus: nextStatus,
      sentAt:
        params.status === 'SENT' ? existing.sentAt || params.timestampIso : existing.sentAt,
      deliveredAt:
        params.status === 'DELIVERED'
          ? existing.deliveredAt || params.timestampIso
          : existing.deliveredAt,
      readAt:
        params.status === 'READ' ? existing.readAt || params.timestampIso : existing.readAt,
      failedAt:
        params.status === 'FAILED' ? existing.failedAt || params.timestampIso : existing.failedAt,
      failureCode:
        params.status === 'FAILED'
          ? params.failureCode || existing.failureCode
          : existing.failureCode,
    };

    this.runtimeMessages.set(existing.id, updated);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const fields: Record<string, FirestoreValue> = {
        deliveryStatus: { stringValue: nextStatus },
        sentAt: this.toOptionalFirestoreTimestamp(updated.sentAt),
        deliveredAt: this.toOptionalFirestoreTimestamp(updated.deliveredAt),
        readAt: this.toOptionalFirestoreTimestamp(updated.readAt),
        failedAt: this.toOptionalFirestoreTimestamp(updated.failedAt),
        failureCode: toOptionalFirestoreString(updated.failureCode),
      };
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${params.tenantId}/conversation_messages/${existing.id}`,
              fields,
            },
            updateMask: { fieldPaths: Object.keys(fields) },
            currentDocument: { exists: true },
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return updated;
  }

  async finalizeOutboundMessageDispatch(
    params: {
      tenantId: string;
      messageId: string;
      status: 'SENT' | 'FAILED';
      metaMessageId?: string | null;
      timestampIso: string;
      failureCode?: string | null;
    },
    token?: string,
  ): Promise<ConversationMessageRecord | null> {
    const authToken = await this.resolveAuthToken(token);
    let existing = this.runtimeMessages.get(params.messageId) ?? null;
    if (!existing && authToken) {
      const doc = await this.getDoc(
        `tenants/${params.tenantId}/conversation_messages/${params.messageId}`,
        authToken,
      );
      if (doc) existing = this.mapConversationMessage(doc);
    }
    if (!existing || existing.tenantId !== params.tenantId) {
      return null;
    }

    const updated: ConversationMessageRecord = {
      ...existing,
      metaMessageId: params.metaMessageId ?? existing.metaMessageId,
      deliveryStatus: params.status,
      sentAt: params.status === 'SENT' ? (existing.sentAt ?? params.timestampIso) : existing.sentAt,
      failedAt: params.status === 'FAILED' ? params.timestampIso : existing.failedAt,
      failureCode: params.status === 'FAILED' ? (params.failureCode ?? null) : existing.failureCode,
    };

    this.runtimeMessages.set(existing.id, updated);

    if (authToken) {
      const fields: Record<string, FirestoreValue> = {
        metaMessageId: toOptionalFirestoreString(updated.metaMessageId),
        deliveryStatus: toOptionalFirestoreString(updated.deliveryStatus),
        sentAt: this.toOptionalFirestoreTimestamp(updated.sentAt),
        failedAt: this.toOptionalFirestoreTimestamp(updated.failedAt),
        failureCode: toOptionalFirestoreString(updated.failureCode),
      };
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${params.tenantId}/conversation_messages/${existing.id}`,
              fields,
            },
            updateMask: { fieldPaths: Object.keys(fields) },
            currentDocument: { exists: true },
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return updated;
  }

  async createOrGetMessageProcessingJob(
    input: {
      tenantId: string;
      whatsappAccountId: string;
      whatsappPhoneNumberId: string;
      webhookEventId: string;
      metaMessageId: string;
    },
    token?: string,
  ): Promise<{ job: MessageProcessingJobRecord; duplicate: boolean }> {
    const jobId = this.deterministicDocId('job', input.tenantId, input.metaMessageId);
    const cached = this.runtimeJobs.get(jobId);
    if (cached && cached.tenantId === input.tenantId) {
      return { job: cached, duplicate: true };
    }

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const doc = await this.getDoc(
        `tenants/${input.tenantId}/message_processing_jobs/${jobId}`,
        authToken,
      );
      if (doc) {
        const mapped = this.mapMessageProcessingJob(doc);
        this.runtimeJobs.set(jobId, mapped);
        return { job: mapped, duplicate: true };
      }
    }

    const nowIso = new Date().toISOString();
    const record: MessageProcessingJobRecord = {
      id: jobId,
      tenantId: input.tenantId,
      whatsappAccountId: input.whatsappAccountId,
      whatsappPhoneNumberId: input.whatsappPhoneNumberId,
      webhookEventId: input.webhookEventId.slice(0, 200),
      metaMessageId: input.metaMessageId.slice(0, 200),
      conversationId: null,
      contactId: null,
      status: 'RECEIVED',
      attempts: 0,
      errorCode: null,
      errorMessage: null,
      startedAt: null,
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (authToken) {
      try {
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${input.tenantId}/message_processing_jobs/${jobId}`,
                fields: {
                  id: { stringValue: record.id },
                  tenantId: { stringValue: record.tenantId },
                  whatsappAccountId: { stringValue: record.whatsappAccountId },
                  whatsappPhoneNumberId: { stringValue: record.whatsappPhoneNumberId },
                  webhookEventId: { stringValue: record.webhookEventId },
                  metaMessageId: { stringValue: record.metaMessageId },
                  conversationId: { nullValue: null },
                  contactId: { nullValue: null },
                  status: { stringValue: 'RECEIVED' },
                  attempts: { integerValue: '0' },
                  errorCode: { nullValue: null },
                  errorMessage: { nullValue: null },
                  startedAt: { nullValue: null },
                  completedAt: { nullValue: null },
                },
              },
              currentDocument: { exists: false },
              updateTransforms: [
                { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
              ],
            },
          ],
          authToken,
        );
      } catch (err) {
        if (err instanceof ConflictError) {
          const raced = await this.getDoc(
            `tenants/${input.tenantId}/message_processing_jobs/${jobId}`,
            authToken,
          );
          if (raced) {
            const mapped = this.mapMessageProcessingJob(raced);
            this.runtimeJobs.set(jobId, mapped);
            return { job: mapped, duplicate: true };
          }
        }
      }
    }

    this.runtimeJobs.set(jobId, record);
    return { job: record, duplicate: false };
  }

  async updateMessageProcessingJob(
    tenantId: string,
    jobId: string,
    patch: {
      status?: MessageProcessingJobStatus;
      conversationId?: string | null;
      contactId?: string | null;
      attempts?: number;
      errorCode?: string | null;
      errorMessage?: string | null;
      startedAt?: string | null;
      completedAt?: string | null;
    },
    token?: string,
  ): Promise<MessageProcessingJobRecord> {
    const authToken = await this.resolveAuthToken(token);
    let existing = this.runtimeJobs.get(jobId) ?? null;
    if (!existing && authToken) {
      const doc = await this.getDoc(
        `tenants/${tenantId}/message_processing_jobs/${jobId}`,
        authToken,
      );
      if (doc) existing = this.mapMessageProcessingJob(doc);
    }
    if (!existing || existing.tenantId !== tenantId) {
      throw new NotFoundError('Message processing job not found');
    }

    const nowIso = new Date().toISOString();
    const updated: MessageProcessingJobRecord = {
      ...existing,
      status: patch.status !== undefined ? patch.status : existing.status,
      conversationId:
        patch.conversationId !== undefined ? patch.conversationId : existing.conversationId,
      contactId: patch.contactId !== undefined ? patch.contactId : existing.contactId,
      attempts: patch.attempts !== undefined ? patch.attempts : existing.attempts,
      errorCode: patch.errorCode !== undefined ? patch.errorCode : existing.errorCode,
      errorMessage: patch.errorMessage !== undefined ? patch.errorMessage : existing.errorMessage,
      startedAt: patch.startedAt !== undefined ? patch.startedAt : existing.startedAt,
      completedAt: patch.completedAt !== undefined ? patch.completedAt : existing.completedAt,
      updatedAt: nowIso,
    };
    this.runtimeJobs.set(jobId, updated);

    if (authToken) {
      const fields: Record<string, FirestoreValue> = {
        status: { stringValue: updated.status },
        conversationId: toOptionalFirestoreString(updated.conversationId),
        contactId: toOptionalFirestoreString(updated.contactId),
        attempts: { integerValue: String(updated.attempts) },
        errorCode: toOptionalFirestoreString(updated.errorCode),
        errorMessage: toOptionalFirestoreString(updated.errorMessage?.slice(0, 400)),
        startedAt: this.toOptionalFirestoreTimestamp(updated.startedAt),
        completedAt: this.toOptionalFirestoreTimestamp(updated.completedAt),
      };
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/message_processing_jobs/${jobId}`,
              fields,
            },
            updateMask: { fieldPaths: Object.keys(fields) },
            currentDocument: { exists: true },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return updated;
  }

  async listMessageProcessingJobs(
    tenantId: string,
    limit: number,
    token?: string,
  ): Promise<MessageProcessingJobRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, MessageProcessingJobRecord>();
    for (const j of this.runtimeJobs.values()) {
      if (j.tenantId === tenantId) merged.set(j.id, j);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/message_processing_jobs`, authToken);
      for (const d of docs) {
        const mapped = this.mapMessageProcessingJob(d);
        merged.set(mapped.id, mapped);
        this.runtimeJobs.set(mapped.id, mapped);
      }
    }
    return Array.from(merged.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, Math.max(1, limit));
  }

  async recordOutboundMessageAttempt(
    input: {
      tenantId: string;
      conversationId: string;
      messageId: string;
      attemptNumber: number;
      status: 'PENDING' | 'SENT' | 'FAILED';
      metaMessageId?: string | null;
      errorCode?: string | null;
      errorMessage?: string | null;
    },
    token?: string,
  ): Promise<OutboundMessageAttemptRecord> {
    const attemptId = `att_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const nowIso = new Date().toISOString();
    const record: OutboundMessageAttemptRecord = {
      id: attemptId,
      tenantId: input.tenantId,
      conversationId: input.conversationId,
      messageId: input.messageId,
      attemptNumber: Math.max(1, Math.trunc(input.attemptNumber)),
      status: input.status,
      metaMessageId: input.metaMessageId ?? null,
      errorCode: input.errorCode ?? null,
      errorMessage: input.errorMessage?.slice(0, 400) ?? null,
      createdAt: nowIso,
    };
    this.runtimeAttempts.set(attemptId, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${input.tenantId}/outbound_message_attempts/${attemptId}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: record.tenantId },
                conversationId: { stringValue: record.conversationId },
                messageId: { stringValue: record.messageId },
                attemptNumber: { integerValue: String(record.attemptNumber) },
                status: { stringValue: record.status },
                metaMessageId: toOptionalFirestoreString(record.metaMessageId),
                errorCode: toOptionalFirestoreString(record.errorCode),
                errorMessage: toOptionalFirestoreString(record.errorMessage),
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return record;
  }

  async listOutboundMessageAttempts(
    tenantId: string,
    messageId: string,
    token?: string,
  ): Promise<OutboundMessageAttemptRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, OutboundMessageAttemptRecord>();
    for (const a of this.runtimeAttempts.values()) {
      if (a.tenantId === tenantId && a.messageId === messageId) merged.set(a.id, a);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/outbound_message_attempts`, authToken);
      for (const d of docs) {
        const mapped = this.mapOutboundMessageAttempt(d);
        if (mapped.messageId === messageId) {
          merged.set(mapped.id, mapped);
          this.runtimeAttempts.set(mapped.id, mapped);
        }
      }
    }
    return Array.from(merged.values()).sort((a, b) => a.attemptNumber - b.attemptNumber);
  }

  async getMessagingUsageSummary(tenantId: string, token: string): Promise<MessagingUsageSummary> {
    const authToken = await this.resolveAuthToken(token);
    const messages = new Map<string, ConversationMessageRecord>();
    for (const m of this.runtimeMessages.values()) {
      if (m.tenantId === tenantId) messages.set(m.id, m);
    }
    const conversations = new Map<string, ConversationRecord>();
    for (const c of this.runtimeConversations.values()) {
      if (c.tenantId === tenantId) conversations.set(c.id, c);
    }

    if (authToken) {
      const [msgDocs, convDocs] = await Promise.all([
        this.listDocs(`tenants/${tenantId}/conversation_messages`, authToken),
        this.listDocs(`tenants/${tenantId}/conversations`, authToken),
      ]);
      for (const d of msgDocs) {
        const mapped = this.mapConversationMessage(d);
        messages.set(mapped.id, mapped);
      }
      for (const d of convDocs) {
        const mapped = this.mapConversation(d);
        conversations.set(mapped.id, mapped);
      }
    }

    const msgList = Array.from(messages.values());
    const convList = Array.from(conversations.values());
    const nowMs = Date.now();

    const outbound = msgList.filter((m) => m.direction === 'outbound');
    const inbound = msgList.filter((m) => m.direction === 'inbound');

    return {
      tenantId,
      messagesSent: outbound.filter((m) => m.deliveryStatus !== 'FAILED').length,
      messagesReceived: inbound.length,
      aiRepliesSent: outbound.filter((m) => m.provider !== null).length,
      manualRepliesSent: outbound.filter((m) => m.provider === null).length,
      deliveredCount: outbound.filter(
        (m) => m.deliveryStatus === 'DELIVERED' || m.deliveryStatus === 'READ',
      ).length,
      readCount: outbound.filter((m) => m.deliveryStatus === 'READ').length,
      failedCount: outbound.filter((m) => m.deliveryStatus === 'FAILED').length,
      openConversations: convList.filter((c) => c.status === 'open').length,
      activeWindowConversations: convList.filter(
        (c) => c.serviceWindowExpiresAt && new Date(c.serviceWindowExpiresAt).getTime() > nowMs,
      ).length,
    };
  }

  private runtimeKbs = new Map<string, KnowledgeBaseRecord[]>();
  private runtimeSources = new Map<string, KnowledgeSourceRecord[]>();
  private runtimeChunks = new Map<
    string,
    Array<KnowledgeChunkRecord & { sourceName?: string | null; embedding?: number[] }>
  >();
  private runtimeBotKbs = new Map<string, AIBotKnowledgeBaseRecord[]>();

  private normalizeKbCategory(category?: string): KnowledgeBaseCategory {
    const raw = (category || 'custom').trim().toLowerCase();
    const mapped = raw === 'faq' ? 'faqs' : raw;
    if ((KNOWLEDGE_BASE_CATEGORIES as readonly string[]).includes(mapped)) {
      return mapped as KnowledgeBaseCategory;
    }
    return 'custom';
  }

  private normalizeKbSourceType(type?: string, sourceUrl?: string | null): KnowledgeSourceType {
    const raw = (type || (sourceUrl ? 'url' : 'txt')).trim().toLowerCase();
    const mapped = raw === 'text' ? 'txt' : raw;
    if ((KNOWLEDGE_SOURCE_TYPES as readonly string[]).includes(mapped)) {
      return mapped as KnowledgeSourceType;
    }
    return 'txt';
  }

  private buildAssignmentDocId(botId: string, knowledgeBaseId: string): string {
    return `abkb_${crypto.createHash('sha256').update(`${botId}:${knowledgeBaseId}`).digest('hex').slice(0, 20)}`;
  }

  private mapKnowledgeBase(doc: FirestoreDocument): KnowledgeBaseRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      name: toStringField(f, 'name'),
      description: toStringField(f, 'description'),
      category: this.normalizeKbCategory(toStringField(f, 'category')),
      status: toStringField(f, 'status') === 'archived' ? 'archived' : 'active',
      documentCount: Math.max(0, Math.trunc(toNumberField(f, 'documentCount', 0))),
      completedDocumentCount: Math.max(0, Math.trunc(toNumberField(f, 'completedDocumentCount', 0))),
      processingDocumentCount: Math.max(0, Math.trunc(toNumberField(f, 'processingDocumentCount', 0))),
      failedDocumentCount: Math.max(0, Math.trunc(toNumberField(f, 'failedDocumentCount', 0))),
      totalStorageBytes: Math.max(0, Math.trunc(toNumberField(f, 'totalStorageBytes', 0))),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapKnowledgeSource(doc: FirestoreDocument): KnowledgeSourceRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      knowledgeBaseId: toStringField(f, 'knowledgeBaseId'),
      sourceType: this.normalizeKbSourceType(toStringField(f, 'sourceType'), toNullableStringField(f, 'sourceUrl')),
      fileName: toNullableStringField(f, 'fileName'),
      originalFileName: toNullableStringField(f, 'originalFileName'),
      mimeType: toNullableStringField(f, 'mimeType'),
      fileSize: toNullableNumberField(f, 'fileSize'),
      storageKey: toNullableStringField(f, 'storageKey'),
      sourceUrl: toNullableStringField(f, 'sourceUrl'),
      processingStatus: (toStringField(f, 'processingStatus') || 'completed') as KnowledgeSourceRecord['processingStatus'],
      processingError: toNullableStringField(f, 'processingError'),
      extractedTextLength: Math.max(0, Math.trunc(toNumberField(f, 'extractedTextLength', 0))),
      chunkCount: Math.max(0, Math.trunc(toNumberField(f, 'chunkCount', 0))),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapKnowledgeChunk(doc: FirestoreDocument): KnowledgeChunkRecord & { sourceName: string | null } {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      knowledgeBaseId: toStringField(f, 'knowledgeBaseId'),
      sourceId: toStringField(f, 'sourceId'),
      sourceName: toNullableStringField(f, 'sourceName'),
      chunkIndex: Math.max(0, Math.trunc(toNumberField(f, 'chunkIndex', 0))),
      content: toStringField(f, 'content'),
      metadata: null,
      tokenEstimate: Math.max(1, Math.trunc(toNumberField(f, 'tokenEstimate', 1))),
      embeddingModel: toNullableStringField(f, 'embeddingModel'),
      embeddingDimensions: toNullableNumberField(f, 'embeddingDimensions'),
      createdAt: toStringField(f, 'createdAt'),
    };
  }

  private mapBotKnowledgeBase(doc: FirestoreDocument): AIBotKnowledgeBaseRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      botId: toStringField(f, 'botId'),
      knowledgeBaseId: toStringField(f, 'knowledgeBaseId'),
      knowledgeBaseName: toNullableStringField(f, 'knowledgeBaseName') ?? undefined,
      enabled: toBooleanField(f, 'enabled', true),
      similarityThreshold: Math.max(0, Math.min(1, toNumberField(f, 'similarityThreshold', 0.25))),
      topK: Math.max(1, Math.min(20, Math.trunc(toNumberField(f, 'topK', 5)))),
      maxContextChars: Math.max(200, Math.min(16000, Math.trunc(toNumberField(f, 'maxContextChars', 4000)))),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private computeKbUsageSummary(
    tenantId: string,
    knowledgeBases: KnowledgeBaseRecord[],
    sources: KnowledgeSourceRecord[],
  ): KnowledgeBaseUsageSummary {
    return {
      tenantId,
      totalKnowledgeBases: knowledgeBases.length,
      totalDocuments: sources.length,
      completedDocuments: sources.filter((s) => s.processingStatus === 'completed').length,
      processingDocuments: sources.filter((s) => s.processingStatus === 'processing').length,
      failedDocuments: sources.filter((s) => s.processingStatus === 'failed').length,
      totalStorageBytes: sources.reduce((acc, s) => acc + (s.fileSize || s.extractedTextLength || 0), 0),
    };
  }

  private async commitWritesInBatches(writes: unknown[], token?: string): Promise<void> {
    const BATCH_SIZE = 400;
    for (let i = 0; i < writes.length; i += BATCH_SIZE) {
      await this.commitWrites(writes.slice(i, i + BATCH_SIZE), token);
    }
  }

  async listKnowledgeBases(
    tenantId: string,
    token?: string,
  ): Promise<{ knowledgeBases: KnowledgeBaseRecord[]; usage: KnowledgeBaseUsageSummary }> {
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const [kbDocs, sourceDocs] = await Promise.all([
        this.listDocs(`tenants/${tenantId}/knowledge_bases`, token),
        this.listDocs(`tenants/${tenantId}/knowledge_sources`, token),
      ]);
      const knowledgeBases = kbDocs
        .map((d) => this.mapKnowledgeBase(d))
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      const sources = sourceDocs.map((d) => this.mapKnowledgeSource(d));
      return {
        knowledgeBases,
        usage: this.computeKbUsageSummary(tenantId, knowledgeBases, sources),
      };
    }

    const knowledgeBases = [...(this.runtimeKbs.get(tenantId) ?? [])];
    const sources = this.runtimeSources.get(tenantId) ?? [];
    return {
      knowledgeBases,
      usage: this.computeKbUsageSummary(tenantId, knowledgeBases, sources),
    };
  }

  async getKnowledgeBaseById(
    tenantId: string,
    kbId: string,
    token?: string,
  ): Promise<{ knowledgeBase: KnowledgeBaseRecord; sources: KnowledgeSourceRecord[] } | null> {
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const doc = await this.getDoc(`tenants/${tenantId}/knowledge_bases/${kbId}`, token);
      if (!doc) return null;
      const sourceDocs = await this.listDocs(`tenants/${tenantId}/knowledge_sources`, token);
      const sources = sourceDocs
        .map((d) => this.mapKnowledgeSource(d))
        .filter((s) => s.knowledgeBaseId === kbId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      return { knowledgeBase: this.mapKnowledgeBase(doc), sources };
    }

    const knowledgeBases = this.runtimeKbs.get(tenantId) ?? [];
    const kb = knowledgeBases.find((k) => k.id === kbId);
    if (!kb) return null;
    const sources = (this.runtimeSources.get(tenantId) ?? [])
      .filter((s) => s.knowledgeBaseId === kbId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return { knowledgeBase: kb, sources };
  }

  async createKnowledgeBase(
    tenantId: string,
    input: { name: string; description?: string; category?: string },
    token?: string,
  ): Promise<KnowledgeBaseRecord> {
    const name = input.name.trim().slice(0, 120);
    if (name.length < 2) {
      throw new ValidationError('Knowledge base name must be at least 2 characters');
    }
    const description = (input.description ?? '').trim().slice(0, 500);
    const category = this.normalizeKbCategory(input.category);
    const id = `kb_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const now = new Date().toISOString();

    const record: KnowledgeBaseRecord = {
      id,
      tenantId,
      name,
      description,
      category,
      status: 'active',
      documentCount: 0,
      completedDocumentCount: 0,
      processingDocumentCount: 0,
      failedDocumentCount: 0,
      totalStorageBytes: 0,
      createdAt: now,
      updatedAt: now,
    };

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/knowledge_bases/${id}`,
              fields: {
                id: { stringValue: id },
                tenantId: { stringValue: tenantId },
                name: { stringValue: name },
                description: { stringValue: description },
                category: { stringValue: category },
                status: { stringValue: 'active' },
                documentCount: { integerValue: '0' },
                completedDocumentCount: { integerValue: '0' },
                processingDocumentCount: { integerValue: '0' },
                failedDocumentCount: { integerValue: '0' },
                totalStorageBytes: { integerValue: '0' },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
        token,
      );
      const saved = await this.getDoc(`tenants/${tenantId}/knowledge_bases/${id}`, token);
      return saved ? this.mapKnowledgeBase(saved) : record;
    }

    const list = this.runtimeKbs.get(tenantId) ?? [];
    list.unshift(record);
    this.runtimeKbs.set(tenantId, list);
    return record;
  }

  async updateKnowledgeBase(
    tenantId: string,
    kbId: string,
    input: { name?: string; description?: string; category?: string; status?: string },
    token?: string,
  ): Promise<KnowledgeBaseRecord> {
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const existingDoc = await this.getDoc(`tenants/${tenantId}/knowledge_bases/${kbId}`, token);
      if (!existingDoc) throw new NotFoundError('Knowledge base not found');

      const fields: Record<string, FirestoreValue> = {};
      const fieldPaths: string[] = [];

      if (input.name !== undefined) {
        const trimmed = input.name.trim().slice(0, 120);
        if (trimmed.length < 2) {
          throw new ValidationError('Knowledge base name must be at least 2 characters');
        }
        fields.name = { stringValue: trimmed };
        fieldPaths.push('name');
      }
      if (input.description !== undefined) {
        fields.description = { stringValue: input.description.trim().slice(0, 500) };
        fieldPaths.push('description');
      }
      if (input.category !== undefined) {
        fields.category = { stringValue: this.normalizeKbCategory(input.category) };
        fieldPaths.push('category');
      }
      if (input.status !== undefined) {
        fields.status = { stringValue: input.status === 'archived' ? 'archived' : 'active' };
        fieldPaths.push('status');
      }

      if (fieldPaths.length > 0) {
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${tenantId}/knowledge_bases/${kbId}`,
                fields,
              },
              updateMask: { fieldPaths },
              currentDocument: { exists: true },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
          token,
        );
      }

      const updatedDoc = await this.getDoc(`tenants/${tenantId}/knowledge_bases/${kbId}`, token);
      return updatedDoc ? this.mapKnowledgeBase(updatedDoc) : this.mapKnowledgeBase(existingDoc);
    }

    const list = this.runtimeKbs.get(tenantId) ?? [];
    const kb = list.find((k) => k.id === kbId);
    if (!kb) throw new NotFoundError('Knowledge base not found');
    if (input.name !== undefined) {
      const trimmed = input.name.trim().slice(0, 120);
      if (trimmed.length < 2) {
        throw new ValidationError('Knowledge base name must be at least 2 characters');
      }
      kb.name = trimmed;
    }
    if (input.description !== undefined) kb.description = input.description.trim().slice(0, 500);
    if (input.category !== undefined) kb.category = this.normalizeKbCategory(input.category);
    if (input.status !== undefined) kb.status = input.status === 'archived' ? 'archived' : 'active';
    kb.updatedAt = new Date().toISOString();
    this.runtimeKbs.set(tenantId, list);
    return kb;
  }

  async deleteKnowledgeBase(tenantId: string, kbId: string, token?: string): Promise<void> {
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const [sourceDocs, chunkDocs, assignmentDocs] = await Promise.all([
        this.listDocs(`tenants/${tenantId}/knowledge_sources`, token),
        this.listDocs(`tenants/${tenantId}/knowledge_chunks`, token),
        this.listDocs(`tenants/${tenantId}/ai_bot_knowledge_bases`, token),
      ]);

      const deletes: unknown[] = [];
      for (const doc of chunkDocs) {
        if (toStringField(doc.fields, 'knowledgeBaseId') === kbId && doc.name) {
          deletes.push({ delete: doc.name });
        }
      }
      for (const doc of sourceDocs) {
        if (toStringField(doc.fields, 'knowledgeBaseId') === kbId && doc.name) {
          deletes.push({ delete: doc.name });
        }
      }
      for (const doc of assignmentDocs) {
        if (toStringField(doc.fields, 'knowledgeBaseId') === kbId && doc.name) {
          deletes.push({ delete: doc.name });
        }
      }
      deletes.push({ delete: `${this.docPrefix}/tenants/${tenantId}/knowledge_bases/${kbId}` });

      await this.commitWritesInBatches(deletes, token);
      return;
    }

    this.runtimeKbs.set(
      tenantId,
      (this.runtimeKbs.get(tenantId) ?? []).filter((k) => k.id !== kbId),
    );
    this.runtimeSources.set(
      tenantId,
      (this.runtimeSources.get(tenantId) ?? []).filter((s) => s.knowledgeBaseId !== kbId),
    );
    this.runtimeChunks.set(
      tenantId,
      (this.runtimeChunks.get(tenantId) ?? []).filter((c) => c.knowledgeBaseId !== kbId),
    );
    for (const [mapKey, list] of this.runtimeBotKbs.entries()) {
      if (mapKey.startsWith(`${tenantId}:`)) {
        this.runtimeBotKbs.set(
          mapKey,
          list.filter((a) => a.knowledgeBaseId !== kbId),
        );
      }
    }
  }

  async listKnowledgeSources(tenantId: string, kbId: string, token?: string): Promise<KnowledgeSourceRecord[]> {
    const res = await this.getKnowledgeBaseById(tenantId, kbId, token);
    return res?.sources ?? [];
  }

  async createKnowledgeSource(
    tenantId: string,
    kbId: string,
    input: {
      title: string;
      type?: string;
      rawContent?: string;
      sourceUrl?: string;
      fileUrl?: string;
      fileSize?: number;
      mimeType?: string;
    },
    token?: string,
  ): Promise<KnowledgeSourceRecord> {
    const res = await this.getKnowledgeBaseById(tenantId, kbId, token);
    if (!res) throw new NotFoundError('Knowledge base not found');

    const content = (input.rawContent || '').trim();
    if (!content) {
      throw new ValidationError('Source content is empty or could not be extracted');
    }

    const chunkTexts = chunkKnowledgeText(content, 600, 80)
      .map((c) => c.trim().slice(0, 1900))
      .filter(Boolean)
      .slice(0, 200);

    if (chunkTexts.length === 0) {
      throw new ValidationError('Unable to extract indexable chunks from content');
    }

    const sourceId = `src_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const now = new Date().toISOString();
    const safeTitle = input.title.trim().slice(0, 240) || 'Untitled Source';
    const sourceType = this.normalizeKbSourceType(input.type, input.sourceUrl);
    const computedFileSize =
      typeof input.fileSize === 'number' && Number.isFinite(input.fileSize) && input.fileSize >= 0
        ? Math.trunc(input.fileSize)
        : Buffer.byteLength(content, 'utf8');

    const newSource: KnowledgeSourceRecord = {
      id: sourceId,
      tenantId,
      knowledgeBaseId: kbId,
      sourceType,
      fileName: safeTitle,
      originalFileName: safeTitle,
      mimeType: (input.mimeType || (sourceType === 'url' ? 'text/html' : 'text/plain')).slice(0, 120),
      fileSize: computedFileSize,
      storageKey: input.fileUrl ? input.fileUrl.trim().slice(0, 512) : null,
      sourceUrl: input.sourceUrl ? input.sourceUrl.trim().slice(0, 1000) : null,
      processingStatus: 'completed',
      processingError: null,
      extractedTextLength: content.length,
      chunkCount: chunkTexts.length,
      createdAt: now,
      updatedAt: now,
    };

    const allSourcesForKb = [newSource, ...res.sources];
    const nextStats = {
      documentCount: allSourcesForKb.length,
      completedDocumentCount: allSourcesForKb.filter((s) => s.processingStatus === 'completed').length,
      processingDocumentCount: allSourcesForKb.filter((s) => s.processingStatus === 'processing').length,
      failedDocumentCount: allSourcesForKb.filter((s) => s.processingStatus === 'failed').length,
      totalStorageBytes: allSourcesForKb.reduce((acc, s) => acc + (s.fileSize || s.extractedTextLength || 0), 0),
    };

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const writes: unknown[] = [
        {
          update: {
            name: `${this.docPrefix}/tenants/${tenantId}/knowledge_sources/${sourceId}`,
            fields: {
              id: { stringValue: sourceId },
              tenantId: { stringValue: tenantId },
              knowledgeBaseId: { stringValue: kbId },
              sourceType: { stringValue: sourceType },
              fileName: toOptionalFirestoreString(safeTitle),
              originalFileName: toOptionalFirestoreString(safeTitle),
              mimeType: toOptionalFirestoreString(newSource.mimeType),
              fileSize: { integerValue: String(computedFileSize) },
              storageKey: toOptionalFirestoreString(newSource.storageKey),
              sourceUrl: toOptionalFirestoreString(newSource.sourceUrl),
              processingStatus: { stringValue: 'completed' },
              processingError: { nullValue: null },
              extractedTextLength: { integerValue: String(content.length) },
              chunkCount: { integerValue: String(chunkTexts.length) },
            },
          },
          currentDocument: { exists: false },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        },
        {
          update: {
            name: `${this.docPrefix}/tenants/${tenantId}/knowledge_bases/${kbId}`,
            fields: {
              documentCount: { integerValue: String(nextStats.documentCount) },
              completedDocumentCount: { integerValue: String(nextStats.completedDocumentCount) },
              processingDocumentCount: { integerValue: String(nextStats.processingDocumentCount) },
              failedDocumentCount: { integerValue: String(nextStats.failedDocumentCount) },
              totalStorageBytes: { integerValue: String(nextStats.totalStorageBytes) },
            },
          },
          updateMask: {
            fieldPaths: [
              'documentCount',
              'completedDocumentCount',
              'processingDocumentCount',
              'failedDocumentCount',
              'totalStorageBytes',
            ],
          },
          currentDocument: { exists: true },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ];

      chunkTexts.forEach((chunkContent, index) => {
        const chunkId = `chk_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
        const tokenEstimate = Math.max(1, Math.ceil(chunkContent.length / 4));
        writes.push({
          update: {
            name: `${this.docPrefix}/tenants/${tenantId}/knowledge_chunks/${chunkId}`,
            fields: {
              id: { stringValue: chunkId },
              tenantId: { stringValue: tenantId },
              knowledgeBaseId: { stringValue: kbId },
              sourceId: { stringValue: sourceId },
              sourceName: toOptionalFirestoreString(safeTitle),
              chunkIndex: { integerValue: String(index) },
              content: { stringValue: chunkContent },
              tokenEstimate: { integerValue: String(tokenEstimate) },
              embeddingModel: { stringValue: 'hash-trigram-128' },
              embeddingDimensions: { integerValue: '128' },
            },
          },
          currentDocument: { exists: false },
          updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
        });
      });

      await this.commitWritesInBatches(writes, token);
      const savedSource = await this.getDoc(`tenants/${tenantId}/knowledge_sources/${sourceId}`, token);
      return savedSource ? this.mapKnowledgeSource(savedSource) : newSource;
    }

    const sources = this.runtimeSources.get(tenantId) ?? [];
    sources.unshift(newSource);
    this.runtimeSources.set(tenantId, sources);

    const existingChunks = this.runtimeChunks.get(tenantId) ?? [];
    chunkTexts.forEach((chunkContent, index) => {
      const chunkId = `chk_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      existingChunks.push({
        id: chunkId,
        tenantId,
        knowledgeBaseId: kbId,
        sourceId,
        sourceName: safeTitle,
        chunkIndex: index,
        content: chunkContent,
        metadata: null,
        tokenEstimate: Math.max(1, Math.ceil(chunkContent.length / 4)),
        embeddingModel: 'hash-trigram-128',
        embeddingDimensions: 128,
        createdAt: now,
        embedding: computeTextEmbedding(chunkContent),
      });
    });
    this.runtimeChunks.set(tenantId, existingChunks);

    res.knowledgeBase.documentCount = nextStats.documentCount;
    res.knowledgeBase.completedDocumentCount = nextStats.completedDocumentCount;
    res.knowledgeBase.processingDocumentCount = nextStats.processingDocumentCount;
    res.knowledgeBase.failedDocumentCount = nextStats.failedDocumentCount;
    res.knowledgeBase.totalStorageBytes = nextStats.totalStorageBytes;
    res.knowledgeBase.updatedAt = now;
    return newSource;
  }

  async deleteKnowledgeSource(
    tenantId: string,
    kbId: string,
    sourceId: string,
    token?: string,
  ): Promise<void> {
    const res = await this.getKnowledgeBaseById(tenantId, kbId, token);
    if (!res) throw new NotFoundError('Knowledge base not found');

    const remainingSources = res.sources.filter((s) => s.id !== sourceId);
    const nextStats = {
      documentCount: remainingSources.length,
      completedDocumentCount: remainingSources.filter((s) => s.processingStatus === 'completed').length,
      processingDocumentCount: remainingSources.filter((s) => s.processingStatus === 'processing').length,
      failedDocumentCount: remainingSources.filter((s) => s.processingStatus === 'failed').length,
      totalStorageBytes: remainingSources.reduce(
        (acc, s) => acc + (s.fileSize || s.extractedTextLength || 0),
        0,
      ),
    };

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const chunkDocs = await this.listDocs(`tenants/${tenantId}/knowledge_chunks`, token);
      const writes: unknown[] = [];
      for (const doc of chunkDocs) {
        if (
          toStringField(doc.fields, 'knowledgeBaseId') === kbId &&
          toStringField(doc.fields, 'sourceId') === sourceId &&
          doc.name
        ) {
          writes.push({ delete: doc.name });
        }
      }
      writes.push({ delete: `${this.docPrefix}/tenants/${tenantId}/knowledge_sources/${sourceId}` });
      writes.push({
        update: {
          name: `${this.docPrefix}/tenants/${tenantId}/knowledge_bases/${kbId}`,
          fields: {
            documentCount: { integerValue: String(nextStats.documentCount) },
            completedDocumentCount: { integerValue: String(nextStats.completedDocumentCount) },
            processingDocumentCount: { integerValue: String(nextStats.processingDocumentCount) },
            failedDocumentCount: { integerValue: String(nextStats.failedDocumentCount) },
            totalStorageBytes: { integerValue: String(nextStats.totalStorageBytes) },
          },
        },
        updateMask: {
          fieldPaths: [
            'documentCount',
            'completedDocumentCount',
            'processingDocumentCount',
            'failedDocumentCount',
            'totalStorageBytes',
          ],
        },
        currentDocument: { exists: true },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      });

      await this.commitWritesInBatches(writes, token);
      return;
    }

    this.runtimeSources.set(
      tenantId,
      (this.runtimeSources.get(tenantId) ?? []).filter((s) => s.id !== sourceId),
    );
    this.runtimeChunks.set(
      tenantId,
      (this.runtimeChunks.get(tenantId) ?? []).filter((c) => c.sourceId !== sourceId),
    );
    res.knowledgeBase.documentCount = nextStats.documentCount;
    res.knowledgeBase.completedDocumentCount = nextStats.completedDocumentCount;
    res.knowledgeBase.processingDocumentCount = nextStats.processingDocumentCount;
    res.knowledgeBase.failedDocumentCount = nextStats.failedDocumentCount;
    res.knowledgeBase.totalStorageBytes = nextStats.totalStorageBytes;
    res.knowledgeBase.updatedAt = new Date().toISOString();
  }

  async searchKnowledge(
    tenantId: string,
    kbId: string,
    query: string,
    similarityThreshold: number,
    topK: number,
    token?: string,
  ): Promise<KnowledgeSearchResultItem[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery) return [];

    const res = await this.getKnowledgeBaseById(tenantId, kbId, token);
    if (!res) return [];

    const threshold = Math.max(0, Math.min(1, similarityThreshold));
    const limit = Math.max(1, Math.min(20, Math.trunc(topK)));

    const authToken = await this.resolveAuthToken(token);
    let chunks: Array<KnowledgeChunkRecord & { sourceName?: string | null; embedding?: number[] }> = [];

    if (authToken) {
      const chunkDocs = await this.listDocs(`tenants/${tenantId}/knowledge_chunks`, token);
      chunks = chunkDocs
        .map((d) => this.mapKnowledgeChunk(d))
        .filter((c) => c.knowledgeBaseId === kbId);
    } else {
      chunks = (this.runtimeChunks.get(tenantId) ?? []).filter((c) => c.knowledgeBaseId === kbId);
    }

    if (chunks.length === 0) return [];

    const sourceNames = new Map<string, string | null>(
      res.sources.map((s) => [s.id, s.fileName || s.originalFileName || s.sourceUrl || 'Source']),
    );

    const scored: KnowledgeSearchResultItem[] = [];
    for (const chunk of chunks) {
      const score = scoreChunkRelevance(cleanQuery, chunk.content, chunk.embedding);
      if (score >= threshold) {
        scored.push({
          chunkId: chunk.id,
          knowledgeBaseId: kbId,
          knowledgeBaseName: res.knowledgeBase.name,
          sourceId: chunk.sourceId,
          sourceName: chunk.sourceName || sourceNames.get(chunk.sourceId) || 'Source',
          content: chunk.content,
          similarityScore: score,
          tokenEstimate: chunk.tokenEstimate,
        });
      }
    }

    return scored
      .sort((a, b) => b.similarityScore - a.similarityScore)
      .slice(0, limit);
  }

  async listBotKnowledgeBases(
    tenantId: string,
    botId: string,
    token?: string,
  ): Promise<AIBotKnowledgeBaseRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/ai_bot_knowledge_bases`, token);
      return docs
        .map((d) => this.mapBotKnowledgeBase(d))
        .filter((a) => a.botId === botId)
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    }

    const mapKey = `${tenantId}:${botId}`;
    return [...(this.runtimeBotKbs.get(mapKey) ?? [])];
  }

  async assignBotKnowledgeBase(
    tenantId: string,
    botId: string,
    input: {
      knowledgeBaseId: string;
      enabled?: boolean;
      similarityThreshold?: number;
      topK?: number;
      maxContextChars?: number;
    },
    token?: string,
  ): Promise<AIBotKnowledgeBaseRecord> {
    const kbDetail = await this.getKnowledgeBaseById(tenantId, input.knowledgeBaseId, token);
    if (!kbDetail) {
      throw new NotFoundError('Knowledge base not found');
    }

    const assignmentId = this.buildAssignmentDocId(botId, input.knowledgeBaseId);
    const enabled = input.enabled ?? true;
    const similarityThreshold = Math.max(0, Math.min(1, Number(input.similarityThreshold ?? 0.25)));
    const topK = Math.max(1, Math.min(20, Math.trunc(input.topK ?? 5)));
    const maxContextChars = Math.max(200, Math.min(16000, Math.trunc(input.maxContextChars ?? 4000)));
    const kbName = kbDetail.knowledgeBase.name.slice(0, 120);
    const now = new Date().toISOString();

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const existingDoc = await this.getDoc(
        `tenants/${tenantId}/ai_bot_knowledge_bases/${assignmentId}`,
        token,
      );

      if (existingDoc) {
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${tenantId}/ai_bot_knowledge_bases/${assignmentId}`,
                fields: {
                  knowledgeBaseName: toOptionalFirestoreString(kbName),
                  enabled: { booleanValue: enabled },
                  similarityThreshold: { doubleValue: similarityThreshold },
                  topK: { integerValue: String(topK) },
                  maxContextChars: { integerValue: String(maxContextChars) },
                },
              },
              updateMask: {
                fieldPaths: [
                  'knowledgeBaseName',
                  'enabled',
                  'similarityThreshold',
                  'topK',
                  'maxContextChars',
                ],
              },
              currentDocument: { exists: true },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
          token,
        );
      } else {
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${tenantId}/ai_bot_knowledge_bases/${assignmentId}`,
                fields: {
                  id: { stringValue: assignmentId },
                  tenantId: { stringValue: tenantId },
                  botId: { stringValue: botId },
                  knowledgeBaseId: { stringValue: input.knowledgeBaseId },
                  knowledgeBaseName: toOptionalFirestoreString(kbName),
                  enabled: { booleanValue: enabled },
                  similarityThreshold: { doubleValue: similarityThreshold },
                  topK: { integerValue: String(topK) },
                  maxContextChars: { integerValue: String(maxContextChars) },
                },
              },
              currentDocument: { exists: false },
              updateTransforms: [
                { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
              ],
            },
          ],
          token,
        );
      }

      const saved = await this.getDoc(
        `tenants/${tenantId}/ai_bot_knowledge_bases/${assignmentId}`,
        token,
      );
      if (saved) return this.mapBotKnowledgeBase(saved);
    }

    const mapKey = `${tenantId}:${botId}`;
    const list = this.runtimeBotKbs.get(mapKey) ?? [];
    const existing = list.find((a) => a.knowledgeBaseId === input.knowledgeBaseId);
    if (existing) {
      existing.knowledgeBaseName = kbName;
      existing.enabled = enabled;
      existing.similarityThreshold = similarityThreshold;
      existing.topK = topK;
      existing.maxContextChars = maxContextChars;
      existing.updatedAt = now;
      this.runtimeBotKbs.set(mapKey, list);
      return existing;
    }
    const newAssignment: AIBotKnowledgeBaseRecord = {
      id: assignmentId,
      tenantId,
      botId,
      knowledgeBaseId: input.knowledgeBaseId,
      knowledgeBaseName: kbName,
      enabled,
      similarityThreshold,
      topK,
      maxContextChars,
      createdAt: now,
      updatedAt: now,
    };
    list.push(newAssignment);
    this.runtimeBotKbs.set(mapKey, list);
    return newAssignment;
  }

  async unassignBotKnowledgeBase(
    tenantId: string,
    botId: string,
    knowledgeBaseId: string,
    token?: string,
  ): Promise<void> {
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const assignmentId = this.buildAssignmentDocId(botId, knowledgeBaseId);
      const docs = await this.listDocs(`tenants/${tenantId}/ai_bot_knowledge_bases`, token);
      const matchingDeletes = docs
        .filter(
          (d) =>
            (toStringField(d.fields, 'botId') === botId &&
              toStringField(d.fields, 'knowledgeBaseId') === knowledgeBaseId) ||
            toStringField(d.fields, 'id') === assignmentId,
        )
        .map((d) => d.name)
        .filter((name): name is string => Boolean(name))
        .map((name) => ({ delete: name }));

      if (matchingDeletes.length > 0) {
        await this.commitWritesInBatches(matchingDeletes, token);
      } else {
        await this.deleteDoc(`tenants/${tenantId}/ai_bot_knowledge_bases/${assignmentId}`, token);
      }
      return;
    }

    const mapKey = `${tenantId}:${botId}`;
    const list = this.runtimeBotKbs.get(mapKey) ?? [];
    this.runtimeBotKbs.set(
      mapKey,
      list.filter((a) => a.knowledgeBaseId !== knowledgeBaseId),
    );
  }

  async getRelevantKnowledgeContext(
    tenantId: string,
    botId: string,
    query: string,
    token?: string,
  ): Promise<string[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery) return [];

    const assignments = await this.listBotKnowledgeBases(tenantId, botId, token);
    const active = assignments.filter((a) => a.enabled);
    if (active.length === 0) {
      return [];
    }

    const searchGroups = await Promise.all(
      active.map(async (assignment) => {
        const items = await this.searchKnowledge(
          tenantId,
          assignment.knowledgeBaseId,
          cleanQuery,
          assignment.similarityThreshold,
          assignment.topK,
          token,
        );
        return { assignment, items };
      }),
    );

    const ranked = searchGroups
      .flatMap(({ assignment, items }) =>
        items.map((item) => ({ item, maxChars: assignment.maxContextChars || 4000 })),
      )
      .sort((a, b) => b.item.similarityScore - a.item.similarityScore);

    const snippets: string[] = [];
    let totalChars = 0;
    const globalMaxChars = active.reduce((acc, a) => Math.max(acc, a.maxContextChars || 4000), 4000);

    for (const { item } of ranked) {
      const formatted = `[${item.knowledgeBaseName || 'Knowledge Base'} — ${item.sourceName || 'Source'} | relevance ${item.similarityScore}]\n${item.content}`;
      if (snippets.length > 0 && totalChars + formatted.length > globalMaxChars) {
        break;
      }
      snippets.push(formatted);
      totalChars += formatted.length;
    }

    return snippets;
  }

  // =========================================================================
  // Phase 7 — Visual WhatsApp Automation Workflows Persistence
  // =========================================================================

  private mapAutomation(doc: FirestoreDocument): AutomationRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      name: toStringField(f, 'name'),
      description: toStringField(f, 'description'),
      status: (toStringField(f, 'status') || 'draft') as AutomationStatus,
      triggerType: (toStringField(f, 'triggerType') ||
        'trigger_inbound_message') as AutomationTriggerType,
      whatsappPhoneNumberId: toNullableStringField(f, 'whatsappPhoneNumberId'),
      priority: Math.max(1, Math.trunc(toNumberField(f, 'priority', 100))),
      activeVersionId: toNullableStringField(f, 'activeVersionId'),
      latestVersionNumber: Math.max(0, Math.trunc(toNumberField(f, 'latestVersionNumber', 0))),
      draftDefinition: safeJsonParse<WorkflowDefinition>(
        toStringField(f, 'draftDefinitionJson'),
        { nodes: [], edges: [] },
      ),
      executionCount: Math.max(0, Math.trunc(toNumberField(f, 'executionCount', 0))),
      lastExecutedAt: toNullableStringField(f, 'lastExecutedAt'),
      createdBy: toStringField(f, 'createdBy'),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapAutomationVersion(doc: FirestoreDocument): AutomationVersionRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      automationId: toStringField(f, 'automationId'),
      versionNumber: Math.max(1, Math.trunc(toNumberField(f, 'versionNumber', 1))),
      definition: safeJsonParse<WorkflowDefinition>(toStringField(f, 'definitionJson'), {
        nodes: [],
        edges: [],
      }),
      checksum: toStringField(f, 'checksum'),
      isPublished: toBooleanField(f, 'isPublished', true),
      publishedBy: toStringField(f, 'publishedBy'),
      publishedAt: toStringField(f, 'publishedAt'),
      createdAt: toStringField(f, 'createdAt'),
    };
  }

  private mapAutomationTrigger(doc: FirestoreDocument): AutomationTriggerRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      automationId: toStringField(f, 'automationId'),
      versionId: toStringField(f, 'versionId'),
      triggerType: (toStringField(f, 'triggerType') ||
        'trigger_inbound_message') as AutomationTriggerType,
      whatsappPhoneNumberId: toNullableStringField(f, 'whatsappPhoneNumberId'),
      keywords: toStringArrayField(f, 'keywords'),
      matchType: toNullableStringField(f, 'matchType'),
      caseSensitive: toBooleanField(f, 'caseSensitive', false),
      buttonIds: toStringArrayField(f, 'buttonIds'),
      isActive: toBooleanField(f, 'isActive', true),
      priority: Math.max(1, Math.trunc(toNumberField(f, 'priority', 100))),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapAutomationExecution(doc: FirestoreDocument): AutomationExecutionRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      automationId: toStringField(f, 'automationId'),
      versionId: toStringField(f, 'versionId'),
      triggerEventId: toStringField(f, 'triggerEventId'),
      triggerType: (toStringField(f, 'triggerType') ||
        'trigger_inbound_message') as AutomationTriggerType,
      conversationId: toNullableStringField(f, 'conversationId'),
      contactId: toNullableStringField(f, 'contactId'),
      whatsappPhoneNumberId: toNullableStringField(f, 'whatsappPhoneNumberId'),
      isTestRun: toBooleanField(f, 'isTestRun', false),
      status: (toStringField(f, 'status') || 'PENDING') as AutomationExecutionStatus,
      currentNodeId: toNullableStringField(f, 'currentNodeId'),
      stepCount: Math.max(0, Math.trunc(toNumberField(f, 'stepCount', 0))),
      contextSnapshot: safeJsonParse<Record<string, unknown>>(
        toStringField(f, 'contextSnapshotJson'),
        {},
      ),
      errorCode: toNullableStringField(f, 'errorCode'),
      errorMessage: toNullableStringField(f, 'errorMessage'),
      startedAt: toStringField(f, 'startedAt'),
      completedAt: toNullableStringField(f, 'completedAt'),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapAutomationNodeExecution(doc: FirestoreDocument): AutomationNodeExecutionRecord {
    const f = doc.fields;
    const rawIn = toNullableStringField(f, 'inputSnapshotJson');
    const rawOut = toNullableStringField(f, 'outputSnapshotJson');
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      executionId: toStringField(f, 'executionId'),
      automationId: toStringField(f, 'automationId'),
      nodeId: toStringField(f, 'nodeId'),
      nodeType: toStringField(f, 'nodeType') as AutomationNodeType,
      nodeLabel: toStringField(f, 'nodeLabel'),
      stepOrder: Math.max(1, Math.trunc(toNumberField(f, 'stepOrder', 1))),
      status: (toStringField(f, 'status') || 'PENDING') as AutomationNodeExecutionStatus,
      selectedBranch: toNullableStringField(f, 'selectedBranch'),
      inputSnapshot: rawIn ? safeJsonParse<Record<string, unknown> | null>(rawIn, null) : null,
      outputSnapshot: rawOut ? safeJsonParse<Record<string, unknown> | null>(rawOut, null) : null,
      durationMs: Math.max(0, Math.trunc(toNumberField(f, 'durationMs', 0))),
      errorMessage: toNullableStringField(f, 'errorMessage'),
      startedAt: toStringField(f, 'startedAt'),
      completedAt: toNullableStringField(f, 'completedAt'),
    };
  }

  private mapAutomationSchedule(doc: FirestoreDocument): AutomationScheduleRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      automationId: toStringField(f, 'automationId'),
      executionId: toStringField(f, 'executionId'),
      nodeId: toStringField(f, 'nodeId'),
      nextRunAt: toStringField(f, 'nextRunAt'),
      status: (toStringField(f, 'status') || 'PENDING') as AutomationScheduleStatus,
      jobId: toNullableStringField(f, 'jobId'),
      deferredReason: toNullableStringField(f, 'deferredReason'),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  async listAutomations(
    tenantId: string,
    query: { status?: string; search?: string } = {},
    token?: string,
  ): Promise<AutomationRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, AutomationRecord>();
    for (const a of this.runtimeAutomations.values()) {
      if (a.tenantId === tenantId) merged.set(a.id, a);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/automations`, authToken);
      for (const d of docs) {
        const mapped = this.mapAutomation(d);
        merged.set(mapped.id, mapped);
        this.runtimeAutomations.set(mapped.id, mapped);
      }
    }
    const searchLower = (query.search || '').trim().toLowerCase();
    return Array.from(merged.values())
      .filter((a) => {
        if (query.status && query.status !== 'all') {
          if (a.status !== query.status) return false;
        } else if (a.status === 'archived') {
          return false;
        }
        if (searchLower) {
          const hay = `${a.name} ${a.description} ${a.triggerType}`.toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      })
      .sort((a, b) => a.priority - b.priority || b.updatedAt.localeCompare(a.updatedAt));
  }

  async getAutomationById(
    tenantId: string,
    automationId: string,
    token?: string,
  ): Promise<AutomationRecord | null> {
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const doc = await this.getDoc(`tenants/${tenantId}/automations/${automationId}`, authToken);
      if (doc) {
        const mapped = this.mapAutomation(doc);
        this.runtimeAutomations.set(automationId, mapped);
        return mapped;
      }
    }
    const cached = this.runtimeAutomations.get(automationId);
    return cached && cached.tenantId === tenantId ? cached : null;
  }

  async createAutomation(
    input: {
      tenantId: string;
      name: string;
      description: string;
      whatsappPhoneNumberId: string | null;
      priority: number;
      triggerType: AutomationTriggerType;
      draftDefinition: WorkflowDefinition;
      createdBy: string;
    },
    token?: string,
  ): Promise<AutomationRecord> {
    const id = `aut_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const nowIso = new Date().toISOString();
    const record: AutomationRecord = {
      id,
      tenantId: input.tenantId,
      name: input.name.trim(),
      description: input.description.trim(),
      status: 'draft',
      triggerType: input.triggerType,
      whatsappPhoneNumberId: input.whatsappPhoneNumberId,
      priority: Math.max(1, Math.min(1000, Math.trunc(input.priority))),
      activeVersionId: null,
      latestVersionNumber: 0,
      draftDefinition: input.draftDefinition,
      executionCount: 0,
      lastExecutedAt: null,
      createdBy: input.createdBy,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.runtimeAutomations.set(id, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const draftJson = JSON.stringify(record.draftDefinition).slice(0, 200000);
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${input.tenantId}/automations/${id}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: record.tenantId },
                name: { stringValue: record.name },
                description: { stringValue: record.description },
                status: { stringValue: record.status },
                triggerType: { stringValue: record.triggerType },
                whatsappPhoneNumberId: toOptionalFirestoreString(record.whatsappPhoneNumberId),
                priority: { integerValue: String(record.priority) },
                activeVersionId: { nullValue: null },
                latestVersionNumber: { integerValue: '0' },
                draftDefinitionJson: { stringValue: draftJson },
                executionCount: { integerValue: '0' },
                lastExecutedAt: { nullValue: null },
                createdBy: { stringValue: record.createdBy },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
        authToken,
      ).catch(() => {});
    }
    return record;
  }

  async updateAutomation(
    tenantId: string,
    automationId: string,
    input: {
      name?: string;
      description?: string;
      status?: AutomationStatus;
      triggerType?: AutomationTriggerType;
      whatsappPhoneNumberId?: string | null;
      priority?: number;
      activeVersionId?: string | null;
      latestVersionNumber?: number;
      draftDefinition?: WorkflowDefinition;
      executionCountIncrement?: number;
      lastExecutedAt?: string | null;
    },
    token?: string,
  ): Promise<AutomationRecord> {
    const existing = await this.getAutomationById(tenantId, automationId, token);
    if (!existing) {
      throw new NotFoundError('Automation workflow not found in this workspace');
    }

    const nowIso = new Date().toISOString();
    const updated: AutomationRecord = {
      ...existing,
      name: input.name !== undefined ? input.name.trim() : existing.name,
      description: input.description !== undefined ? input.description.trim() : existing.description,
      status: input.status !== undefined ? input.status : existing.status,
      triggerType: input.triggerType !== undefined ? input.triggerType : existing.triggerType,
      whatsappPhoneNumberId:
        input.whatsappPhoneNumberId !== undefined
          ? input.whatsappPhoneNumberId
          : existing.whatsappPhoneNumberId,
      priority:
        input.priority !== undefined
          ? Math.max(1, Math.min(1000, Math.trunc(input.priority)))
          : existing.priority,
      activeVersionId:
        input.activeVersionId !== undefined ? input.activeVersionId : existing.activeVersionId,
      latestVersionNumber:
        input.latestVersionNumber !== undefined
          ? input.latestVersionNumber
          : existing.latestVersionNumber,
      draftDefinition:
        input.draftDefinition !== undefined ? input.draftDefinition : existing.draftDefinition,
      executionCount: existing.executionCount + (input.executionCountIncrement ?? 0),
      lastExecutedAt:
        input.lastExecutedAt !== undefined ? input.lastExecutedAt : existing.lastExecutedAt,
      updatedAt: nowIso,
    };
    this.runtimeAutomations.set(automationId, updated);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const fields: Record<string, FirestoreValue> = {};
      if (input.name !== undefined) fields.name = { stringValue: updated.name };
      if (input.description !== undefined) fields.description = { stringValue: updated.description };
      if (input.status !== undefined) fields.status = { stringValue: updated.status };
      if (input.triggerType !== undefined) fields.triggerType = { stringValue: updated.triggerType };
      if (input.whatsappPhoneNumberId !== undefined) {
        fields.whatsappPhoneNumberId = toOptionalFirestoreString(updated.whatsappPhoneNumberId);
      }
      if (input.priority !== undefined) {
        fields.priority = { integerValue: String(updated.priority) };
      }
      if (input.activeVersionId !== undefined) {
        fields.activeVersionId = toOptionalFirestoreString(updated.activeVersionId);
      }
      if (input.latestVersionNumber !== undefined) {
        fields.latestVersionNumber = { integerValue: String(updated.latestVersionNumber) };
      }
      if (input.draftDefinition !== undefined) {
        fields.draftDefinitionJson = {
          stringValue: JSON.stringify(updated.draftDefinition).slice(0, 200000),
        };
      }
      if (input.executionCountIncrement) {
        fields.executionCount = { integerValue: String(updated.executionCount) };
      }
      if (input.lastExecutedAt !== undefined) {
        fields.lastExecutedAt = this.toOptionalFirestoreTimestamp(updated.lastExecutedAt);
      }

      if (Object.keys(fields).length > 0) {
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${tenantId}/automations/${automationId}`,
                fields,
              },
              updateMask: { fieldPaths: Object.keys(fields) },
              currentDocument: { exists: true },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
          authToken,
        ).catch(() => {});
      }
    }
    return updated;
  }

  async deleteAutomation(
    tenantId: string,
    automationId: string,
    token?: string,
  ): Promise<AutomationRecord> {
    await this.deactivateAutomationTriggers(tenantId, automationId, token);
    return this.updateAutomation(tenantId, automationId, { status: 'archived' }, token);
  }

  async createAutomationVersion(
    input: {
      tenantId: string;
      automationId: string;
      versionNumber: number;
      definition: WorkflowDefinition;
      checksum: string;
      publishedBy: string;
    },
    token?: string,
  ): Promise<AutomationVersionRecord> {
    const id = `av_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const nowIso = new Date().toISOString();
    const record: AutomationVersionRecord = {
      id,
      tenantId: input.tenantId,
      automationId: input.automationId,
      versionNumber: input.versionNumber,
      definition: input.definition,
      checksum: input.checksum,
      isPublished: true,
      publishedBy: input.publishedBy,
      publishedAt: nowIso,
      createdAt: nowIso,
    };
    this.runtimeAutomationVersions.set(id, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${input.tenantId}/automation_versions/${id}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: record.tenantId },
                automationId: { stringValue: record.automationId },
                versionNumber: { integerValue: String(record.versionNumber) },
                definitionJson: {
                  stringValue: JSON.stringify(record.definition).slice(0, 200000),
                },
                checksum: { stringValue: record.checksum },
                isPublished: { booleanValue: true },
                publishedBy: { stringValue: record.publishedBy },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'publishedAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
        authToken,
      ).catch(() => {});
    }
    return record;
  }

  async listAutomationVersions(
    tenantId: string,
    automationId: string,
    token?: string,
  ): Promise<AutomationVersionRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, AutomationVersionRecord>();
    for (const v of this.runtimeAutomationVersions.values()) {
      if (v.tenantId === tenantId && v.automationId === automationId) merged.set(v.id, v);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/automation_versions`, authToken);
      for (const d of docs) {
        const mapped = this.mapAutomationVersion(d);
        if (mapped.automationId === automationId) {
          merged.set(mapped.id, mapped);
          this.runtimeAutomationVersions.set(mapped.id, mapped);
        }
      }
    }
    return Array.from(merged.values()).sort((a, b) => b.versionNumber - a.versionNumber);
  }

  async getAutomationVersionById(
    tenantId: string,
    versionId: string,
    token?: string,
  ): Promise<AutomationVersionRecord | null> {
    const cached = this.runtimeAutomationVersions.get(versionId);
    if (cached && cached.tenantId === tenantId) return cached;
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const doc = await this.getDoc(`tenants/${tenantId}/automation_versions/${versionId}`, authToken);
      if (doc) {
        const mapped = this.mapAutomationVersion(doc);
        this.runtimeAutomationVersions.set(versionId, mapped);
        return mapped;
      }
    }
    return null;
  }

  async syncAutomationTriggers(
    input: {
      tenantId: string;
      automationId: string;
      versionId: string;
      triggers: Array<{
        triggerType: AutomationTriggerType;
        whatsappPhoneNumberId: string | null;
        keywords: string[];
        matchType: string | null;
        caseSensitive: boolean;
        buttonIds: string[];
        isActive: boolean;
        priority: number;
      }>;
    },
    token?: string,
  ): Promise<AutomationTriggerRecord[]> {
    await this.deactivateAutomationTriggers(input.tenantId, input.automationId, token);
    const nowIso = new Date().toISOString();
    const authToken = await this.resolveAuthToken(token);
    const created: AutomationTriggerRecord[] = [];
    const writes: unknown[] = [];

    for (let idx = 0; idx < input.triggers.length; idx += 1) {
      const t = input.triggers[idx];
      const id = this.deterministicDocId(
        'trg',
        input.tenantId,
        input.automationId,
        input.versionId,
        String(idx),
      );
      const record: AutomationTriggerRecord = {
        id,
        tenantId: input.tenantId,
        automationId: input.automationId,
        versionId: input.versionId,
        triggerType: t.triggerType,
        whatsappPhoneNumberId: t.whatsappPhoneNumberId,
        keywords: t.keywords.slice(0, 50),
        matchType: t.matchType,
        caseSensitive: t.caseSensitive,
        buttonIds: t.buttonIds.slice(0, 50),
        isActive: t.isActive,
        priority: t.priority,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      this.runtimeAutomationTriggers.set(id, record);
      created.push(record);

      if (authToken) {
        writes.push({
          update: {
            name: `${this.docPrefix}/tenants/${input.tenantId}/automation_triggers/${id}`,
            fields: {
              id: { stringValue: record.id },
              tenantId: { stringValue: record.tenantId },
              automationId: { stringValue: record.automationId },
              versionId: { stringValue: record.versionId },
              triggerType: { stringValue: record.triggerType },
              whatsappPhoneNumberId: toOptionalFirestoreString(record.whatsappPhoneNumberId),
              keywords: toFirestoreStringArray(record.keywords, 50),
              matchType: toOptionalFirestoreString(record.matchType),
              caseSensitive: { booleanValue: record.caseSensitive },
              buttonIds: toFirestoreStringArray(record.buttonIds, 50),
              isActive: { booleanValue: record.isActive },
              priority: { integerValue: String(record.priority) },
            },
          },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        });
      }
    }

    if (authToken && writes.length > 0) {
      await this.commitWrites(writes, authToken).catch(() => {});
    }
    return created;
  }

  async deactivateAutomationTriggers(
    tenantId: string,
    automationId: string,
    token?: string,
  ): Promise<void> {
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/automation_triggers`, authToken);
      for (const d of docs) {
        const mapped = this.mapAutomationTrigger(d);
        this.runtimeAutomationTriggers.set(mapped.id, mapped);
      }
    }

    const nowIso = new Date().toISOString();
    const writes: unknown[] = [];
    for (const [id, trg] of this.runtimeAutomationTriggers.entries()) {
      if (trg.tenantId === tenantId && trg.automationId === automationId && trg.isActive) {
        this.runtimeAutomationTriggers.set(id, { ...trg, isActive: false, updatedAt: nowIso });
        if (authToken) {
          writes.push({
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/automation_triggers/${id}`,
              fields: { isActive: { booleanValue: false } },
            },
            updateMask: { fieldPaths: ['isActive'] },
            currentDocument: { exists: true },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          });
        }
      }
    }

    if (authToken && writes.length > 0) {
      await this.commitWrites(writes, authToken).catch(() => {});
    }
  }

  async listActiveAutomationTriggers(
    tenantId: string,
    token?: string,
  ): Promise<AutomationTriggerRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, AutomationTriggerRecord>();
    for (const t of this.runtimeAutomationTriggers.values()) {
      if (t.tenantId === tenantId && t.isActive) merged.set(t.id, t);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/automation_triggers`, authToken);
      for (const d of docs) {
        const mapped = this.mapAutomationTrigger(d);
        this.runtimeAutomationTriggers.set(mapped.id, mapped);
        if (mapped.isActive) {
          merged.set(mapped.id, mapped);
        } else {
          merged.delete(mapped.id);
        }
      }
    }
    return Array.from(merged.values()).sort(
      (a, b) => a.priority - b.priority || a.createdAt.localeCompare(b.createdAt),
    );
  }

  async createAutomationExecution(
    input: {
      tenantId: string;
      automationId: string;
      versionId: string;
      triggerEventId: string;
      triggerType: AutomationTriggerType;
      conversationId: string | null;
      contactId: string | null;
      whatsappPhoneNumberId: string | null;
      isTestRun: boolean;
      status: AutomationExecutionStatus;
      currentNodeId: string | null;
      contextSnapshot: Record<string, unknown>;
    },
    token?: string,
  ): Promise<{ execution: AutomationExecutionRecord; duplicate: boolean }> {
    const dedupId = this.deterministicDocId(
      'exe',
      input.tenantId,
      input.automationId,
      input.triggerEventId,
    );
    const existingRuntime = this.runtimeAutomationExecutions.get(dedupId);
    if (existingRuntime) {
      return { execution: existingRuntime, duplicate: true };
    }

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const existingDoc = await this.getDoc(
        `tenants/${input.tenantId}/automation_executions/${dedupId}`,
        authToken,
      );
      if (existingDoc) {
        const mapped = this.mapAutomationExecution(existingDoc);
        this.runtimeAutomationExecutions.set(dedupId, mapped);
        return { execution: mapped, duplicate: true };
      }
    }

    const nowIso = new Date().toISOString();
    const record: AutomationExecutionRecord = {
      id: dedupId,
      tenantId: input.tenantId,
      automationId: input.automationId,
      versionId: input.versionId,
      triggerEventId: input.triggerEventId,
      triggerType: input.triggerType,
      conversationId: input.conversationId,
      contactId: input.contactId,
      whatsappPhoneNumberId: input.whatsappPhoneNumberId,
      isTestRun: input.isTestRun,
      status: input.status,
      currentNodeId: input.currentNodeId,
      stepCount: 0,
      contextSnapshot: input.contextSnapshot,
      errorCode: null,
      errorMessage: null,
      startedAt: nowIso,
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.runtimeAutomationExecutions.set(dedupId, record);

    if (authToken) {
      const snapshotJson = JSON.stringify(record.contextSnapshot).slice(0, 100000);
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${input.tenantId}/automation_executions/${dedupId}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: record.tenantId },
                automationId: { stringValue: record.automationId },
                versionId: { stringValue: record.versionId },
                triggerEventId: { stringValue: record.triggerEventId.slice(0, 200) },
                triggerType: { stringValue: record.triggerType },
                conversationId: toOptionalFirestoreString(record.conversationId),
                contactId: toOptionalFirestoreString(record.contactId),
                whatsappPhoneNumberId: toOptionalFirestoreString(record.whatsappPhoneNumberId),
                isTestRun: { booleanValue: record.isTestRun },
                status: { stringValue: record.status },
                currentNodeId: toOptionalFirestoreString(record.currentNodeId),
                stepCount: { integerValue: '0' },
                contextSnapshotJson: { stringValue: snapshotJson },
                errorCode: { nullValue: null },
                errorMessage: { nullValue: null },
                completedAt: { nullValue: null },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'startedAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return { execution: record, duplicate: false };
  }

  async updateAutomationExecution(
    tenantId: string,
    executionId: string,
    patch: {
      status?: AutomationExecutionStatus;
      currentNodeId?: string | null;
      stepCount?: number;
      contextSnapshot?: Record<string, unknown>;
      errorCode?: string | null;
      errorMessage?: string | null;
      completedAt?: string | null;
    },
    token?: string,
  ): Promise<AutomationExecutionRecord> {
    const existing = await this.getAutomationExecutionById(tenantId, executionId, token);
    if (!existing) {
      throw new NotFoundError('Automation execution not found in this workspace');
    }

    const nowIso = new Date().toISOString();
    const updated: AutomationExecutionRecord = {
      ...existing,
      status: patch.status !== undefined ? patch.status : existing.status,
      currentNodeId:
        patch.currentNodeId !== undefined ? patch.currentNodeId : existing.currentNodeId,
      stepCount: patch.stepCount !== undefined ? patch.stepCount : existing.stepCount,
      contextSnapshot:
        patch.contextSnapshot !== undefined ? patch.contextSnapshot : existing.contextSnapshot,
      errorCode: patch.errorCode !== undefined ? patch.errorCode : existing.errorCode,
      errorMessage:
        patch.errorMessage !== undefined
          ? patch.errorMessage?.slice(0, 500) ?? null
          : existing.errorMessage,
      completedAt: patch.completedAt !== undefined ? patch.completedAt : existing.completedAt,
      updatedAt: nowIso,
    };
    this.runtimeAutomationExecutions.set(executionId, updated);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const fields: Record<string, FirestoreValue> = {};
      if (patch.status !== undefined) fields.status = { stringValue: updated.status };
      if (patch.currentNodeId !== undefined) {
        fields.currentNodeId = toOptionalFirestoreString(updated.currentNodeId);
      }
      if (patch.stepCount !== undefined) {
        fields.stepCount = { integerValue: String(Math.max(0, Math.trunc(updated.stepCount))) };
      }
      if (patch.contextSnapshot !== undefined) {
        fields.contextSnapshotJson = {
          stringValue: JSON.stringify(updated.contextSnapshot).slice(0, 100000),
        };
      }
      if (patch.errorCode !== undefined) {
        fields.errorCode = toOptionalFirestoreString(updated.errorCode);
      }
      if (patch.errorMessage !== undefined) {
        fields.errorMessage = toOptionalFirestoreString(updated.errorMessage);
      }
      if (patch.completedAt !== undefined) {
        fields.completedAt = this.toOptionalFirestoreTimestamp(updated.completedAt);
      }
      if (Object.keys(fields).length > 0) {
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${tenantId}/automation_executions/${executionId}`,
                fields,
              },
              updateMask: { fieldPaths: Object.keys(fields) },
              currentDocument: { exists: true },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
          authToken,
        ).catch(() => {});
      }
    }

    return updated;
  }

  async getAutomationExecutionById(
    tenantId: string,
    executionId: string,
    token?: string,
  ): Promise<AutomationExecutionRecord | null> {
    const cached = this.runtimeAutomationExecutions.get(executionId);
    if (cached && cached.tenantId === tenantId) return cached;
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const doc = await this.getDoc(
        `tenants/${tenantId}/automation_executions/${executionId}`,
        authToken,
      );
      if (doc) {
        const mapped = this.mapAutomationExecution(doc);
        this.runtimeAutomationExecutions.set(executionId, mapped);
        return mapped;
      }
    }
    return null;
  }

  async listAutomationExecutions(
    tenantId: string,
    automationId: string,
    query: { page: number; limit: number; status?: string },
    token?: string,
  ): Promise<PaginatedResult<AutomationExecutionRecord>> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, AutomationExecutionRecord>();
    for (const e of this.runtimeAutomationExecutions.values()) {
      if (e.tenantId === tenantId && e.automationId === automationId) merged.set(e.id, e);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/automation_executions`, authToken);
      for (const d of docs) {
        const mapped = this.mapAutomationExecution(d);
        this.runtimeAutomationExecutions.set(mapped.id, mapped);
        if (mapped.automationId === automationId) merged.set(mapped.id, mapped);
      }
    }

    const filtered = Array.from(merged.values())
      .filter((e) => !query.status || query.status === 'all' || e.status === query.status)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    const offset = (query.page - 1) * query.limit;

    return {
      items: filtered.slice(offset, offset + query.limit),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
      },
    };
  }

  async recordAutomationNodeExecution(
    input: {
      tenantId: string;
      executionId: string;
      automationId: string;
      nodeId: string;
      nodeType: AutomationNodeType;
      nodeLabel: string;
      stepOrder: number;
      status: AutomationNodeExecutionStatus;
      selectedBranch: string | null;
      inputSnapshot: Record<string, unknown> | null;
      outputSnapshot: Record<string, unknown> | null;
      durationMs: number;
      errorMessage: string | null;
      startedAt: string;
      completedAt: string | null;
    },
    token?: string,
  ): Promise<AutomationNodeExecutionRecord> {
    const id = `anx_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const record: AutomationNodeExecutionRecord = {
      id,
      tenantId: input.tenantId,
      executionId: input.executionId,
      automationId: input.automationId,
      nodeId: input.nodeId,
      nodeType: input.nodeType,
      nodeLabel: input.nodeLabel.slice(0, 120),
      stepOrder: Math.max(1, Math.trunc(input.stepOrder)),
      status: input.status,
      selectedBranch: input.selectedBranch,
      inputSnapshot: input.inputSnapshot,
      outputSnapshot: input.outputSnapshot,
      durationMs: Math.max(0, Math.trunc(input.durationMs)),
      errorMessage: input.errorMessage?.slice(0, 500) ?? null,
      startedAt: input.startedAt,
      completedAt: input.completedAt,
    };
    this.runtimeAutomationNodeExecs.set(id, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const inJson = input.inputSnapshot
        ? JSON.stringify(input.inputSnapshot).slice(0, 20000)
        : null;
      const outJson = input.outputSnapshot
        ? JSON.stringify(input.outputSnapshot).slice(0, 20000)
        : null;
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${input.tenantId}/automation_node_executions/${id}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: record.tenantId },
                executionId: { stringValue: record.executionId },
                automationId: { stringValue: record.automationId },
                nodeId: { stringValue: record.nodeId },
                nodeType: { stringValue: record.nodeType },
                nodeLabel: { stringValue: record.nodeLabel },
                stepOrder: { integerValue: String(record.stepOrder) },
                status: { stringValue: record.status },
                selectedBranch: toOptionalFirestoreString(record.selectedBranch),
                inputSnapshotJson: toOptionalFirestoreString(inJson),
                outputSnapshotJson: toOptionalFirestoreString(outJson),
                durationMs: { integerValue: String(record.durationMs) },
                errorMessage: toOptionalFirestoreString(record.errorMessage),
                completedAt: this.toOptionalFirestoreTimestamp(record.completedAt),
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [{ fieldPath: 'startedAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return record;
  }

  async listAutomationNodeExecutions(
    tenantId: string,
    executionId: string,
    token?: string,
  ): Promise<AutomationNodeExecutionRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, AutomationNodeExecutionRecord>();
    for (const n of this.runtimeAutomationNodeExecs.values()) {
      if (n.tenantId === tenantId && n.executionId === executionId) merged.set(n.id, n);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/automation_node_executions`, authToken);
      for (const d of docs) {
        const mapped = this.mapAutomationNodeExecution(d);
        this.runtimeAutomationNodeExecs.set(mapped.id, mapped);
        if (mapped.executionId === executionId) merged.set(mapped.id, mapped);
      }
    }
    return Array.from(merged.values()).sort((a, b) => a.stepOrder - b.stepOrder);
  }

  async createAutomationSchedule(
    input: {
      tenantId: string;
      automationId: string;
      executionId: string;
      nodeId: string;
      nextRunAt: string;
      status: AutomationScheduleStatus;
      jobId?: string | null;
      deferredReason?: string | null;
    },
    token?: string,
  ): Promise<AutomationScheduleRecord> {
    const id = `sch_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const nowIso = new Date().toISOString();
    const record: AutomationScheduleRecord = {
      id,
      tenantId: input.tenantId,
      automationId: input.automationId,
      executionId: input.executionId,
      nodeId: input.nodeId,
      nextRunAt: input.nextRunAt,
      status: input.status,
      jobId: input.jobId ?? null,
      deferredReason: input.deferredReason ?? null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.runtimeAutomationSchedules.set(id, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${input.tenantId}/automation_schedules/${id}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: record.tenantId },
                automationId: { stringValue: record.automationId },
                executionId: { stringValue: record.executionId },
                nodeId: { stringValue: record.nodeId },
                nextRunAt: { timestampValue: record.nextRunAt },
                status: { stringValue: record.status },
                jobId: toOptionalFirestoreString(record.jobId),
                deferredReason: toOptionalFirestoreString(record.deferredReason),
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return record;
  }

  async updateAutomationSchedule(
    tenantId: string,
    scheduleId: string,
    patch: {
      status?: AutomationScheduleStatus;
      jobId?: string | null;
      deferredReason?: string | null;
    },
    token?: string,
  ): Promise<AutomationScheduleRecord> {
    let existing = this.runtimeAutomationSchedules.get(scheduleId) ?? null;
    const authToken = await this.resolveAuthToken(token);
    if (!existing && authToken) {
      const doc = await this.getDoc(
        `tenants/${tenantId}/automation_schedules/${scheduleId}`,
        authToken,
      );
      if (doc) existing = this.mapAutomationSchedule(doc);
    }
    if (!existing || existing.tenantId !== tenantId) {
      throw new NotFoundError('Automation schedule not found');
    }
    const nowIso = new Date().toISOString();
    const updated: AutomationScheduleRecord = {
      ...existing,
      status: patch.status !== undefined ? patch.status : existing.status,
      jobId: patch.jobId !== undefined ? patch.jobId : existing.jobId,
      deferredReason:
        patch.deferredReason !== undefined ? patch.deferredReason : existing.deferredReason,
      updatedAt: nowIso,
    };
    this.runtimeAutomationSchedules.set(scheduleId, updated);

    if (authToken) {
      const fields: Record<string, FirestoreValue> = {};
      if (patch.status !== undefined) fields.status = { stringValue: updated.status };
      if (patch.jobId !== undefined) fields.jobId = toOptionalFirestoreString(updated.jobId);
      if (patch.deferredReason !== undefined) {
        fields.deferredReason = toOptionalFirestoreString(updated.deferredReason);
      }
      if (Object.keys(fields).length > 0) {
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${tenantId}/automation_schedules/${scheduleId}`,
                fields,
              },
              updateMask: { fieldPaths: Object.keys(fields) },
              currentDocument: { exists: true },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
          authToken,
        ).catch(() => {});
      }
    }
    return updated;
  }

  async listPendingAutomationSchedulesForExecution(
    tenantId: string,
    executionId: string,
    token?: string,
  ): Promise<AutomationScheduleRecord[]> {
    const all = await this.listAllTenantPendingSchedules(tenantId, token);
    return all.filter((s) => s.executionId === executionId);
  }

  async listAllTenantPendingSchedules(
    tenantId: string,
    token?: string,
  ): Promise<AutomationScheduleRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, AutomationScheduleRecord>();
    for (const s of this.runtimeAutomationSchedules.values()) {
      if (s.tenantId === tenantId && s.status === 'PENDING') merged.set(s.id, s);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/automation_schedules`, authToken);
      for (const d of docs) {
        const mapped = this.mapAutomationSchedule(d);
        this.runtimeAutomationSchedules.set(mapped.id, mapped);
        if (mapped.status === 'PENDING') {
          merged.set(mapped.id, mapped);
        } else {
          merged.delete(mapped.id);
        }
      }
    }
    return Array.from(merged.values()).sort((a, b) => a.nextRunAt.localeCompare(b.nextRunAt));
  }

  // =========================================================================
  // Phase 8 — Contact Tags, Custom Fields, Pipeline, Segments, Notes & Import
  // =========================================================================

  private mapTag(doc: FirestoreDocument): TagRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      name: toStringField(f, 'name'),
      slug: toStringField(f, 'slug'),
      color: toStringField(f, 'color') || '#047857',
      description: toNullableStringField(f, 'description'),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapCustomField(doc: FirestoreDocument): ContactCustomFieldRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      fieldKey: toStringField(f, 'fieldKey'),
      label: toStringField(f, 'label'),
      fieldType: (toStringField(f, 'fieldType') || 'text') as CustomFieldType,
      required: toBooleanField(f, 'required', false),
      description: toNullableStringField(f, 'description'),
      defaultValue: toNullableStringField(f, 'defaultValue'),
      options: toStringArrayField(f, 'options'),
      displayOrder: Math.max(0, Math.trunc(toNumberField(f, 'displayOrder', 0))),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapSegment(doc: FirestoreDocument): ContactSegmentRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      name: toStringField(f, 'name'),
      description: toNullableStringField(f, 'description'),
      filterRules: safeJsonParse<SegmentConditionGroup>(
        toStringField(f, 'filterRulesJson') || '{}',
        { logic: 'AND', conditions: [] },
      ),
      createdBy: toStringField(f, 'createdBy'),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapContactNote(doc: FirestoreDocument): ContactNoteRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      contactId: toStringField(f, 'contactId'),
      authorId: toStringField(f, 'authorId'),
      authorName: toStringField(f, 'authorName'),
      content: toStringField(f, 'content'),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapContactActivity(doc: FirestoreDocument): ContactActivityRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      contactId: toStringField(f, 'contactId'),
      actorId: toStringField(f, 'actorId'),
      actorType: (toStringField(f, 'actorType') || 'system') as ContactActivityRecord['actorType'],
      actorName: toStringField(f, 'actorName'),
      activityType: (toStringField(f, 'activityType') || 'updated') as ContactActivityType,
      summary: toStringField(f, 'summary'),
      metadata: safeJsonParse<Record<string, unknown>>(
        toStringField(f, 'metadataJson') || '{}',
        {},
      ),
      createdAt: toStringField(f, 'createdAt'),
    };
  }

  private mapContactConsent(doc: FirestoreDocument): ContactConsentRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      contactId: toStringField(f, 'contactId'),
      optInStatus: (toStringField(f, 'optInStatus') || 'unknown') as ContactOptInStatus,
      optInSource: toNullableStringField(f, 'optInSource'),
      optInTimestamp: toNullableStringField(f, 'optInTimestamp'),
      optOutTimestamp: toNullableStringField(f, 'optOutTimestamp'),
      optOutReason: toNullableStringField(f, 'optOutReason'),
      suppressed: toBooleanField(f, 'suppressed', false),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapContactImportJob(doc: FirestoreDocument): ContactImportJobRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      fileName: toStringField(f, 'fileName'),
      duplicateMode: (toStringField(f, 'duplicateMode') || 'skip') as CsvDuplicateMode,
      status: (toStringField(f, 'status') || 'pending') as ContactImportJobRecord['status'],
      queueMode: (toStringField(f, 'queueMode') ||
        'synchronous_fallback') as ContactImportJobRecord['queueMode'],
      totalRows: Math.max(0, Math.trunc(toNumberField(f, 'totalRows', 0))),
      processedRows: Math.max(0, Math.trunc(toNumberField(f, 'processedRows', 0))),
      createdCount: Math.max(0, Math.trunc(toNumberField(f, 'createdCount', 0))),
      updatedCount: Math.max(0, Math.trunc(toNumberField(f, 'updatedCount', 0))),
      skippedCount: Math.max(0, Math.trunc(toNumberField(f, 'skippedCount', 0))),
      failedCount: Math.max(0, Math.trunc(toNumberField(f, 'failedCount', 0))),
      errorSummary: toNullableStringField(f, 'errorSummary'),
      createdBy: toStringField(f, 'createdBy'),
      completedAt: toNullableStringField(f, 'completedAt'),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapContactImportRow(doc: FirestoreDocument): ContactImportRowRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      jobId: toStringField(f, 'jobId'),
      rowNumber: Math.max(1, Math.trunc(toNumberField(f, 'rowNumber', 1))),
      phoneNumber: toNullableStringField(f, 'phoneNumber'),
      status: (toStringField(f, 'status') || 'created') as ContactImportRowRecord['status'],
      contactId: toNullableStringField(f, 'contactId'),
      errorMessage: toNullableStringField(f, 'errorMessage'),
      createdAt: toStringField(f, 'createdAt'),
    };
  }

  async listTags(tenantId: string, token?: string): Promise<TagRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, TagRecord>();
    for (const tag of this.runtimeTags.values()) {
      if (tag.tenantId === tenantId) merged.set(tag.id, tag);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/tags`, authToken);
      for (const d of docs) {
        const mapped = this.mapTag(d);
        merged.set(mapped.id, mapped);
        this.runtimeTags.set(mapped.id, mapped);
      }
    }
    const contacts = await this.loadAllTenantContacts(tenantId, token);
    const activeContacts = contacts.filter((c) => !c.archivedAt);
    return Array.from(merged.values())
      .map((tag) => ({
        ...tag,
        contactCount: activeContacts.filter((c) =>
          (c.tags ?? []).some((n) => n.toLowerCase() === tag.name.toLowerCase()),
        ).length,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async getTagById(tenantId: string, tagId: string, token?: string): Promise<TagRecord | null> {
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const doc = await this.getDoc(`tenants/${tenantId}/tags/${tagId}`, authToken);
      if (doc) {
        const mapped = this.mapTag(doc);
        this.runtimeTags.set(mapped.id, mapped);
        return mapped;
      }
    }
    const cached = this.runtimeTags.get(tagId);
    return cached && cached.tenantId === tenantId ? cached : null;
  }

  async createTag(
    tenantId: string,
    input: { name: string; slug: string; color: string; description?: string | null },
    token?: string,
  ): Promise<TagRecord> {
    const existing = await this.listTags(tenantId, token);
    if (existing.some((t) => t.slug === input.slug || t.name.toLowerCase() === input.name.trim().toLowerCase())) {
      throw new ConflictError(`Tag "${input.name}" already exists in this workspace.`, 'TAG_ALREADY_EXISTS');
    }

    const tagId = this.deterministicDocId('tag', tenantId, input.slug);
    const nowIso = new Date().toISOString();
    const record: TagRecord = {
      id: tagId,
      tenantId,
      name: input.name.trim().slice(0, 60),
      slug: input.slug.slice(0, 80),
      color: input.color || '#047857',
      description: input.description ?? null,
      contactCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.runtimeTags.set(tagId, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/tags/${tagId}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: tenantId },
                name: { stringValue: record.name },
                slug: { stringValue: record.slug },
                color: { stringValue: record.color },
                description: toOptionalFirestoreString(record.description),
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return record;
  }

  async updateTag(
    tenantId: string,
    tagId: string,
    input: { name?: string; slug?: string; color?: string; description?: string | null },
    token?: string,
  ): Promise<TagRecord> {
    const existing = await this.getTagById(tenantId, tagId, token);
    if (!existing) throw new NotFoundError('Tag not found in this workspace');

    const prevName = existing.name;
    const nextName = input.name !== undefined ? input.name.trim().slice(0, 60) : existing.name;
    if (nextName.toLowerCase() !== prevName.toLowerCase()) {
      const allTags = await this.listTags(tenantId, token);
      if (allTags.some((t) => t.id !== tagId && t.name.toLowerCase() === nextName.toLowerCase())) {
        throw new ConflictError(`Tag "${nextName}" already exists.`, 'TAG_ALREADY_EXISTS');
      }
    }

    const updated: TagRecord = {
      ...existing,
      name: nextName,
      slug: input.slug !== undefined ? input.slug : existing.slug,
      color: input.color !== undefined ? input.color : existing.color,
      description: input.description !== undefined ? input.description : existing.description,
      updatedAt: new Date().toISOString(),
    };
    this.runtimeTags.set(tagId, updated);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/tags/${tagId}`,
              fields: {
                name: { stringValue: updated.name },
                slug: { stringValue: updated.slug },
                color: { stringValue: updated.color },
                description: toOptionalFirestoreString(updated.description),
              },
            },
            updateMask: { fieldPaths: ['name', 'slug', 'color', 'description'] },
            currentDocument: { exists: true },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    // Rename tag cache on contacts if name changed
    if (prevName !== updated.name) {
      const contacts = await this.loadAllTenantContacts(tenantId, token);
      for (const c of contacts) {
        if ((c.tags ?? []).includes(prevName)) {
          const nextTags = (c.tags ?? []).map((t) => (t === prevName ? updated.name : t));
          await this.updateContact(tenantId, c.id, { tags: nextTags }, token);
        }
      }
    }

    return updated;
  }

  async deleteTag(tenantId: string, tagId: string, token?: string): Promise<void> {
    const existing = await this.getTagById(tenantId, tagId, token);
    if (!existing) throw new NotFoundError('Tag not found in this workspace');

    this.runtimeTags.delete(tagId);
    for (const [k, link] of this.runtimeContactTags.entries()) {
      if (link.tenantId === tenantId && link.tagId === tagId) {
        this.runtimeContactTags.delete(k);
      }
    }

    const contacts = await this.loadAllTenantContacts(tenantId, token);
    for (const c of contacts) {
      if ((c.tags ?? []).some((t) => t.toLowerCase() === existing.name.toLowerCase())) {
        const nextTags = (c.tags ?? []).filter(
          (t) => t.toLowerCase() !== existing.name.toLowerCase(),
        );
        await this.updateContact(tenantId, c.id, { tags: nextTags }, token);
      }
    }

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.deleteDoc(`tenants/${tenantId}/tags/${tagId}`, authToken).catch(() => {});
    }
  }

  async listContactTags(tenantId: string, contactId: string, token?: string): Promise<TagRecord[]> {
    const contact = await this.getContactById(tenantId, contactId, token);
    if (!contact) return [];
    const allTags = await this.listTags(tenantId, token);
    const contactNamesLower = new Set((contact.tags ?? []).map((t) => t.toLowerCase()));
    return allTags.filter((tag) => contactNamesLower.has(tag.name.toLowerCase()));
  }

  async syncContactTags(
    tenantId: string,
    contactId: string,
    tagIds: string[],
    token?: string,
  ): Promise<ContactRecord> {
    const allTags = await this.listTags(tenantId, token);
    const tagById = new Map(allTags.map((t) => [t.id, t]));
    const resolvedNames: string[] = [];
    const nowIso = new Date().toISOString();

    for (const k of Array.from(this.runtimeContactTags.keys())) {
      const link = this.runtimeContactTags.get(k);
      if (link && link.tenantId === tenantId && link.contactId === contactId) {
        this.runtimeContactTags.delete(k);
      }
    }

    const authToken = await this.resolveAuthToken(token);
    const writes: unknown[] = [];

    for (const tagId of Array.from(new Set(tagIds))) {
      const tag = tagById.get(tagId);
      if (!tag) continue;
      resolvedNames.push(tag.name);
      const linkId = this.deterministicDocId('ctg', contactId, tagId);
      this.runtimeContactTags.set(linkId, {
        id: linkId,
        tenantId,
        contactId,
        tagId,
        createdAt: nowIso,
      });
      if (authToken) {
        writes.push({
          update: {
            name: `${this.docPrefix}/tenants/${tenantId}/contact_tags/${linkId}`,
            fields: {
              id: { stringValue: linkId },
              tenantId: { stringValue: tenantId },
              contactId: { stringValue: contactId },
              tagId: { stringValue: tagId },
            },
          },
          updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
        });
      }
    }

    if (authToken && writes.length > 0) {
      await this.commitWrites(writes, authToken).catch(() => {});
    }

    return this.updateContact(tenantId, contactId, { tags: resolvedNames }, token);
  }

  async listCustomFields(tenantId: string, token?: string): Promise<ContactCustomFieldRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, ContactCustomFieldRecord>();
    for (const cf of this.runtimeCustomFields.values()) {
      if (cf.tenantId === tenantId) merged.set(cf.id, cf);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/contact_custom_fields`, authToken);
      for (const d of docs) {
        const mapped = this.mapCustomField(d);
        merged.set(mapped.id, mapped);
        this.runtimeCustomFields.set(mapped.id, mapped);
      }
    }
    return Array.from(merged.values()).sort(
      (a, b) => a.displayOrder - b.displayOrder || a.createdAt.localeCompare(b.createdAt),
    );
  }

  async createCustomField(
    tenantId: string,
    input: {
      fieldKey: string;
      label: string;
      fieldType: CustomFieldType;
      required: boolean;
      description?: string | null;
      defaultValue?: string | null;
      options: string[];
      displayOrder: number;
    },
    token?: string,
  ): Promise<ContactCustomFieldRecord> {
    const existing = await this.listCustomFields(tenantId, token);
    if (existing.some((f) => f.fieldKey === input.fieldKey)) {
      throw new ConflictError(`Custom field key "${input.fieldKey}" already exists.`, 'CUSTOM_FIELD_EXISTS');
    }

    const fieldId = this.deterministicDocId('cf', tenantId, input.fieldKey);
    const nowIso = new Date().toISOString();
    const record: ContactCustomFieldRecord = {
      id: fieldId,
      tenantId,
      fieldKey: input.fieldKey,
      label: input.label.trim().slice(0, 80),
      fieldType: input.fieldType,
      required: Boolean(input.required),
      description: input.description ?? null,
      defaultValue: input.defaultValue ?? null,
      options: Array.from(new Set(input.options.map((o) => o.trim()).filter(Boolean))).slice(0, 50),
      displayOrder: input.displayOrder ?? 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.runtimeCustomFields.set(fieldId, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/contact_custom_fields/${fieldId}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: tenantId },
                fieldKey: { stringValue: record.fieldKey },
                label: { stringValue: record.label },
                fieldType: { stringValue: record.fieldType },
                required: { booleanValue: record.required },
                description: toOptionalFirestoreString(record.description),
                defaultValue: toOptionalFirestoreString(record.defaultValue),
                options: toFirestoreStringArray(record.options, 50),
                displayOrder: { integerValue: String(record.displayOrder) },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return record;
  }

  async updateCustomField(
    tenantId: string,
    fieldId: string,
    input: {
      label?: string;
      required?: boolean;
      description?: string | null;
      defaultValue?: string | null;
      options?: string[];
      displayOrder?: number;
    },
    token?: string,
  ): Promise<ContactCustomFieldRecord> {
    const all = await this.listCustomFields(tenantId, token);
    const existing = all.find((f) => f.id === fieldId);
    if (!existing) throw new NotFoundError('Custom field not found in this workspace');

    const updated: ContactCustomFieldRecord = {
      ...existing,
      label: input.label !== undefined ? input.label.trim().slice(0, 80) : existing.label,
      required: input.required !== undefined ? input.required : existing.required,
      description: input.description !== undefined ? input.description : existing.description,
      defaultValue: input.defaultValue !== undefined ? input.defaultValue : existing.defaultValue,
      options:
        input.options !== undefined
          ? Array.from(new Set(input.options.map((o) => o.trim()).filter(Boolean))).slice(0, 50)
          : existing.options,
      displayOrder: input.displayOrder !== undefined ? input.displayOrder : existing.displayOrder,
      updatedAt: new Date().toISOString(),
    };
    this.runtimeCustomFields.set(fieldId, updated);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/contact_custom_fields/${fieldId}`,
              fields: {
                label: { stringValue: updated.label },
                required: { booleanValue: updated.required },
                description: toOptionalFirestoreString(updated.description),
                defaultValue: toOptionalFirestoreString(updated.defaultValue),
                options: toFirestoreStringArray(updated.options, 50),
                displayOrder: { integerValue: String(updated.displayOrder) },
              },
            },
            updateMask: {
              fieldPaths: ['label', 'required', 'description', 'defaultValue', 'options', 'displayOrder'],
            },
            currentDocument: { exists: true },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return updated;
  }

  async deleteCustomField(tenantId: string, fieldId: string, token?: string): Promise<void> {
    const all = await this.listCustomFields(tenantId, token);
    const existing = all.find((f) => f.id === fieldId);
    if (!existing) throw new NotFoundError('Custom field not found in this workspace');

    this.runtimeCustomFields.delete(fieldId);
    for (const [k, val] of this.runtimeCustomFieldValues.entries()) {
      if (val.tenantId === tenantId && val.fieldId === fieldId) {
        this.runtimeCustomFieldValues.delete(k);
      }
    }

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.deleteDoc(`tenants/${tenantId}/contact_custom_fields/${fieldId}`, authToken).catch(() => {});
    }
  }

  async listContactCustomFieldValues(
    tenantId: string,
    contactId: string,
    token?: string,
  ): Promise<ContactCustomFieldValueRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, ContactCustomFieldValueRecord>();
    for (const v of this.runtimeCustomFieldValues.values()) {
      if (v.tenantId === tenantId && v.contactId === contactId) {
        merged.set(v.id, v);
      }
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/contact_custom_field_values`, authToken);
      for (const d of docs) {
        const f = d.fields;
        const mapped: ContactCustomFieldValueRecord = {
          id: toStringField(f, 'id'),
          tenantId: toStringField(f, 'tenantId'),
          contactId: toStringField(f, 'contactId'),
          fieldId: toStringField(f, 'fieldId'),
          fieldKey: toStringField(f, 'fieldKey'),
          valueJson: toStringField(f, 'valueJson'),
          createdAt: toStringField(f, 'createdAt'),
          updatedAt: toStringField(f, 'updatedAt'),
        };
        this.runtimeCustomFieldValues.set(mapped.id, mapped);
        if (mapped.contactId === contactId) merged.set(mapped.id, mapped);
      }
    }
    return Array.from(merged.values());
  }

  async upsertContactCustomFieldValues(
    tenantId: string,
    contactId: string,
    values: Array<{ fieldId: string; fieldKey: string; valueJson: string }>,
    token?: string,
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    const authToken = await this.resolveAuthToken(token);
    const writes: unknown[] = [];

    for (const item of values) {
      const valId = this.deterministicDocId('cfv', contactId, item.fieldId);
      const exists = this.runtimeCustomFieldValues.has(valId);
      const rec: ContactCustomFieldValueRecord = {
        id: valId,
        tenantId,
        contactId,
        fieldId: item.fieldId,
        fieldKey: item.fieldKey,
        valueJson: item.valueJson.slice(0, 5000),
        createdAt: exists ? this.runtimeCustomFieldValues.get(valId)!.createdAt : nowIso,
        updatedAt: nowIso,
      };
      this.runtimeCustomFieldValues.set(valId, rec);
      if (authToken) {
        writes.push({
          update: {
            name: `${this.docPrefix}/tenants/${tenantId}/contact_custom_field_values/${valId}`,
            fields: {
              id: { stringValue: rec.id },
              tenantId: { stringValue: tenantId },
              contactId: { stringValue: contactId },
              fieldId: { stringValue: rec.fieldId },
              fieldKey: { stringValue: rec.fieldKey },
              valueJson: { stringValue: rec.valueJson },
            },
          },
          updateTransforms: exists
            ? [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }]
            : [
                { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
              ],
        });
      }
    }

    if (authToken && writes.length > 0) {
      await this.commitWrites(writes, authToken).catch(() => {});
    }
  }

  private static readonly DEFAULT_PIPELINE_STAGES: LeadStatusStageConfig[] = [
    { key: 'NEW', label: 'New', color: '#475569', order: 0, isDefault: true },
    { key: 'CONTACTED', label: 'Contacted', color: '#0369a1', order: 1, isDefault: true },
    { key: 'QUALIFIED', label: 'Qualified', color: '#7c3aed', order: 2, isDefault: true },
    { key: 'CUSTOMER', label: 'Customer', color: '#047857', order: 3, isDefault: true },
    { key: 'LOST', label: 'Lost', color: '#be123c', order: 4, isDefault: true },
  ];

  async getLeadStatusStages(tenantId: string, token?: string): Promise<LeadStatusStageConfig[]> {
    const cached = this.runtimeLeadStages.get(tenantId);
    if (cached && cached.length > 0) {
      return [...cached].sort((a, b) => a.order - b.order);
    }

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const doc = await this.getDoc(`tenants/${tenantId}/lead_status_configs/default`, authToken);
      if (doc) {
        const parsed = safeJsonParse<LeadStatusStageConfig[]>(
          toStringField(doc.fields, 'stagesJson') || '[]',
          [],
        );
        if (parsed.length > 0) {
          this.runtimeLeadStages.set(tenantId, parsed);
          return [...parsed].sort((a, b) => a.order - b.order);
        }
      }
    }

    return [...InMemoryDataStore.DEFAULT_PIPELINE_STAGES];
  }

  async upsertLeadStatusStages(
    tenantId: string,
    stages: LeadStatusStageConfig[],
    token?: string,
  ): Promise<LeadStatusStageConfig[]> {
    const sorted = [...stages].sort((a, b) => a.order - b.order);
    const hadPrevious = this.runtimeLeadStages.has(tenantId);
    this.runtimeLeadStages.set(tenantId, sorted);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const existing = hadPrevious
        ? true
        : Boolean(await this.getDoc(`tenants/${tenantId}/lead_status_configs/default`, authToken));
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/lead_status_configs/default`,
              fields: {
                id: { stringValue: 'default' },
                tenantId: { stringValue: tenantId },
                stagesJson: { stringValue: JSON.stringify(sorted).slice(0, 20000) },
              },
            },
            ...(existing
              ? {
                  updateMask: { fieldPaths: ['stagesJson'] },
                  currentDocument: { exists: true },
                  updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
                }
              : {
                  currentDocument: { exists: false },
                  updateTransforms: [
                    { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                    { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
                  ],
                }),
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return sorted;
  }

  async listSegments(tenantId: string, token?: string): Promise<ContactSegmentRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, ContactSegmentRecord>();
    for (const seg of this.runtimeSegments.values()) {
      if (seg.tenantId === tenantId) merged.set(seg.id, seg);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/contact_segments`, authToken);
      for (const d of docs) {
        const mapped = this.mapSegment(d);
        merged.set(mapped.id, mapped);
        this.runtimeSegments.set(mapped.id, mapped);
      }
    }
    return Array.from(merged.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getSegmentById(
    tenantId: string,
    segmentId: string,
    token?: string,
  ): Promise<ContactSegmentRecord | null> {
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const doc = await this.getDoc(`tenants/${tenantId}/contact_segments/${segmentId}`, authToken);
      if (doc) {
        const mapped = this.mapSegment(doc);
        this.runtimeSegments.set(mapped.id, mapped);
        return mapped;
      }
    }
    const cached = this.runtimeSegments.get(segmentId);
    return cached && cached.tenantId === tenantId ? cached : null;
  }

  async createSegment(
    tenantId: string,
    input: {
      name: string;
      description?: string | null;
      filterRules: SegmentConditionGroup;
      createdBy: string;
    },
    token?: string,
  ): Promise<ContactSegmentRecord> {
    const segmentId = `seg_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const nowIso = new Date().toISOString();
    const record: ContactSegmentRecord = {
      id: segmentId,
      tenantId,
      name: input.name.trim().slice(0, 120),
      description: input.description ?? null,
      filterRules: input.filterRules,
      createdBy: input.createdBy,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.runtimeSegments.set(segmentId, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/contact_segments/${segmentId}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: tenantId },
                name: { stringValue: record.name },
                description: toOptionalFirestoreString(record.description),
                filterRulesJson: {
                  stringValue: JSON.stringify(record.filterRules).slice(0, 50000),
                },
                createdBy: { stringValue: record.createdBy },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return record;
  }

  async updateSegment(
    tenantId: string,
    segmentId: string,
    input: { name?: string; description?: string | null; filterRules?: SegmentConditionGroup },
    token?: string,
  ): Promise<ContactSegmentRecord> {
    const existing = await this.getSegmentById(tenantId, segmentId, token);
    if (!existing) throw new NotFoundError('Segment not found in this workspace');

    const updated: ContactSegmentRecord = {
      ...existing,
      name: input.name !== undefined ? input.name.trim().slice(0, 120) : existing.name,
      description: input.description !== undefined ? input.description : existing.description,
      filterRules: input.filterRules !== undefined ? input.filterRules : existing.filterRules,
      updatedAt: new Date().toISOString(),
    };
    this.runtimeSegments.set(segmentId, updated);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/contact_segments/${segmentId}`,
              fields: {
                name: { stringValue: updated.name },
                description: toOptionalFirestoreString(updated.description),
                filterRulesJson: {
                  stringValue: JSON.stringify(updated.filterRules).slice(0, 50000),
                },
              },
            },
            updateMask: { fieldPaths: ['name', 'description', 'filterRulesJson'] },
            currentDocument: { exists: true },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return updated;
  }

  async deleteSegment(tenantId: string, segmentId: string, token?: string): Promise<void> {
    const existing = await this.getSegmentById(tenantId, segmentId, token);
    if (!existing) throw new NotFoundError('Segment not found in this workspace');
    this.runtimeSegments.delete(segmentId);
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.deleteDoc(`tenants/${tenantId}/contact_segments/${segmentId}`, authToken).catch(() => {});
    }
  }

  async listContactNotes(
    tenantId: string,
    contactId: string,
    token?: string,
  ): Promise<ContactNoteRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, ContactNoteRecord>();
    for (const n of this.runtimeNotes.values()) {
      if (n.tenantId === tenantId && n.contactId === contactId) merged.set(n.id, n);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/contact_notes`, authToken);
      for (const d of docs) {
        const mapped = this.mapContactNote(d);
        this.runtimeNotes.set(mapped.id, mapped);
        if (mapped.contactId === contactId) merged.set(mapped.id, mapped);
      }
    }
    return Array.from(merged.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createContactNote(
    tenantId: string,
    input: { contactId: string; authorId: string; authorName: string; content: string },
    token?: string,
  ): Promise<ContactNoteRecord> {
    const noteId = `nte_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const nowIso = new Date().toISOString();
    const record: ContactNoteRecord = {
      id: noteId,
      tenantId,
      contactId: input.contactId,
      authorId: input.authorId,
      authorName: input.authorName.slice(0, 120),
      content: input.content.trim().slice(0, 2000),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.runtimeNotes.set(noteId, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/contact_notes/${noteId}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: tenantId },
                contactId: { stringValue: record.contactId },
                authorId: { stringValue: record.authorId },
                authorName: { stringValue: record.authorName },
                content: { stringValue: record.content },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return record;
  }

  async listContactActivities(
    tenantId: string,
    contactId: string,
    limit = 100,
    token?: string,
  ): Promise<ContactActivityRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, ContactActivityRecord>();
    for (const a of this.runtimeActivities.values()) {
      if (a.tenantId === tenantId && a.contactId === contactId) merged.set(a.id, a);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/contact_activities`, authToken);
      for (const d of docs) {
        const mapped = this.mapContactActivity(d);
        this.runtimeActivities.set(mapped.id, mapped);
        if (mapped.contactId === contactId) merged.set(mapped.id, mapped);
      }
    }
    return Array.from(merged.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, Math.max(1, limit));
  }

  async recordContactActivity(
    tenantId: string,
    input: {
      contactId: string;
      actorId: string;
      actorType: 'user' | 'automation' | 'webhook' | 'import' | 'system';
      actorName: string;
      activityType: ContactActivityType;
      summary: string;
      metadata?: Record<string, unknown>;
    },
    token?: string,
  ): Promise<ContactActivityRecord> {
    const activityId = `cat_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const nowIso = new Date().toISOString();
    const record: ContactActivityRecord = {
      id: activityId,
      tenantId,
      contactId: input.contactId,
      actorId: input.actorId.slice(0, 128),
      actorType: input.actorType,
      actorName: input.actorName.slice(0, 120),
      activityType: input.activityType,
      summary: input.summary.slice(0, 400),
      metadata: input.metadata ?? {},
      createdAt: nowIso,
    };
    this.runtimeActivities.set(activityId, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/contact_activities/${activityId}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: tenantId },
                contactId: { stringValue: record.contactId },
                actorId: { stringValue: record.actorId },
                actorType: { stringValue: record.actorType },
                actorName: { stringValue: record.actorName },
                activityType: { stringValue: record.activityType },
                summary: { stringValue: record.summary },
                metadataJson: {
                  stringValue: JSON.stringify(record.metadata).slice(0, 10000),
                },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return record;
  }

  async getContactConsent(
    tenantId: string,
    contactId: string,
    token?: string,
  ): Promise<ContactConsentRecord | null> {
    const cached = this.runtimeConsents.get(contactId);
    if (cached && cached.tenantId === tenantId) return cached;

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const doc = await this.getDoc(`tenants/${tenantId}/contact_consents/${contactId}`, authToken);
      if (doc) {
        const mapped = this.mapContactConsent(doc);
        this.runtimeConsents.set(contactId, mapped);
        return mapped;
      }
    }
    return null;
  }

  async upsertContactConsent(
    tenantId: string,
    input: {
      contactId: string;
      optInStatus: ContactOptInStatus;
      optInSource?: string | null;
      optInTimestamp?: string | null;
      optOutTimestamp?: string | null;
      optOutReason?: string | null;
      suppressed?: boolean;
    },
    token?: string,
  ): Promise<ContactConsentRecord> {
    const existing = await this.getContactConsent(tenantId, input.contactId, token);
    const nowIso = new Date().toISOString();
    const record: ContactConsentRecord = {
      id: input.contactId,
      tenantId,
      contactId: input.contactId,
      optInStatus: input.optInStatus,
      optInSource:
        input.optInSource !== undefined ? input.optInSource : existing?.optInSource ?? null,
      optInTimestamp:
        input.optInTimestamp !== undefined
          ? input.optInTimestamp
          : input.optInStatus === 'opted_in'
            ? existing?.optInTimestamp ?? nowIso
            : existing?.optInTimestamp ?? null,
      optOutTimestamp:
        input.optOutTimestamp !== undefined
          ? input.optOutTimestamp
          : input.optInStatus === 'opted_out'
            ? existing?.optOutTimestamp ?? nowIso
            : null,
      optOutReason:
        input.optOutReason !== undefined ? input.optOutReason : existing?.optOutReason ?? null,
      suppressed:
        input.suppressed !== undefined
          ? input.suppressed
          : input.optInStatus === 'opted_out'
            ? true
            : existing?.suppressed ?? false,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };
    this.runtimeConsents.set(input.contactId, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/contact_consents/${input.contactId}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: tenantId },
                contactId: { stringValue: record.contactId },
                optInStatus: { stringValue: record.optInStatus },
                optInSource: toOptionalFirestoreString(record.optInSource),
                optInTimestamp: this.toOptionalFirestoreTimestamp(record.optInTimestamp),
                optOutTimestamp: this.toOptionalFirestoreTimestamp(record.optOutTimestamp),
                optOutReason: toOptionalFirestoreString(record.optOutReason),
                suppressed: { booleanValue: record.suppressed },
              },
            },
            ...(existing
              ? {
                  updateMask: {
                    fieldPaths: [
                      'optInStatus',
                      'optInSource',
                      'optInTimestamp',
                      'optOutTimestamp',
                      'optOutReason',
                      'suppressed',
                    ],
                  },
                  currentDocument: { exists: true },
                  updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
                }
              : {
                  currentDocument: { exists: false },
                  updateTransforms: [
                    { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                    { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
                  ],
                }),
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return record;
  }

  async createContactAssignment(
    tenantId: string,
    input: {
      contactId: string;
      assignedToUserId: string;
      assignedByUserId: string;
      assignedToName: string;
    },
    token?: string,
  ): Promise<ContactAssignmentRecord> {
    const assignmentId = `asg_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const nowIso = new Date().toISOString();
    const record: ContactAssignmentRecord = {
      id: assignmentId,
      tenantId,
      contactId: input.contactId,
      assignedToUserId: input.assignedToUserId,
      assignedByUserId: input.assignedByUserId,
      assignedToName: input.assignedToName.slice(0, 120),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.runtimeAssignments.set(assignmentId, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/contact_assignments/${assignmentId}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: tenantId },
                contactId: { stringValue: record.contactId },
                assignedToUserId: { stringValue: record.assignedToUserId },
                assignedByUserId: { stringValue: record.assignedByUserId },
                assignedToName: { stringValue: record.assignedToName },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return record;
  }

  async listContactAssignments(
    tenantId: string,
    contactId: string,
    token?: string,
  ): Promise<ContactAssignmentRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, ContactAssignmentRecord>();
    for (const a of this.runtimeAssignments.values()) {
      if (a.tenantId === tenantId && a.contactId === contactId) merged.set(a.id, a);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/contact_assignments`, authToken);
      for (const d of docs) {
        const f = d.fields;
        const mapped: ContactAssignmentRecord = {
          id: toStringField(f, 'id'),
          tenantId: toStringField(f, 'tenantId'),
          contactId: toStringField(f, 'contactId'),
          assignedToUserId: toStringField(f, 'assignedToUserId'),
          assignedByUserId: toStringField(f, 'assignedByUserId'),
          assignedToName: toStringField(f, 'assignedToName'),
          createdAt: toStringField(f, 'createdAt'),
          updatedAt: toStringField(f, 'updatedAt'),
        };
        this.runtimeAssignments.set(mapped.id, mapped);
        if (mapped.contactId === contactId) merged.set(mapped.id, mapped);
      }
    }
    return Array.from(merged.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createContactImportJob(
    tenantId: string,
    input: {
      fileName: string;
      duplicateMode: CsvDuplicateMode;
      queueMode: 'bullmq_redis' | 'synchronous_fallback';
      totalRows: number;
      createdBy: string;
    },
    token?: string,
  ): Promise<ContactImportJobRecord> {
    const jobId = `imp_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const nowIso = new Date().toISOString();
    const record: ContactImportJobRecord = {
      id: jobId,
      tenantId,
      fileName: input.fileName.slice(0, 180),
      duplicateMode: input.duplicateMode,
      status: 'pending',
      queueMode: input.queueMode,
      totalRows: Math.max(0, input.totalRows),
      processedRows: 0,
      createdCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      errorSummary: null,
      createdBy: input.createdBy,
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.runtimeImportJobs.set(jobId, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/contact_import_jobs/${jobId}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: tenantId },
                fileName: { stringValue: record.fileName },
                duplicateMode: { stringValue: record.duplicateMode },
                status: { stringValue: record.status },
                queueMode: { stringValue: record.queueMode },
                totalRows: { integerValue: String(record.totalRows) },
                processedRows: { integerValue: '0' },
                createdCount: { integerValue: '0' },
                updatedCount: { integerValue: '0' },
                skippedCount: { integerValue: '0' },
                failedCount: { integerValue: '0' },
                errorSummary: { nullValue: null },
                createdBy: { stringValue: record.createdBy },
                completedAt: { nullValue: null },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return record;
  }

  async updateContactImportJob(
    tenantId: string,
    jobId: string,
    patch: Partial<
      Pick<
        ContactImportJobRecord,
        | 'status'
        | 'processedRows'
        | 'createdCount'
        | 'updatedCount'
        | 'skippedCount'
        | 'failedCount'
        | 'errorSummary'
        | 'completedAt'
      >
    >,
    token?: string,
  ): Promise<ContactImportJobRecord> {
    const existing = await this.getContactImportJobById(tenantId, jobId, token);
    if (!existing) throw new NotFoundError('Import job not found in this workspace');

    const updated: ContactImportJobRecord = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.runtimeImportJobs.set(jobId, updated);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const fields: Record<string, FirestoreValue> = {
        status: { stringValue: updated.status },
        processedRows: { integerValue: String(updated.processedRows) },
        createdCount: { integerValue: String(updated.createdCount) },
        updatedCount: { integerValue: String(updated.updatedCount) },
        skippedCount: { integerValue: String(updated.skippedCount) },
        failedCount: { integerValue: String(updated.failedCount) },
        errorSummary: toOptionalFirestoreString(updated.errorSummary),
        completedAt: this.toOptionalFirestoreTimestamp(updated.completedAt),
      };
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/contact_import_jobs/${jobId}`,
              fields,
            },
            updateMask: { fieldPaths: Object.keys(fields) },
            currentDocument: { exists: true },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return updated;
  }

  async getContactImportJobById(
    tenantId: string,
    jobId: string,
    token?: string,
  ): Promise<ContactImportJobRecord | null> {
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const doc = await this.getDoc(`tenants/${tenantId}/contact_import_jobs/${jobId}`, authToken);
      if (doc) {
        const mapped = this.mapContactImportJob(doc);
        this.runtimeImportJobs.set(jobId, mapped);
        return mapped;
      }
    }
    const cached = this.runtimeImportJobs.get(jobId);
    return cached && cached.tenantId === tenantId ? cached : null;
  }

  async listContactImportJobs(tenantId: string, token?: string): Promise<ContactImportJobRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, ContactImportJobRecord>();
    for (const j of this.runtimeImportJobs.values()) {
      if (j.tenantId === tenantId) merged.set(j.id, j);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/contact_import_jobs`, authToken);
      for (const d of docs) {
        const mapped = this.mapContactImportJob(d);
        merged.set(mapped.id, mapped);
        this.runtimeImportJobs.set(mapped.id, mapped);
      }
    }
    return Array.from(merged.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async recordContactImportRow(
    tenantId: string,
    input: {
      jobId: string;
      rowNumber: number;
      phoneNumber: string | null;
      status: 'created' | 'updated' | 'skipped' | 'failed';
      contactId: string | null;
      errorMessage: string | null;
    },
    token?: string,
  ): Promise<ContactImportRowRecord> {
    const rowId = `imr_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const nowIso = new Date().toISOString();
    const record: ContactImportRowRecord = {
      id: rowId,
      tenantId,
      jobId: input.jobId,
      rowNumber: input.rowNumber,
      phoneNumber: input.phoneNumber,
      status: input.status,
      contactId: input.contactId,
      errorMessage: input.errorMessage,
      createdAt: nowIso,
    };
    this.runtimeImportRows.set(rowId, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/contact_import_rows/${rowId}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: tenantId },
                jobId: { stringValue: record.jobId },
                rowNumber: { integerValue: String(record.rowNumber) },
                phoneNumber: toOptionalFirestoreString(record.phoneNumber),
                status: { stringValue: record.status },
                contactId: toOptionalFirestoreString(record.contactId),
                errorMessage: toOptionalFirestoreString(record.errorMessage),
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        authToken,
      ).catch(() => {});
    }

    return record;
  }

  async listContactImportRows(
    tenantId: string,
    jobId: string,
    token?: string,
  ): Promise<ContactImportRowRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, ContactImportRowRecord>();
    for (const r of this.runtimeImportRows.values()) {
      if (r.tenantId === tenantId && r.jobId === jobId) merged.set(r.id, r);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/contact_import_rows`, authToken);
      for (const d of docs) {
        const mapped = this.mapContactImportRow(d);
        this.runtimeImportRows.set(mapped.id, mapped);
        if (mapped.jobId === jobId) merged.set(mapped.id, mapped);
      }
    }
    return Array.from(merged.values()).sort((a, b) => a.rowNumber - b.rowNumber);
  }

  protected memberships = new Map<string, TenantMembership>();
  private readonly runtimeInvitations = new Map<string, TenantInvitationRecord>();
  private readonly runtimeConversationAssignments = new Map<string, ConversationAssignmentRecord>();
  private readonly runtimeAssignmentHistory = new Map<string, ConversationAssignmentHistoryRecord[]>();
  private readonly runtimeInternalNotes = new Map<string, ConversationInternalNoteRecord>();
  private readonly runtimeHandovers = new Map<string, ConversationHandoverRecord[]>();
  private readonly runtimePresence = new Map<string, AgentPresenceRecord>();
  private readonly runtimeNotifications = new Map<string, AgentNotificationRecord>();
  private readonly runtimeNotificationPreferences = new Map<string, AgentNotificationPreferenceRecord>();
  private readonly runtimeAuditLogs = new Map<string, TeamAuditLogRecord[]>();

  private mapTenantInvitation(doc: FirestoreDocument): TenantInvitationRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      email: toStringField(f, 'email'),
      role: (toStringField(f, 'role') || 'agent') as TeamRole,
      tokenHash: toStringField(f, 'tokenHash'),
      status: (toStringField(f, 'status') || 'pending') as TenantInvitationRecord['status'],
      expiresAt: toStringField(f, 'expiresAt'),
      invitedBy: toStringField(f, 'invitedBy'),
      devInviteUrl: null,
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapConversationAssignment(doc: FirestoreDocument): ConversationAssignmentRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      conversationId: toStringField(f, 'conversationId'),
      agentId: toStringField(f, 'agentId'),
      agentName: toNullableStringField(f, 'agentName'),
      assignedBy: toStringField(f, 'assignedBy'),
      assignmentMode: (toStringField(f, 'assignmentMode') || 'manual') as ConversationAssignmentRecord['assignmentMode'],
      assignedAt: toStringField(f, 'assignedAt'),
    };
  }

  private mapAssignmentHistory(doc: FirestoreDocument): ConversationAssignmentHistoryRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      conversationId: toStringField(f, 'conversationId'),
      previousAgentId: toNullableStringField(f, 'previousAgentId'),
      newAgentId: toNullableStringField(f, 'newAgentId'),
      changedBy: toStringField(f, 'changedBy'),
      reason: toNullableStringField(f, 'reason'),
      createdAt: toStringField(f, 'createdAt'),
    };
  }

  private mapInternalNote(doc: FirestoreDocument): ConversationInternalNoteRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      conversationId: toStringField(f, 'conversationId'),
      authorId: toStringField(f, 'authorId'),
      authorName: toStringField(f, 'authorName'),
      content: toStringField(f, 'content'),
      mentions: toStringArrayField(f, 'mentions'),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapConversationHandover(doc: FirestoreDocument): ConversationHandoverRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      conversationId: toStringField(f, 'conversationId'),
      action: (toStringField(f, 'action') || 'human_takeover') as ConversationHandoverRecord['action'],
      actorId: toStringField(f, 'actorId'),
      actorName: toStringField(f, 'actorName'),
      reason: toNullableStringField(f, 'reason'),
      createdAt: toStringField(f, 'createdAt'),
    };
  }

  private mapAgentPresence(doc: FirestoreDocument): AgentPresenceRecord {
    const f = doc.fields;
    return {
      userId: toStringField(f, 'userId'),
      tenantId: toStringField(f, 'tenantId'),
      status: (toStringField(f, 'status') || 'offline') as AgentPresenceStatus,
      lastHeartbeatAt: toStringField(f, 'lastHeartbeatAt') || toStringField(f, 'updatedAt'),
      assignedCount: Math.max(0, Math.trunc(toNumberField(f, 'assignedCount', 0))),
      openCount: Math.max(0, Math.trunc(toNumberField(f, 'openCount', 0))),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private mapAgentNotification(doc: FirestoreDocument): AgentNotificationRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      tenantId: toStringField(f, 'tenantId'),
      userId: toStringField(f, 'userId'),
      title: toStringField(f, 'title'),
      message: toStringField(f, 'message'),
      category: (toStringField(f, 'category') || 'system') as AgentNotificationRecord['category'],
      referenceId: toNullableStringField(f, 'referenceId'),
      read: toBooleanField(f, 'read', false),
      createdAt: toStringField(f, 'createdAt'),
    };
  }

  private mapAgentNotificationPreference(
    doc: FirestoreDocument | null,
    tenantId: string,
    userId: string,
  ): AgentNotificationPreferenceRecord {
    const f = doc?.fields;
    return {
      userId: toStringField(f, 'userId') || userId,
      tenantId: toStringField(f, 'tenantId') || tenantId,
      emailAlerts: toBooleanField(f, 'emailAlerts', true),
      inAppAlerts: toBooleanField(f, 'inAppAlerts', true),
      mentionAlerts: toBooleanField(f, 'mentionAlerts', true),
      assignmentAlerts: toBooleanField(f, 'assignmentAlerts', true),
      updatedAt: toStringField(f, 'updatedAt') || new Date().toISOString(),
    };
  }

  async createTenantInvitation(
    tenantId: string,
    record: TenantInvitationRecord,
    token?: string,
  ): Promise<TenantInvitationRecord> {
    const normalizedEmail = record.email.trim().toLowerCase();
    const normalizedRecord: TenantInvitationRecord = {
      ...record,
      email: normalizedEmail,
    };
    this.runtimeInvitations.set(normalizedRecord.id, normalizedRecord);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/team_invitations/${normalizedRecord.id}`,
              fields: {
                id: { stringValue: normalizedRecord.id },
                tenantId: { stringValue: tenantId },
                email: { stringValue: normalizedEmail },
                role: { stringValue: normalizedRecord.role },
                tokenHash: { stringValue: normalizedRecord.tokenHash },
                status: { stringValue: normalizedRecord.status },
                expiresAt: { timestampValue: normalizedRecord.expiresAt },
                invitedBy: { stringValue: normalizedRecord.invitedBy },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
          {
            update: {
              name: `${this.docPrefix}/invitation_tokens/${normalizedRecord.tokenHash}`,
              fields: {
                tokenHash: { stringValue: normalizedRecord.tokenHash },
                tenantId: { stringValue: tenantId },
                invitationId: { stringValue: normalizedRecord.id },
                email: { stringValue: normalizedEmail },
                role: { stringValue: normalizedRecord.role },
                status: { stringValue: normalizedRecord.status },
                expiresAt: { timestampValue: normalizedRecord.expiresAt },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        authToken,
      );
    }

    return normalizedRecord;
  }

  async listTenantInvitations(tenantId: string, token?: string): Promise<TenantInvitationRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, TenantInvitationRecord>();
    for (const inv of this.runtimeInvitations.values()) {
      if (inv.tenantId === tenantId) merged.set(inv.id, inv);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/team_invitations`, authToken);
      for (const doc of docs) {
        const mapped = this.mapTenantInvitation(doc);
        const existing = merged.get(mapped.id);
        const preserved: TenantInvitationRecord = {
          ...mapped,
          devInviteUrl: existing?.devInviteUrl ?? null,
        };
        merged.set(mapped.id, preserved);
        this.runtimeInvitations.set(mapped.id, preserved);
      }
    }
    return Array.from(merged.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getTenantInvitationById(
    tenantId: string,
    invitationId: string,
    token?: string,
  ): Promise<TenantInvitationRecord | null> {
    const authToken = await this.resolveAuthToken(token);
    const cached = this.runtimeInvitations.get(invitationId);
    if (authToken) {
      const doc = await this.getDoc(
        `tenants/${tenantId}/team_invitations/${invitationId}`,
        authToken,
      );
      if (doc) {
        const mapped = this.mapTenantInvitation(doc);
        const merged: TenantInvitationRecord = {
          ...mapped,
          devInviteUrl: cached?.devInviteUrl ?? null,
        };
        this.runtimeInvitations.set(invitationId, merged);
        return merged;
      }
    }
    return cached && cached.tenantId === tenantId ? cached : null;
  }

  async findTenantInvitationByHash(
    tokenHash: string,
    token?: string,
  ): Promise<TenantInvitationRecord | null> {
    for (const inv of this.runtimeInvitations.values()) {
      if (inv.tokenHash === tokenHash) return inv;
    }

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const lookupDoc = await this.getDoc(`invitation_tokens/${tokenHash}`, authToken);
      if (lookupDoc) {
        const tenantId = toStringField(lookupDoc.fields, 'tenantId');
        const invitationId = toStringField(lookupDoc.fields, 'invitationId');
        if (tenantId && invitationId) {
          return this.getTenantInvitationById(tenantId, invitationId, authToken);
        }
      }
    }
    return null;
  }

  async updateTenantInvitation(
    tenantId: string,
    invitationId: string,
    patch: Partial<TenantInvitationRecord>,
    token?: string,
  ): Promise<TenantInvitationRecord> {
    const existing = await this.getTenantInvitationById(tenantId, invitationId, token);
    if (!existing) throw new NotFoundError('Invitation not found');
    const updated: TenantInvitationRecord = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.runtimeInvitations.set(invitationId, updated);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const fields: Record<string, FirestoreValue> = {
        status: { stringValue: updated.status },
        role: { stringValue: updated.role },
        tokenHash: { stringValue: updated.tokenHash },
        expiresAt: { timestampValue: updated.expiresAt },
      };

      const writes: unknown[] = [
        {
          update: {
            name: `${this.docPrefix}/tenants/${tenantId}/team_invitations/${invitationId}`,
            fields,
          },
          updateMask: { fieldPaths: Object.keys(fields) },
          currentDocument: { exists: true },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ];

      if (patch.tokenHash && patch.tokenHash !== existing.tokenHash) {
        writes.push({
          update: {
            name: `${this.docPrefix}/invitation_tokens/${patch.tokenHash}`,
            fields: {
              tokenHash: { stringValue: updated.tokenHash },
              tenantId: { stringValue: tenantId },
              invitationId: { stringValue: updated.id },
              email: { stringValue: updated.email.toLowerCase() },
              role: { stringValue: updated.role },
              status: { stringValue: updated.status },
              expiresAt: { timestampValue: updated.expiresAt },
            },
          },
          currentDocument: { exists: false },
          updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
        });
      } else {
        writes.push({
          update: {
            name: `${this.docPrefix}/invitation_tokens/${updated.tokenHash}`,
            fields: {
              status: { stringValue: updated.status },
              role: { stringValue: updated.role },
              expiresAt: { timestampValue: updated.expiresAt },
            },
          },
          updateMask: { fieldPaths: ['status', 'role', 'expiresAt'] },
          currentDocument: { exists: true },
        });
      }

      await this.commitWrites(writes, authToken);

      if (patch.tokenHash && patch.tokenHash !== existing.tokenHash) {
        await this.deleteDoc(`invitation_tokens/${existing.tokenHash}`, authToken).catch(() => {});
      }
    }

    return updated;
  }

  async createOrActivateTenantMembership(
    tenantId: string,
    input: {
      userId: string;
      email: string;
      fullName: string;
      role: TeamRole;
      invitationStatus: string;
      invitationId?: string;
    },
    token?: string,
  ): Promise<TenantMembership> {
    const membershipId = input.userId;
    const now = new Date().toISOString();
    const membership: TenantMembership = {
      id: membershipId,
      tenantId,
      userId: input.userId,
      role: input.role,
      email: input.email,
      fullName: input.fullName,
      invitationStatus: input.invitationStatus as TenantMembership['invitationStatus'],
      ...(input.invitationId ? { invitationId: input.invitationId } : {}),
      joinedAt: now,
      createdAt: now,
    };
    this.memberships.set(`${tenantId}:${input.userId}`, membership);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const existingDoc = await this.getDoc(
        `tenants/${tenantId}/members/${input.userId}`,
        authToken,
      );
      if (existingDoc) {
        const fields: Record<string, FirestoreValue> = {
          role: { stringValue: input.role },
          email: { stringValue: input.email },
          fullName: { stringValue: input.fullName.slice(0, 120) },
          invitationStatus: { stringValue: input.invitationStatus },
        };
        if (input.invitationId) {
          fields.invitationId = { stringValue: input.invitationId };
        }
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${tenantId}/members/${input.userId}`,
                fields,
              },
              updateMask: { fieldPaths: Object.keys(fields) },
              currentDocument: { exists: true },
            },
          ],
          authToken,
        );
      } else {
        const fields: Record<string, FirestoreValue> = {
          id: { stringValue: membershipId },
          tenantId: { stringValue: tenantId },
          userId: { stringValue: input.userId },
          role: { stringValue: input.role },
          email: { stringValue: input.email },
          fullName: { stringValue: input.fullName.slice(0, 120) },
          invitationStatus: { stringValue: input.invitationStatus },
        };
        if (input.invitationId) {
          fields.invitationId = { stringValue: input.invitationId };
        }
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${tenantId}/members/${input.userId}`,
                fields,
              },
              currentDocument: { exists: false },
              updateTransforms: [
                { fieldPath: 'joinedAt', setToServerValue: 'REQUEST_TIME' },
                { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              ],
            },
          ],
          authToken,
        );
      }
      const created = await this.getTenantMembership(tenantId, input.userId, authToken);
      if (created) {
        this.memberships.set(`${tenantId}:${input.userId}`, created);
        return created;
      }
    }

    return membership;
  }

  async updateTenantMemberRole(
    tenantId: string,
    memberId: string,
    role: TeamRole,
    token?: string,
  ): Promise<TenantMembership> {
    const key = `${tenantId}:${memberId}`;
    const existing =
      this.memberships.get(key) ?? (await this.getTenantMembership(tenantId, memberId, token));
    if (!existing) throw new NotFoundError('Team member not found');

    const updated: TenantMembership = { ...existing, role };
    this.memberships.set(key, updated);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/members/${memberId}`,
              fields: {
                role: { stringValue: role },
              },
            },
            updateMask: { fieldPaths: ['role'] },
            currentDocument: { exists: true },
          },
        ],
        authToken,
      );
    }
    return updated;
  }

  async updateTenantMemberStatus(
    tenantId: string,
    memberId: string,
    status: 'active' | 'suspended',
    token?: string,
  ): Promise<TenantMembership> {
    const key = `${tenantId}:${memberId}`;
    const existing =
      this.memberships.get(key) ?? (await this.getTenantMembership(tenantId, memberId, token));
    if (!existing) throw new NotFoundError('Team member not found');

    const invitationStatus: TenantMembership['invitationStatus'] =
      status === 'active' ? 'active' : 'revoked';
    const updated: TenantMembership = { ...existing, invitationStatus };
    this.memberships.set(key, updated);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/members/${memberId}`,
              fields: {
                invitationStatus: { stringValue: invitationStatus },
              },
            },
            updateMask: { fieldPaths: ['invitationStatus'] },
            currentDocument: { exists: true },
          },
        ],
        authToken,
      );
    }
    return updated;
  }

  async removeTenantMember(tenantId: string, memberId: string, token?: string): Promise<void> {
    this.memberships.delete(`${tenantId}:${memberId}`);
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.deleteDoc(`tenants/${tenantId}/members/${memberId}`, authToken);
    }
  }

  async upsertConversationAssignment(
    tenantId: string,
    input: {
      conversationId: string;
      agentId: string | null;
      agentName: string | null;
      assignedBy: string;
      assignmentMode: 'manual' | 'round_robin' | 'least_active';
    },
    token?: string,
  ): Promise<ConversationAssignmentRecord | null> {
    const existingConversation = await this.getConversationById(
      tenantId,
      input.conversationId,
      token,
    );
    const previousAgentId =
      this.runtimeConversationAssignments.get(input.conversationId)?.agentId ||
      existingConversation?.assignedAgentId ||
      null;

    const now = new Date().toISOString();
    const historyId = `ash_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const historyEntry: ConversationAssignmentHistoryRecord = {
      id: historyId,
      tenantId,
      conversationId: input.conversationId,
      previousAgentId: previousAgentId || null,
      newAgentId: input.agentId,
      changedBy: input.assignedBy,
      reason: input.agentId
        ? `Assigned via ${input.assignmentMode.replace(/_/g, ' ')}`
        : 'Unassigned conversation',
      createdAt: now,
    };

    const existingHistory = this.runtimeAssignmentHistory.get(input.conversationId) ?? [];
    this.runtimeAssignmentHistory.set(input.conversationId, [historyEntry, ...existingHistory]);

    const authToken = await this.resolveAuthToken(token);
    let assignmentRecord: ConversationAssignmentRecord | null = null;

    if (input.agentId) {
      assignmentRecord = {
        id: input.conversationId,
        tenantId,
        conversationId: input.conversationId,
        agentId: input.agentId,
        agentName: input.agentName,
        assignedBy: input.assignedBy,
        assignmentMode: input.assignmentMode,
        assignedAt: now,
      };
      this.runtimeConversationAssignments.set(input.conversationId, assignmentRecord);
    } else {
      this.runtimeConversationAssignments.delete(input.conversationId);
    }

    if (existingConversation) {
      await this.updateConversation(
        tenantId,
        input.conversationId,
        {
          assignedAgentId: input.agentId,
          assignedAgentName: input.agentId ? input.agentName : null,
        },
        token,
      ).catch(() => {});
    }

    if (authToken) {
      const writes: unknown[] = [
        {
          update: {
            name: `${this.docPrefix}/tenants/${tenantId}/assignment_history/${historyId}`,
            fields: {
              id: { stringValue: historyEntry.id },
              tenantId: { stringValue: tenantId },
              conversationId: { stringValue: historyEntry.conversationId },
              previousAgentId: toOptionalFirestoreString(historyEntry.previousAgentId),
              newAgentId: toOptionalFirestoreString(historyEntry.newAgentId),
              changedBy: { stringValue: historyEntry.changedBy },
              reason: toOptionalFirestoreString(historyEntry.reason),
            },
          },
          currentDocument: { exists: false },
          updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ];

      if (assignmentRecord) {
        const existingAssignDoc = await this.getDoc(
          `tenants/${tenantId}/conversation_assignments/${input.conversationId}`,
          authToken,
        );
        if (existingAssignDoc) {
          writes.push({
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/conversation_assignments/${input.conversationId}`,
              fields: {
                agentId: { stringValue: assignmentRecord.agentId },
                agentName: toOptionalFirestoreString(assignmentRecord.agentName),
                assignedBy: { stringValue: assignmentRecord.assignedBy },
                assignmentMode: { stringValue: assignmentRecord.assignmentMode },
              },
            },
            updateMask: {
              fieldPaths: ['agentId', 'agentName', 'assignedBy', 'assignmentMode'],
            },
            currentDocument: { exists: true },
            updateTransforms: [{ fieldPath: 'assignedAt', setToServerValue: 'REQUEST_TIME' }],
          });
        } else {
          writes.push({
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/conversation_assignments/${input.conversationId}`,
              fields: {
                id: { stringValue: assignmentRecord.id },
                tenantId: { stringValue: tenantId },
                conversationId: { stringValue: assignmentRecord.conversationId },
                agentId: { stringValue: assignmentRecord.agentId },
                agentName: toOptionalFirestoreString(assignmentRecord.agentName),
                assignedBy: { stringValue: assignmentRecord.assignedBy },
                assignmentMode: { stringValue: assignmentRecord.assignmentMode },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [{ fieldPath: 'assignedAt', setToServerValue: 'REQUEST_TIME' }],
          });
        }
      } else {
        await this.deleteDoc(
          `tenants/${tenantId}/conversation_assignments/${input.conversationId}`,
          authToken,
        ).catch(() => {});
      }

      await this.commitWrites(writes, authToken);
    }

    return assignmentRecord;
  }

  async listConversationAssignmentHistory(
    tenantId: string,
    conversationId: string,
    token?: string,
  ): Promise<ConversationAssignmentHistoryRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, ConversationAssignmentHistoryRecord>();
    for (const item of this.runtimeAssignmentHistory.get(conversationId) ?? []) {
      if (item.tenantId === tenantId) merged.set(item.id, item);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/assignment_history`, authToken);
      const forConversation: ConversationAssignmentHistoryRecord[] = [];
      for (const doc of docs) {
        const mapped = this.mapAssignmentHistory(doc);
        if (mapped.conversationId === conversationId) {
          merged.set(mapped.id, mapped);
          forConversation.push(mapped);
        }
      }
      if (forConversation.length > 0) {
        this.runtimeAssignmentHistory.set(
          conversationId,
          forConversation.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      }
    }
    return Array.from(merged.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createInternalNote(
    tenantId: string,
    input: {
      conversationId: string;
      authorId: string;
      authorName: string;
      content: string;
      mentions: string[];
    },
    token?: string,
  ): Promise<ConversationInternalNoteRecord> {
    const id = `nte_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const now = new Date().toISOString();
    const record: ConversationInternalNoteRecord = {
      id,
      tenantId,
      conversationId: input.conversationId,
      authorId: input.authorId,
      authorName: input.authorName,
      content: input.content,
      mentions: input.mentions,
      createdAt: now,
      updatedAt: now,
    };
    this.runtimeInternalNotes.set(id, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/internal_notes/${id}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: tenantId },
                conversationId: { stringValue: record.conversationId },
                authorId: { stringValue: record.authorId },
                authorName: { stringValue: record.authorName.slice(0, 120) },
                content: { stringValue: record.content.slice(0, 2000) },
                mentions: toFirestoreStringArray(record.mentions, 10),
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
        authToken,
      );
    }

    return record;
  }

  async listInternalNotes(
    tenantId: string,
    conversationId: string,
    token?: string,
  ): Promise<ConversationInternalNoteRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, ConversationInternalNoteRecord>();
    for (const n of this.runtimeInternalNotes.values()) {
      if (n.tenantId === tenantId && n.conversationId === conversationId) merged.set(n.id, n);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/internal_notes`, authToken);
      for (const doc of docs) {
        const mapped = this.mapInternalNote(doc);
        this.runtimeInternalNotes.set(mapped.id, mapped);
        if (mapped.conversationId === conversationId) {
          merged.set(mapped.id, mapped);
        }
      }
    }
    return Array.from(merged.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getInternalNoteById(
    tenantId: string,
    noteId: string,
    token?: string,
  ): Promise<ConversationInternalNoteRecord | null> {
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const doc = await this.getDoc(`tenants/${tenantId}/internal_notes/${noteId}`, authToken);
      if (doc) {
        const mapped = this.mapInternalNote(doc);
        this.runtimeInternalNotes.set(mapped.id, mapped);
        return mapped;
      }
    }
    const n = this.runtimeInternalNotes.get(noteId);
    return n && n.tenantId === tenantId ? n : null;
  }

  async updateInternalNote(
    tenantId: string,
    noteId: string,
    content: string,
    token?: string,
  ): Promise<ConversationInternalNoteRecord> {
    const existing = await this.getInternalNoteById(tenantId, noteId, token);
    if (!existing) throw new NotFoundError('Note not found');
    const updated: ConversationInternalNoteRecord = {
      ...existing,
      content,
      updatedAt: new Date().toISOString(),
    };
    this.runtimeInternalNotes.set(noteId, updated);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/internal_notes/${noteId}`,
              fields: {
                content: { stringValue: content.slice(0, 2000) },
              },
            },
            updateMask: { fieldPaths: ['content'] },
            currentDocument: { exists: true },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        authToken,
      );
    }

    return updated;
  }

  async deleteInternalNote(tenantId: string, noteId: string, token?: string): Promise<void> {
    this.runtimeInternalNotes.delete(noteId);
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.deleteDoc(`tenants/${tenantId}/internal_notes/${noteId}`, authToken);
    }
  }

  async createConversationHandover(
    tenantId: string,
    input: {
      conversationId: string;
      action: 'ai_paused' | 'human_takeover' | 'resume_ai';
      actorId: string;
      actorName: string;
      reason: string | null;
    },
    token?: string,
  ): Promise<ConversationHandoverRecord> {
    const id = `hov_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const record: ConversationHandoverRecord = {
      id,
      tenantId,
      conversationId: input.conversationId,
      action: input.action,
      actorId: input.actorId,
      actorName: input.actorName,
      reason: input.reason,
      createdAt: new Date().toISOString(),
    };
    const list = this.runtimeHandovers.get(input.conversationId) ?? [];
    list.unshift(record);
    this.runtimeHandovers.set(input.conversationId, list);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/conversation_handovers/${id}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: tenantId },
                conversationId: { stringValue: record.conversationId },
                action: { stringValue: record.action },
                actorId: { stringValue: record.actorId },
                actorName: { stringValue: record.actorName.slice(0, 120) },
                reason: toOptionalFirestoreString(record.reason),
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        authToken,
      );
    }

    return record;
  }

  async listConversationHandovers(
    tenantId: string,
    conversationId: string,
    token?: string,
  ): Promise<ConversationHandoverRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, ConversationHandoverRecord>();
    for (const h of this.runtimeHandovers.get(conversationId) ?? []) {
      if (h.tenantId === tenantId) merged.set(h.id, h);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/conversation_handovers`, authToken);
      for (const doc of docs) {
        const mapped = this.mapConversationHandover(doc);
        if (mapped.conversationId === conversationId) {
          merged.set(mapped.id, mapped);
        }
      }
    }
    return Array.from(merged.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async upsertAgentPresence(
    tenantId: string,
    userId: string,
    status: AgentPresenceStatus,
    token?: string,
  ): Promise<AgentPresenceRecord> {
    const now = new Date().toISOString();
    const existing = this.runtimePresence.get(`${tenantId}:${userId}`);
    const record: AgentPresenceRecord = {
      userId,
      tenantId,
      status,
      lastHeartbeatAt: now,
      assignedCount: existing?.assignedCount ?? 0,
      openCount: existing?.openCount ?? 0,
      updatedAt: now,
    };
    this.runtimePresence.set(`${tenantId}:${userId}`, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const existingDoc = await this.getDoc(
        `tenants/${tenantId}/agent_presence/${userId}`,
        authToken,
      );
      if (existingDoc) {
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${tenantId}/agent_presence/${userId}`,
                fields: {
                  status: { stringValue: status },
                  assignedCount: { integerValue: String(record.assignedCount) },
                  openCount: { integerValue: String(record.openCount) },
                },
              },
              updateMask: { fieldPaths: ['status', 'assignedCount', 'openCount'] },
              currentDocument: { exists: true },
              updateTransforms: [
                { fieldPath: 'lastHeartbeatAt', setToServerValue: 'REQUEST_TIME' },
                { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
              ],
            },
          ],
          authToken,
        );
      } else {
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${tenantId}/agent_presence/${userId}`,
                fields: {
                  userId: { stringValue: userId },
                  tenantId: { stringValue: tenantId },
                  status: { stringValue: status },
                  assignedCount: { integerValue: String(record.assignedCount) },
                  openCount: { integerValue: String(record.openCount) },
                },
              },
              currentDocument: { exists: false },
              updateTransforms: [
                { fieldPath: 'lastHeartbeatAt', setToServerValue: 'REQUEST_TIME' },
                { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
              ],
            },
          ],
          authToken,
        );
      }
    }

    return record;
  }

  async listAgentPresence(tenantId: string, token?: string): Promise<AgentPresenceRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, AgentPresenceRecord>();
    for (const p of this.runtimePresence.values()) {
      if (p.tenantId === tenantId) merged.set(p.userId, p);
    }
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/agent_presence`, authToken);
      for (const doc of docs) {
        const mapped = this.mapAgentPresence(doc);
        merged.set(mapped.userId, mapped);
        this.runtimePresence.set(`${tenantId}:${mapped.userId}`, mapped);
      }
    }

    // Recompute live conversation workload counts per agent
    const convPage = await this.listConversations(
      tenantId,
      { page: 1, limit: 500 },
      token ?? '',
    ).catch(() => ({ items: [] as ConversationRecord[] }));

    const assignedCounts = new Map<string, number>();
    const openCounts = new Map<string, number>();
    for (const conv of convPage.items) {
      if (!conv.assignedAgentId) continue;
      assignedCounts.set(
        conv.assignedAgentId,
        (assignedCounts.get(conv.assignedAgentId) ?? 0) + 1,
      );
      if (conv.status === 'open' || conv.status === 'pending') {
        openCounts.set(conv.assignedAgentId, (openCounts.get(conv.assignedAgentId) ?? 0) + 1);
      }
    }

    return Array.from(merged.values()).map((p) => ({
      ...p,
      assignedCount: assignedCounts.get(p.userId) ?? p.assignedCount,
      openCount: openCounts.get(p.userId) ?? p.openCount,
    }));
  }

  async createAgentNotification(
    tenantId: string,
    input: {
      userId: string;
      title: string;
      message: string;
      category: string;
      referenceId?: string | null;
    },
    token?: string,
  ): Promise<AgentNotificationRecord> {
    const id = `not_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const record: AgentNotificationRecord = {
      id,
      tenantId,
      userId: input.userId,
      title: input.title,
      message: input.message,
      category: input.category as AgentNotificationRecord['category'],
      referenceId: input.referenceId ?? null,
      read: false,
      createdAt: new Date().toISOString(),
    };
    this.runtimeNotifications.set(id, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/agent_notifications/${id}`,
              fields: {
                id: { stringValue: record.id },
                tenantId: { stringValue: tenantId },
                userId: { stringValue: record.userId },
                title: { stringValue: record.title.slice(0, 140) },
                message: { stringValue: record.message.slice(0, 400) },
                category: { stringValue: record.category },
                referenceId: toOptionalFirestoreString(record.referenceId),
                read: { booleanValue: false },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        authToken,
      );
    }

    return record;
  }

  async listAgentNotifications(
    tenantId: string,
    userId: string,
    token?: string,
  ): Promise<AgentNotificationRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    const merged = new Map<string, AgentNotificationRecord>();
    for (const n of this.runtimeNotifications.values()) {
      if (n.tenantId === tenantId && n.userId === userId) merged.set(n.id, n);
    }
    if (authToken) {
      const docs = await this.listDocsWhereEqual(
        `tenants/${tenantId}`,
        'agent_notifications',
        'userId',
        userId,
        authToken,
      );
      for (const doc of docs) {
        const mapped = this.mapAgentNotification(doc);
        this.runtimeNotifications.set(mapped.id, mapped);
        if (mapped.userId === userId) {
          merged.set(mapped.id, mapped);
        }
      }
    }
    return Array.from(merged.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async markAgentNotificationRead(
    tenantId: string,
    userId: string,
    notificationId: string,
    token?: string,
  ): Promise<AgentNotificationRecord> {
    const authToken = await this.resolveAuthToken(token);
    let existing = this.runtimeNotifications.get(notificationId);
    if (!existing && authToken) {
      const doc = await this.getDoc(
        `tenants/${tenantId}/agent_notifications/${notificationId}`,
        authToken,
      );
      if (doc) {
        existing = this.mapAgentNotification(doc);
        this.runtimeNotifications.set(notificationId, existing);
      }
    }
    if (!existing || existing.tenantId !== tenantId || existing.userId !== userId) {
      throw new NotFoundError('Notification not found');
    }

    const updated: AgentNotificationRecord = { ...existing, read: true };
    this.runtimeNotifications.set(notificationId, updated);

    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/tenants/${tenantId}/agent_notifications/${notificationId}`,
              fields: {
                read: { booleanValue: true },
              },
            },
            updateMask: { fieldPaths: ['read'] },
            currentDocument: { exists: true },
          },
        ],
        authToken,
      );
    }
    return updated;
  }

  async markAllAgentNotificationsRead(
    tenantId: string,
    userId: string,
    token?: string,
  ): Promise<void> {
    const items = await this.listAgentNotifications(tenantId, userId, token);
    const unreadIds: string[] = [];
    for (const item of items) {
      if (!item.read) {
        this.runtimeNotifications.set(item.id, { ...item, read: true });
        unreadIds.push(item.id);
      }
    }

    const authToken = await this.resolveAuthToken(token);
    if (authToken && unreadIds.length > 0) {
      const writes = unreadIds.slice(0, 100).map((id) => ({
        update: {
          name: `${this.docPrefix}/tenants/${tenantId}/agent_notifications/${id}`,
          fields: {
            read: { booleanValue: true },
          },
        },
        updateMask: { fieldPaths: ['read'] },
        currentDocument: { exists: true },
      }));
      await this.commitWrites(writes, authToken);
    }
  }

  async getAgentNotificationPreferences(
    tenantId: string,
    userId: string,
    token?: string,
  ): Promise<AgentNotificationPreferenceRecord> {
    const key = `${tenantId}:${userId}`;
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const doc = await this.getDoc(
        `tenants/${tenantId}/agent_notification_preferences/${userId}`,
        authToken,
      );
      if (doc) {
        const mapped = this.mapAgentNotificationPreference(doc, tenantId, userId);
        this.runtimeNotificationPreferences.set(key, mapped);
        return mapped;
      }
    }
    const existing = this.runtimeNotificationPreferences.get(key);
    if (existing) return existing;

    const defaults: AgentNotificationPreferenceRecord = {
      userId,
      tenantId,
      emailAlerts: true,
      inAppAlerts: true,
      mentionAlerts: true,
      assignmentAlerts: true,
      updatedAt: new Date().toISOString(),
    };
    this.runtimeNotificationPreferences.set(key, defaults);
    return defaults;
  }

  async upsertAgentNotificationPreferences(
    tenantId: string,
    userId: string,
    patch: Partial<
      Pick<
        AgentNotificationPreferenceRecord,
        'emailAlerts' | 'inAppAlerts' | 'mentionAlerts' | 'assignmentAlerts'
      >
    >,
    token?: string,
  ): Promise<AgentNotificationPreferenceRecord> {
    const current = await this.getAgentNotificationPreferences(tenantId, userId, token);
    const updated: AgentNotificationPreferenceRecord = {
      userId,
      tenantId,
      emailAlerts: patch.emailAlerts ?? current.emailAlerts,
      inAppAlerts: patch.inAppAlerts ?? current.inAppAlerts,
      mentionAlerts: patch.mentionAlerts ?? current.mentionAlerts,
      assignmentAlerts: patch.assignmentAlerts ?? current.assignmentAlerts,
      updatedAt: new Date().toISOString(),
    };
    this.runtimeNotificationPreferences.set(`${tenantId}:${userId}`, updated);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const existingDoc = await this.getDoc(
        `tenants/${tenantId}/agent_notification_preferences/${userId}`,
        authToken,
      );
      if (existingDoc) {
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${tenantId}/agent_notification_preferences/${userId}`,
                fields: {
                  emailAlerts: { booleanValue: updated.emailAlerts },
                  inAppAlerts: { booleanValue: updated.inAppAlerts },
                  mentionAlerts: { booleanValue: updated.mentionAlerts },
                  assignmentAlerts: { booleanValue: updated.assignmentAlerts },
                },
              },
              updateMask: {
                fieldPaths: ['emailAlerts', 'inAppAlerts', 'mentionAlerts', 'assignmentAlerts'],
              },
              currentDocument: { exists: true },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
          authToken,
        );
      } else {
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${tenantId}/agent_notification_preferences/${userId}`,
                fields: {
                  userId: { stringValue: userId },
                  tenantId: { stringValue: tenantId },
                  emailAlerts: { booleanValue: updated.emailAlerts },
                  inAppAlerts: { booleanValue: updated.inAppAlerts },
                  mentionAlerts: { booleanValue: updated.mentionAlerts },
                  assignmentAlerts: { booleanValue: updated.assignmentAlerts },
                },
              },
              currentDocument: { exists: false },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
          authToken,
        );
      }
    }

    return updated;
  }

  async getTeamAnalytics(
    tenantId: string,
    query: { startDate?: string; endDate?: string; agentId?: string },
    token?: string,
  ): Promise<TeamAnalyticsSummary> {
    const authToken = await this.resolveAuthToken(token);
    const [membersPage, convPage] = await Promise.all([
      this.listTenantMembers(tenantId, 1, 200, token),
      this.listConversations(tenantId, { page: 1, limit: 1000 }, token ?? ''),
    ]);

    const startMs = query.startDate ? Date.parse(query.startDate) : NaN;
    const endMs = query.endDate ? Date.parse(query.endDate) : NaN;
    const inRange = (iso: string): boolean => {
      const ms = Date.parse(iso);
      if (Number.isNaN(ms)) return true;
      if (!Number.isNaN(startMs) && ms < startMs) return false;
      if (!Number.isNaN(endMs) && ms > endMs) return false;
      return true;
    };

    const allConvs = convPage.items.filter((c) => {
      if (!inRange(c.createdAt)) return false;
      if (query.agentId && c.assignedAgentId !== query.agentId) return false;
      return true;
    });

    const filteredConvIds = new Set(allConvs.map((c) => c.id));

    // Load messages for real incoming/outgoing volume and first-response metrics
    const allMessages = new Map<string, ConversationMessageRecord>();
    for (const msg of this.runtimeMessages.values()) {
      if (msg.tenantId === tenantId) allMessages.set(msg.id, msg);
    }
    if (authToken) {
      const msgDocs = await this.listDocs(`tenants/${tenantId}/conversation_messages`, authToken);
      for (const doc of msgDocs) {
        const mapped = this.mapConversationMessage(doc);
        allMessages.set(mapped.id, mapped);
        this.runtimeMessages.set(mapped.id, mapped);
      }
    }

    const messagesByConv = new Map<string, ConversationMessageRecord[]>();
    let incoming = 0;
    let outgoing = 0;
    for (const msg of allMessages.values()) {
      if (query.agentId && !filteredConvIds.has(msg.conversationId)) continue;
      if (!inRange(msg.createdAt)) continue;
      if (msg.direction === 'inbound') incoming += 1;
      if (msg.direction === 'outbound') outgoing += 1;

      const list = messagesByConv.get(msg.conversationId) ?? [];
      list.push(msg);
      messagesByConv.set(msg.conversationId, list);
    }

    const firstResponseDurationsMin: number[] = [];
    const resolutionDurationsMin: number[] = [];

    for (const conv of allConvs) {
      const turns = (messagesByConv.get(conv.id) ?? []).sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt),
      );
      const firstInbound = turns.find((m) => m.direction === 'inbound');
      if (firstInbound) {
        const firstInboundMs = Date.parse(firstInbound.createdAt);
        const firstOutbound = turns.find(
          (m) => m.direction === 'outbound' && Date.parse(m.createdAt) >= firstInboundMs,
        );
        if (firstOutbound) {
          const diffMin = (Date.parse(firstOutbound.createdAt) - firstInboundMs) / 60000;
          if (Number.isFinite(diffMin) && diffMin >= 0) {
            firstResponseDurationsMin.push(diffMin);
          }
        }
      }

      if (conv.status === 'resolved' || conv.status === 'closed') {
        const start = Date.parse(conv.createdAt);
        const end = Date.parse(conv.updatedAt);
        if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
          resolutionDurationsMin.push((end - start) / 60000);
        }
      }
    }

    const avgFirstResponseMinutes =
      firstResponseDurationsMin.length > 0
        ? Number(
            (
              firstResponseDurationsMin.reduce((sum, v) => sum + v, 0) /
              firstResponseDurationsMin.length
            ).toFixed(1),
          )
        : 0;

    const avgResolutionMinutes =
      resolutionDurationsMin.length > 0
        ? Number(
            (
              resolutionDurationsMin.reduce((sum, v) => sum + v, 0) /
              resolutionDurationsMin.length
            ).toFixed(1),
          )
        : 0;

    const members = membersPage.items.filter(
      (m) => !query.agentId || m.userId === query.agentId,
    );
    const workloadByAgent = members.map((m) => {
      const agentConvs = allConvs.filter((c) => c.assignedAgentId === m.userId);
      return {
        agentId: m.userId,
        name: m.fullName,
        assignedCount: agentConvs.filter(
          (c) => c.status === 'open' || c.status === 'pending',
        ).length,
        resolvedCount: agentConvs.filter(
          (c) => c.status === 'resolved' || c.status === 'closed',
        ).length,
      };
    });

    const openConversations = allConvs.filter((c) => c.status === 'open').length;
    const pendingConversations = allConvs.filter((c) => c.status === 'pending').length;
    const resolvedConversations = allConvs.filter((c) => c.status === 'resolved').length;
    const closedConversations = allConvs.filter((c) => c.status === 'closed').length;

    return {
      totalConversations: allConvs.length,
      openConversations,
      pendingConversations,
      resolvedConversations,
      closedConversations,
      conversationsAssigned: allConvs.filter((c) => Boolean(c.assignedAgentId)).length,
      conversationsResolved: resolvedConversations + closedConversations,
      aiHandledCount: allConvs.filter((c) => c.handlingMode === 'AI_ACTIVE').length,
      humanTakeoverCount: allConvs.filter(
        (c) => c.handlingMode === 'HUMAN_HANDLING' || c.handlingMode === 'AI_PAUSED',
      ).length,
      avgFirstResponseMinutes,
      avgResolutionMinutes,
      workloadByAgent,
      messageVolume: { incoming, outgoing },
    };
  }

  // =========================================================================
  // Platform Super Admin DataStore Operations
  // =========================================================================

  private readonly runtimePlatformAdmins = new Map<string, PlatformAdminRecord>();
  private runtimePlatformSettings: PlatformSettingsRecord | null = null;
  private cachedPlatformSettings: { value: PlatformSettingsRecord; expiresAtMs: number } | null = null;
  private readonly runtimePlatformAuditLogs = new Map<string, PlatformAuditLogRecord>();

  private async listDocsPaged(
    relativePath: string,
    token?: string,
    maxPages = 10,
  ): Promise<FirestoreDocument[]> {
    const authToken = await this.resolveAuthToken(token);
    if (!authToken) {
      return [];
    }

    const all: FirestoreDocument[] = [];
    let pageToken = '';

    for (let page = 0; page < maxPages; page += 1) {
      const params = new URLSearchParams({ pageSize: '100' });
      if (pageToken) {
        params.set('pageToken', pageToken);
      }

      const res = await fetch(`${this.baseUrl}/${relativePath}?${params.toString()}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });

      if (res.status === 404) {
        break;
      }

      if (!res.ok) {
        if (res.status === 403) {
          const detail = await this.readSafeFirestoreError(res);
          const collectionName = relativePath.split('/').filter(Boolean).pop() || 'collection';
          console.warn(`[Firestore] 403 ${detail} listing "${relativePath}"`);
          throw new AppError(
            403,
            'FIRESTORE_PERMISSION_DENIED',
            `Access denied to collection "${collectionName}" (${detail})`,
          );
        }
        throw new AppError(502, 'DATASTORE_ERROR', `Failed to list datastore (${res.status})`);
      }

      const json = (await res.json()) as {
        documents?: FirestoreDocument[];
        nextPageToken?: string;
      };
      if (Array.isArray(json.documents)) {
        all.push(...json.documents);
      }
      if (!json.nextPageToken) {
        break;
      }
      pageToken = json.nextPageToken;
    }

    return all;
  }

  private mapPlatformAdmin(doc: FirestoreDocument): PlatformAdminRecord {
    const f = doc.fields;
    return {
      id: toStringField(f, 'id'),
      email: toStringField(f, 'email').toLowerCase(),
      uid: toNullableStringField(f, 'uid'),
      source: 'database',
      addedByEmail: toStringField(f, 'addedByEmail') || 'system',
      createdAt: toStringField(f, 'createdAt'),
    };
  }

  private mapPlatformSettings(doc: FirestoreDocument | null): PlatformSettingsRecord {
    if (!doc) {
      return {
        id: 'global',
        allowNewSignups: true,
        maintenanceMode: false,
        defaultPlan: 'free',
        announcementBanner: '',
        updatedBy: 'system',
        updatedAt: new Date().toISOString(),
      };
    }
    const f = doc.fields;
    const rawPlan = toStringField(f, 'defaultPlan');
    const defaultPlan: SubscriptionPlan =
      rawPlan === 'pro' || rawPlan === 'enterprise' ? rawPlan : 'free';
    return {
      id: toStringField(f, 'id') || 'global',
      allowNewSignups: toBooleanField(f, 'allowNewSignups', true),
      maintenanceMode: toBooleanField(f, 'maintenanceMode', false),
      defaultPlan,
      announcementBanner: toStringField(f, 'announcementBanner'),
      updatedBy: toStringField(f, 'updatedBy') || 'system',
      updatedAt: toStringField(f, 'updatedAt') || new Date().toISOString(),
    };
  }

  private mapPlatformAuditLog(doc: FirestoreDocument): PlatformAuditLogRecord {
    const f = doc.fields;
    const rawTargetType = toStringField(f, 'targetType');
    const targetType: PlatformAuditLogRecord['targetType'] =
      rawTargetType === 'user' || rawTargetType === 'settings' || rawTargetType === 'admin'
        ? rawTargetType
        : 'tenant';
    return {
      id: toStringField(f, 'id'),
      actorUid: toStringField(f, 'actorUid'),
      actorEmail: toStringField(f, 'actorEmail'),
      action: toStringField(f, 'action'),
      targetType,
      targetId: toStringField(f, 'targetId'),
      summary: toStringField(f, 'summary'),
      createdAt: toStringField(f, 'createdAt'),
    };
  }

  async isPlatformAdmin(email: string, uid?: string, token?: string): Promise<boolean> {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) return false;

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      if (uid && uid.trim()) {
        try {
          const direct = await this.getDoc(`platform_admins/${uid.trim()}`, token);
          if (direct) return true;
        } catch {
          // Non-admin callers may get 403 reading platform_admins; return false gracefully
          return false;
        }
      }

      try {
        const docs = await this.listDocsPaged('platform_admins', token, 5);
        return docs.some((d) => toStringField(d.fields, 'email').trim().toLowerCase() === normalizedEmail);
      } catch {
        return false;
      }
    }

    for (const record of this.runtimePlatformAdmins.values()) {
      if ((uid && record.uid === uid) || record.email.toLowerCase() === normalizedEmail) {
        return true;
      }
    }
    return false;
  }

  async listPlatformAdmins(token?: string): Promise<PlatformAdminRecord[]> {
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const docs = await this.listDocsPaged('platform_admins', token, 5);
      return docs
        .map((d) => this.mapPlatformAdmin(d))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return Array.from(this.runtimePlatformAdmins.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
  }

  async addPlatformAdmin(
    input: { email: string; addedByEmail: string },
    token?: string,
  ): Promise<PlatformAdminRecord> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existingAdmins = await this.listPlatformAdmins(token);
    if (existingAdmins.some((a) => a.email.toLowerCase() === normalizedEmail)) {
      throw new ConflictError('This email already has platform Super Admin access');
    }

    let matchedUid: string | null = null;
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const userDocs = await this.listDocsPaged('users', token, 10);
      const matchedDoc = userDocs.find(
        (d) => toStringField(d.fields, 'email').trim().toLowerCase() === normalizedEmail,
      );
      if (matchedDoc) {
        matchedUid = toStringField(matchedDoc.fields, 'id') || toStringField(matchedDoc.fields, 'firebaseUid') || null;
      }
    }

    const adminId = matchedUid || this.deterministicDocId('pa', normalizedEmail);
    const now = new Date().toISOString();
    const record: PlatformAdminRecord = {
      id: adminId,
      email: normalizedEmail,
      uid: matchedUid,
      source: 'database',
      addedByEmail: input.addedByEmail.trim().toLowerCase(),
      createdAt: now,
    };

    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/platform_admins/${adminId}`,
              fields: {
                id: { stringValue: record.id },
                email: { stringValue: record.email },
                uid: record.uid ? { stringValue: record.uid } : { nullValue: null },
                addedByEmail: { stringValue: record.addedByEmail },
              },
            },
            updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        token,
      );
      const saved = await this.getDoc(`platform_admins/${adminId}`, token);
      return saved ? this.mapPlatformAdmin(saved) : record;
    }

    this.runtimePlatformAdmins.set(adminId, record);
    return record;
  }

  async removePlatformAdmin(adminId: string, token?: string): Promise<void> {
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.deleteDoc(`platform_admins/${adminId}`, token);
    }
    this.runtimePlatformAdmins.delete(adminId);
  }

  async getPlatformSettings(token?: string): Promise<PlatformSettingsRecord> {
    if (this.cachedPlatformSettings && this.cachedPlatformSettings.expiresAtMs > Date.now()) {
      return this.cachedPlatformSettings.value;
    }
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const doc = await this.getDoc('platform_settings/global', token);
      const mapped = this.mapPlatformSettings(doc);
      this.cachedPlatformSettings = { value: mapped, expiresAtMs: Date.now() + 15_000 };
      return mapped;
    }
    if (this.runtimePlatformSettings) {
      return this.runtimePlatformSettings;
    }
    return this.mapPlatformSettings(null);
  }

  async updatePlatformSettings(
    patch: Partial<
      Pick<
        PlatformSettingsRecord,
        'allowNewSignups' | 'maintenanceMode' | 'defaultPlan' | 'announcementBanner'
      >
    >,
    updatedBy: string,
    token?: string,
  ): Promise<PlatformSettingsRecord> {
    const current = await this.getPlatformSettings(token);
    const next: PlatformSettingsRecord = {
      id: 'global',
      allowNewSignups:
        patch.allowNewSignups !== undefined ? patch.allowNewSignups : current.allowNewSignups,
      maintenanceMode:
        patch.maintenanceMode !== undefined ? patch.maintenanceMode : current.maintenanceMode,
      defaultPlan: patch.defaultPlan ?? current.defaultPlan,
      announcementBanner:
        patch.announcementBanner !== undefined
          ? patch.announcementBanner.trim().slice(0, 300)
          : current.announcementBanner,
      updatedBy: updatedBy.trim().slice(0, 320) || 'system',
      updatedAt: new Date().toISOString(),
    };

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/platform_settings/global`,
              fields: {
                id: { stringValue: 'global' },
                allowNewSignups: { booleanValue: next.allowNewSignups },
                maintenanceMode: { booleanValue: next.maintenanceMode },
                defaultPlan: { stringValue: next.defaultPlan },
                announcementBanner: { stringValue: next.announcementBanner },
                updatedBy: { stringValue: next.updatedBy },
              },
            },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        token,
      );
      const saved = await this.getDoc('platform_settings/global', token);
      const mapped = this.mapPlatformSettings(saved);
      this.cachedPlatformSettings = { value: mapped, expiresAtMs: Date.now() + 15_000 };
      return mapped;
    }

    this.runtimePlatformSettings = next;
    this.cachedPlatformSettings = { value: next, expiresAtMs: Date.now() + 15_000 };
    return next;
  }

  async recordPlatformAuditLog(
    input: {
      actorUid: string;
      actorEmail: string;
      action: string;
      targetType: 'tenant' | 'user' | 'settings' | 'admin';
      targetId: string;
      summary: string;
    },
    token?: string,
  ): Promise<PlatformAuditLogRecord> {
    const id = `pal_${crypto.randomBytes(10).toString('hex')}`;
    const record: PlatformAuditLogRecord = {
      id,
      actorUid: input.actorUid,
      actorEmail: input.actorEmail.trim().slice(0, 320),
      action: input.action.trim().slice(0, 80),
      targetType: input.targetType,
      targetId: input.targetId.trim().slice(0, 128),
      summary: input.summary.trim().slice(0, 300),
      createdAt: new Date().toISOString(),
    };

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      await this.commitWrites(
        [
          {
            update: {
              name: `${this.docPrefix}/platform_audit_logs/${id}`,
              fields: {
                id: { stringValue: record.id },
                actorUid: { stringValue: record.actorUid },
                actorEmail: { stringValue: record.actorEmail },
                action: { stringValue: record.action },
                targetType: { stringValue: record.targetType },
                targetId: { stringValue: record.targetId },
                summary: { stringValue: record.summary },
              },
            },
            updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        token,
      );
      return record;
    }

    this.runtimePlatformAuditLogs.set(id, record);
    return record;
  }

  async listPlatformAuditLogs(limit = 50, token?: string): Promise<PlatformAuditLogRecord[]> {
    const safeLimit = Math.min(Math.max(limit, 1), 200);
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const docs = await this.listDocsPaged('platform_audit_logs', token, 5);
      return docs
        .map((d) => this.mapPlatformAuditLog(d))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, safeLimit);
    }
    return Array.from(this.runtimePlatformAuditLogs.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, safeLimit);
  }

  async listAllTenantsForAdmin(
    query: { search?: string; status?: string; plan?: string } = {},
    token?: string,
  ): Promise<AdminTenantListItem[]> {
    const authToken = await this.resolveAuthToken(token);
    if (!authToken) {
      return [];
    }

    const [tenantDocs, userDocs] = await Promise.all([
      this.listDocsPaged('tenants', token, 10),
      this.listDocsPaged('users', token, 10),
    ]);

    const userById = new Map<string, UserProfile>();
    for (const uDoc of userDocs) {
      const mapped = this.mapUser(uDoc);
      userById.set(mapped.id, mapped);
      if (mapped.firebaseUid) {
        userById.set(mapped.firebaseUid, mapped);
      }
    }

    const searchLower = query.search?.trim().toLowerCase() || '';

    return tenantDocs
      .map((tDoc) => {
        const tenant = this.mapTenant(tDoc);
        const owner = userById.get(tenant.ownerId);
        return {
          ...tenant,
          ownerEmail: owner?.email ?? null,
          ownerName: owner?.fullName ?? null,
        };
      })
      .filter((item) => {
        if (query.status && item.status !== query.status) return false;
        if (query.plan && item.subscriptionPlan !== query.plan) return false;
        if (searchLower) {
          const hay = [
            item.name,
            item.businessName ?? '',
            item.slug,
            item.ownerEmail ?? '',
            item.ownerName ?? '',
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async adminUpdateTenant(
    tenantId: string,
    patch: { status?: TenantStatus; subscriptionPlan?: SubscriptionPlan },
    token?: string,
  ): Promise<TenantWorkspace> {
    const existing = await this.getTenantById(tenantId, token ?? '');
    if (!existing) {
      throw new NotFoundError('Workspace not found');
    }

    const fields: Record<string, FirestoreValue> = {};
    const fieldPaths: string[] = [];

    if (patch.status) {
      fields.status = { stringValue: patch.status };
      fieldPaths.push('status');
    }
    if (patch.subscriptionPlan) {
      fields.subscriptionPlan = { stringValue: patch.subscriptionPlan };
      fieldPaths.push('subscriptionPlan');
    }

    if (fieldPaths.length === 0) {
      return existing;
    }

    await this.commitWrites(
      [
        {
          update: {
            name: `${this.docPrefix}/tenants/${tenantId}`,
            fields,
          },
          updateMask: { fieldPaths },
          currentDocument: { exists: true },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ],
      token,
    );

    const updated = await this.getTenantById(tenantId, token ?? '');
    if (!updated) {
      throw new NotFoundError('Workspace not found after update');
    }
    return updated;
  }

  async listAllUsersForAdmin(
    query: { search?: string; status?: string } = {},
    token?: string,
  ): Promise<AdminUserListItem[]> {
    const authToken = await this.resolveAuthToken(token);
    if (!authToken) {
      return [];
    }

    const [userDocs, tenantDocs] = await Promise.all([
      this.listDocsPaged('users', token, 10),
      this.listDocsPaged('tenants', token, 10),
    ]);

    const tenantById = new Map<string, TenantWorkspace>();
    for (const tDoc of tenantDocs) {
      const mapped = this.mapTenant(tDoc);
      tenantById.set(mapped.id, mapped);
    }

    const searchLower = query.search?.trim().toLowerCase() || '';

    return userDocs
      .map((uDoc) => {
        const user = this.mapUser(uDoc);
        const ws = user.defaultTenantId ? tenantById.get(user.defaultTenantId) : undefined;
        return {
          ...user,
          workspaceName: ws?.name ?? null,
          workspaceStatus: ws?.status ?? null,
        };
      })
      .filter((item) => {
        if (query.status && item.status !== query.status) return false;
        if (searchLower) {
          const hay = [item.fullName, item.email, item.workspaceName ?? '']
            .join(' ')
            .toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async adminUpdateUser(
    userId: string,
    patch: { status?: UserStatus },
    token?: string,
  ): Promise<UserProfile> {
    const existing = await this.getUserByUid(userId, token ?? '');
    if (!existing) {
      throw new NotFoundError('User not found');
    }

    if (!patch.status) {
      return existing;
    }

    await this.commitWrites(
      [
        {
          update: {
            name: `${this.docPrefix}/users/${userId}`,
            fields: {
              status: { stringValue: patch.status },
            },
          },
          updateMask: { fieldPaths: ['status'] },
          currentDocument: { exists: true },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ],
      token,
    );

    const updated = await this.getUserByUid(userId, token ?? '');
    if (!updated) {
      throw new NotFoundError('User not found after update');
    }
    return updated;
  }

  // =========================================================================
  // Payoza (USD Wallet) Billing Orders
  // =========================================================================

  private mapBillingOrder(doc: FirestoreDocument): BillingOrderRecord {
    const f = doc.fields ?? {};
    const id = toStringField(f, 'id') || (doc.name?.split('/').pop() ?? '');
    const planRaw = toStringField(f, 'planId');
    const planId: PaidSubscriptionPlan = planRaw === 'enterprise' ? 'enterprise' : 'pro';
    const statusRaw = (toStringField(f, 'status') || 'awaiting_otp') as BillingOrderStatus;
    return {
      id,
      tenantId: toStringField(f, 'tenantId'),
      userId: toStringField(f, 'userId'),
      customerEmail: toStringField(f, 'customerEmail'),
      planId,
      serviceName: toStringField(f, 'serviceName'),
      amountUsd: toStringField(f, 'amountUsd'),
      amountMinor: Math.max(0, Math.trunc(toNumberField(f, 'amountMinor', 0))),
      currency: 'USD',
      provider: 'payoza',
      payozaRequestId: toStringField(f, 'payozaRequestId'),
      status: statusRaw,
      otpExpiresAtUtc: toNullableStringField(f, 'otpExpiresAtUtc'),
      expiresAtUtc: toNullableStringField(f, 'expiresAtUtc'),
      paymentId: toNullableStringField(f, 'paymentId'),
      transactionId: toNullableStringField(f, 'transactionId'),
      receiptNumber: toNullableStringField(f, 'receiptNumber'),
      webhookStatus: toNullableStringField(f, 'webhookStatus'),
      lastError: toNullableStringField(f, 'lastError'),
      settledAt: toNullableStringField(f, 'settledAt'),
      createdAt: toStringField(f, 'createdAt'),
      updatedAt: toStringField(f, 'updatedAt'),
    };
  }

  private billingOrderToFields(record: BillingOrderRecord): Record<string, FirestoreValue> {
    return {
      id: { stringValue: record.id },
      tenantId: { stringValue: record.tenantId },
      userId: { stringValue: record.userId },
      customerEmail: { stringValue: record.customerEmail },
      planId: { stringValue: record.planId },
      serviceName: { stringValue: record.serviceName },
      amountUsd: { stringValue: record.amountUsd },
      amountMinor: { integerValue: String(record.amountMinor) },
      currency: { stringValue: 'USD' },
      provider: { stringValue: 'payoza' },
      payozaRequestId: { stringValue: record.payozaRequestId },
      status: { stringValue: record.status },
      otpExpiresAtUtc: this.toOptionalFirestoreTimestamp(record.otpExpiresAtUtc),
      expiresAtUtc: this.toOptionalFirestoreTimestamp(record.expiresAtUtc),
      paymentId: record.paymentId ? { stringValue: record.paymentId } : { nullValue: null },
      transactionId: record.transactionId
        ? { stringValue: record.transactionId }
        : { nullValue: null },
      receiptNumber: record.receiptNumber
        ? { stringValue: record.receiptNumber }
        : { nullValue: null },
      webhookStatus: record.webhookStatus
        ? { stringValue: record.webhookStatus }
        : { nullValue: null },
      lastError: record.lastError ? { stringValue: record.lastError } : { nullValue: null },
      settledAt: this.toOptionalFirestoreTimestamp(record.settledAt),
      createdAt: { timestampValue: record.createdAt },
      updatedAt: { timestampValue: record.updatedAt },
    };
  }

  async createBillingOrder(
    input: {
      id: string;
      tenantId: string;
      userId: string;
      customerEmail: string;
      planId: PaidSubscriptionPlan;
      serviceName: string;
      amountUsd: string;
      amountMinor: number;
      currency: 'USD';
      provider: 'payoza';
      payozaRequestId: string;
      status: BillingOrderStatus;
      otpExpiresAtUtc: string | null;
      expiresAtUtc: string | null;
    },
    token?: string,
  ): Promise<BillingOrderRecord> {
    const nowIso = new Date().toISOString();
    const record: BillingOrderRecord = {
      ...input,
      paymentId: null,
      transactionId: null,
      receiptNumber: null,
      webhookStatus: null,
      lastError: null,
      settledAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.runtimeBillingOrders.set(record.id, record);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      try {
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${record.tenantId}/billing_orders/${record.id}`,
                fields: this.billingOrderToFields(record),
              },
              currentDocument: { exists: false },
              updateTransforms: [
                { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
              ],
            },
          ],
          authToken,
        );
      } catch {
        // Regular tenant tokens cannot tamper with server-managed billing_orders when no service account is configured
      }
    }

    return record;
  }

  async getBillingOrderById(
    tenantId: string,
    orderId: string,
    token?: string,
  ): Promise<BillingOrderRecord | null> {
    const cached = this.runtimeBillingOrders.get(orderId);
    if (cached && cached.tenantId === tenantId) {
      return cached;
    }

    const authToken = await this.resolveAuthToken(token);
    if (!authToken) {
      return null;
    }

    const doc = await this.getDoc(`tenants/${tenantId}/billing_orders/${orderId}`, authToken).catch(
      () => null,
    );
    if (!doc) return null;
    const mapped = this.mapBillingOrder(doc);
    this.runtimeBillingOrders.set(mapped.id, mapped);
    return mapped;
  }

  async findBillingOrderByPayozaRef(
    ref: { orderId?: string; requestId?: string },
    token?: string,
  ): Promise<BillingOrderRecord | null> {
    if (ref.orderId) {
      const cached = this.runtimeBillingOrders.get(ref.orderId);
      if (cached) return cached;
    }
    if (ref.requestId) {
      for (const order of this.runtimeBillingOrders.values()) {
        if (order.payozaRequestId === ref.requestId) {
          return order;
        }
      }
    }

    const authToken = await this.resolveAuthToken(token);
    if (!authToken) return null;

    const tenantDocs = await this.listDocsPaged('tenants', authToken, 10).catch(() => []);
    for (const tDoc of tenantDocs) {
      const tenantId = tDoc.name?.split('/').pop() ?? '';
      if (!tenantId) continue;
      if (ref.orderId) {
        const doc = await this.getDoc(
          `tenants/${tenantId}/billing_orders/${ref.orderId}`,
          authToken,
        ).catch(() => null);
        if (doc) {
          const mapped = this.mapBillingOrder(doc);
          this.runtimeBillingOrders.set(mapped.id, mapped);
          return mapped;
        }
      }
      if (ref.requestId) {
        const orderDocs = await this.listDocs(
          `tenants/${tenantId}/billing_orders`,
          authToken,
        ).catch(() => []);
        for (const oDoc of orderDocs) {
          const mapped = this.mapBillingOrder(oDoc);
          this.runtimeBillingOrders.set(mapped.id, mapped);
          if (mapped.payozaRequestId === ref.requestId) {
            return mapped;
          }
        }
      }
    }

    return null;
  }

  async listBillingOrders(tenantId: string, token?: string): Promise<BillingOrderRecord[]> {
    const merged = new Map<string, BillingOrderRecord>();
    for (const order of this.runtimeBillingOrders.values()) {
      if (order.tenantId === tenantId) {
        merged.set(order.id, order);
      }
    }

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      const docs = await this.listDocs(`tenants/${tenantId}/billing_orders`, authToken).catch(
        () => [],
      );
      for (const doc of docs) {
        const mapped = this.mapBillingOrder(doc);
        merged.set(mapped.id, mapped);
        this.runtimeBillingOrders.set(mapped.id, mapped);
      }
    }

    return Array.from(merged.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async updateBillingOrder(
    tenantId: string,
    orderId: string,
    patch: Partial<
      Pick<
        BillingOrderRecord,
        | 'status'
        | 'otpExpiresAtUtc'
        | 'expiresAtUtc'
        | 'paymentId'
        | 'transactionId'
        | 'receiptNumber'
        | 'webhookStatus'
        | 'lastError'
        | 'settledAt'
      >
    >,
    token?: string,
  ): Promise<BillingOrderRecord> {
    const existing = await this.getBillingOrderById(tenantId, orderId, token);
    if (!existing) {
      throw new NotFoundError('Billing order not found');
    }

    const updated: BillingOrderRecord = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.runtimeBillingOrders.set(updated.id, updated);

    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      try {
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${tenantId}/billing_orders/${orderId}`,
                fields: this.billingOrderToFields(updated),
              },
              currentDocument: { exists: true },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
          authToken,
        );
      } catch {
        // Ignore when caller token lacks server-side billing write privilege (runtime cache updated)
      }
    }

    return updated;
  }

  async activatePaidBillingOrder(
    input: {
      tenantId: string;
      orderId: string;
      paymentId: string;
      transactionId?: string | null;
      receiptNumber?: string | null;
      webhookStatus?: string | null;
      actorUid: string;
      source: 'verify_otp' | 'webhook' | 'poll';
    },
    token?: string,
  ): Promise<{
    alreadyActivated: boolean;
    order: BillingOrderRecord;
    tenantPlan: SubscriptionPlan;
    persistedPlanToDb: boolean;
  }> {
    const existing = await this.getBillingOrderById(input.tenantId, input.orderId, token);
    if (!existing) {
      throw new NotFoundError('Billing order not found');
    }

    const alreadySeenPayment = this.activatedPaymentIds.get(input.paymentId);
    if (
      (existing.status === 'paid' && existing.paymentId === input.paymentId) ||
      alreadySeenPayment === existing.id
    ) {
      const merged =
        input.webhookStatus && input.webhookStatus !== existing.webhookStatus
          ? await this.updateBillingOrder(
              existing.tenantId,
              existing.id,
              { webhookStatus: input.webhookStatus },
              token,
            )
          : existing;
      return {
        alreadyActivated: true,
        order: merged,
        tenantPlan: existing.planId,
        persistedPlanToDb: true,
      };
    }

    const nowIso = new Date().toISOString();
    const updatedOrder = await this.updateBillingOrder(
      existing.tenantId,
      existing.id,
      {
        status: 'paid',
        paymentId: input.paymentId,
        transactionId: input.transactionId ?? existing.transactionId,
        receiptNumber: input.receiptNumber ?? existing.receiptNumber,
        webhookStatus: input.webhookStatus ?? existing.webhookStatus,
        lastError: null,
        settledAt: existing.settledAt ?? nowIso,
      },
      token,
    );

    this.activatedPaymentIds.set(input.paymentId, updatedOrder.id);
    this.runtimeTenantPlans.set(existing.tenantId, existing.planId);

    let persistedPlanToDb = false;
    const authToken = await this.resolveAuthToken(token);
    if (authToken) {
      try {
        await this.commitWrites(
          [
            {
              update: {
                name: `${this.docPrefix}/tenants/${existing.tenantId}`,
                fields: {
                  subscriptionPlan: { stringValue: existing.planId },
                },
              },
              updateMask: { fieldPaths: ['subscriptionPlan'] },
              currentDocument: { exists: true },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
          authToken,
        );
        persistedPlanToDb = true;
      } catch {
        // Without a Firebase service account token, only Super Admins can mutate subscriptionPlan in Firestore
        persistedPlanToDb = false;
      }
    }

    return {
      alreadyActivated: false,
      order: updatedOrder,
      tenantPlan: existing.planId,
      persistedPlanToDb,
    };
  }
}
