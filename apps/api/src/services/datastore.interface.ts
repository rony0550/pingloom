import type {
  ActivityEvent,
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
  ContactOptInStatus,
  ContactRecord,
  ConversationDirection,
  ConversationHandlingMode,
  ConversationMessageRecord,
  ConversationMessageType,
  ConversationRecord,
  ConversationStatus,
  DeliveryStatus,
  MessageProcessingJobRecord,
  MessageProcessingJobStatus,
  MessagingUsageSummary,
  OnboardingSessionStatus,
  OutboundMessageAttemptRecord,
  PaginatedResult,
  TenantMembership,
  TenantWorkspace,
  UserNotificationPreference,
  UserProfile,
  WebhookEventRecord,
  WebhookProcessingStatus,
  WhatsAppAccountSummary,
  WhatsAppConnectionSource,
  WhatsAppConnectionStatus,
  WhatsAppOnboardingSessionPublic,
  WhatsAppPhoneNumberSummary,
  WhatsAppPhoneRegistrationStatus,
  AIBotKnowledgeBaseRecord,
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
  KnowledgeBaseRecord,
  KnowledgeBaseUsageSummary,
  KnowledgeSearchResultItem,
  KnowledgeSourceRecord,
  WorkflowDefinition,
  ContactActivityRecord,
  ContactActivityType,
  ContactAssignmentRecord,
  ContactConsentRecord,
  ContactCustomFieldRecord,
  ContactCustomFieldValueRecord,
  ContactImportJobRecord,
  ContactImportRowRecord,
  ContactNoteRecord,
  ContactSegmentRecord,
  ContactSortField,
  ContactSource,
  ContactStatsSummary,
  CsvDuplicateMode,
  CustomFieldType,
  LeadStatusStageConfig,
  SegmentConditionGroup,
  TagRecord,
  TenantInvitationRecord,
  TeamRole,
  ConversationAssignmentRecord,
  ConversationAssignmentHistoryRecord,
  ConversationInternalNoteRecord,
  ConversationHandoverRecord,
  AgentPresenceStatus,
  AgentPresenceRecord,
  AgentNotificationRecord,
  AgentNotificationPreferenceRecord,
  TeamAuditLogRecord,
  TeamAnalyticsSummary,
  AdminTenantListItem,
  AdminUserListItem,
  PlatformAdminRecord,
  PlatformAuditLogRecord,
  PlatformSettingsRecord,
  SubscriptionPlan,
  TenantStatus,
  UserStatus,
} from '../../../../packages/shared/src/index.ts';
import type { MetaPhoneAsset } from './meta.service.ts';

export interface BootstrapInput {
  firebaseUid: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
  avatarUrl: string | null;
  businessName?: string;
  workspaceName?: string;
}

export interface UpdateUserProfileInput {
  fullName: string;
  avatarUrl?: string | null;
}

export interface UpdateTenantSettingsInput {
  name: string;
  businessName?: string;
  businessEmail?: string;
  website?: string;
  country?: string;
  timezone?: string;
}

export interface UpdateNotificationPreferencesInput {
  emailNotifications: boolean;
  whatsappNotifications: boolean;
  automationAlerts: boolean;
  billingAlerts: boolean;
}

export interface WhatsAppOnboardingSessionInternal extends WhatsAppOnboardingSessionPublic {
  stateHash: string;
  csrfTokenHash: string;
}

export interface EncryptedCredentialWrite {
  encryptedAccessToken: string;
  encryptionIv: string;
  encryptionAuthTag: string;
  encryptionAlgorithm: 'aes-256-gcm';
  encryptionKeyVersion: string;
  tokenType: string;
  tokenExpiresAt: string | null;
}

export interface EncryptedWhatsAppCredentialRecord extends EncryptedCredentialWrite {
  id: string;
  tenantId: string;
  whatsappAccountId: string;
  lastValidatedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateOnboardingSessionInput {
  tenantId: string;
  userId: string;
  stateHash: string;
  csrfTokenHash: string;
  featureType: string;
  expiresAt: string;
}

export interface UpdateOnboardingSessionInput {
  status: OnboardingSessionStatus;
  failureReason?: string | null;
  currentStep?: string | null;
  wabaId?: string | null;
  phoneNumberId?: string | null;
  businessPortfolioId?: string | null;
  completedAt?: string | null;
}

export interface UpsertWhatsAppConnectionInput {
  tenantId: string;
  wabaId: string;
  businessPortfolioId: string | null;
  displayName: string;
  status: WhatsAppConnectionStatus;
  connectionSource?: WhatsAppConnectionSource;
  webhookVerifyTokenHash?: string | null;
  connectedAt: string;
  errorMessage: string | null;
  phoneNumbers: MetaPhoneAsset[];
  encryptedCredential: EncryptedCredentialWrite;
}

export interface RecordWebhookEventInput {
  tenantId: string | null;
  whatsappAccountId: string | null;
  eventType: string;
  eventCategory: string;
  eventId: string;
  wabaId: string | null;
  phoneNumberId: string | null;
  matched: boolean;
  processingStatus: WebhookProcessingStatus;
  payloadSummary: string;
  errorMessage?: string | null;
}

export interface CreateAIBotInput {
  tenantId: string;
  name: string;
  description: string;
  botType: AIBotType;
  whatsappPhoneNumberId: string | null;
  provider: AIProviderId;
  modelId: string;
  systemPrompt: string;
  language: AISupportedLanguage;
  personality: AIBotPersonality;
  temperature: number;
  maxOutputTokens: number;
  welcomeMessage: string;
  fallbackMessage: string;
  responseEnabled: boolean;
}

export interface UpdateAIBotInput {
  name?: string;
  description?: string;
  botType?: AIBotType;
  provider?: AIProviderId;
  modelId?: string;
  systemPrompt?: string;
  language?: AISupportedLanguage;
  personality?: AIBotPersonality;
  temperature?: number;
  maxOutputTokens?: number;
  welcomeMessage?: string;
  fallbackMessage?: string;
  responseEnabled?: boolean;
}

export interface UpdateAIBotSettingsInput {
  responseLanguage?: AISupportedLanguage;
  detectUserLanguage?: boolean;
  useConversationHistory?: boolean;
  conversationHistoryLimit?: number;
  responseDelaySeconds?: number;
  typingIndicatorEnabled?: boolean;
  welcomeMessageEnabled?: boolean;
  fallbackEnabled?: boolean;
  maximumResponseLength?: number;
}

export interface RecordAIBotUsageInput {
  tenantId: string;
  botId: string;
  provider: AIProviderId;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCost: number;
  status: 'success' | 'error';
}

export interface AppendConversationMessageInput {
  tenantId: string;
  conversationId: string;
  direction: ConversationDirection;
  messageType: ConversationMessageType;
  content: string;
  metaMessageId?: string | null;
  rawMetadata?: Record<string, unknown> | null;
  deliveryStatus?: DeliveryStatus | null;
  sentAt?: string | null;
  failureCode?: string | null;
  provider: AIProviderId | null;
  modelId: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  incrementUnread?: boolean;
  lastInboundMessageAt?: string | null;
  serviceWindowExpiresAt?: string | null;
}

export interface CreateContactStoreInput {
  tenantId: string;
  phoneNumber: string;
  waId?: string | null;
  displayName?: string | null;
  profileName?: string | null;
  email?: string | null;
  companyName?: string | null;
  source?: ContactSource;
  location?: string | null;
  leadStatus?: string;
  assignedAgentId?: string | null;
  assignedAgentName?: string | null;
  optInStatus?: ContactOptInStatus;
  notes?: string | null;
  tags?: string[];
  customFields?: Record<string, unknown>;
}

export interface UpdateContactStoreInput {
  phoneNumber?: string;
  waId?: string | null;
  displayName?: string | null;
  profileName?: string | null;
  email?: string | null;
  companyName?: string | null;
  source?: ContactSource;
  location?: string | null;
  leadStatus?: string;
  assignedAgentId?: string | null;
  assignedAgentName?: string | null;
  optInStatus?: ContactOptInStatus;
  blocked?: boolean;
  archivedAt?: string | null;
  notes?: string | null;
  tags?: string[];
  customFields?: Record<string, unknown>;
}

export interface DataStore {
  getUserByUid(uid: string, token: string): Promise<UserProfile | null>;
  syncUserLoginState(uid: string, emailVerified: boolean, token: string): Promise<UserProfile | null>;
  bootstrapUserAndTenant(input: BootstrapInput, token: string): Promise<{
    user: UserProfile;
    tenant: TenantWorkspace;
    membership: TenantMembership;
    notificationPreferences: UserNotificationPreference;
    created: boolean;
  }>;
  updateUserProfile(uid: string, input: UpdateUserProfileInput, token: string): Promise<UserProfile>;
  getNotificationPreferences(uid: string, token: string): Promise<UserNotificationPreference>;
  updateNotificationPreferences(
    uid: string,
    input: UpdateNotificationPreferencesInput,
    token: string,
  ): Promise<UserNotificationPreference>;
  getTenantById(tenantId: string, token?: string): Promise<TenantWorkspace | null>;
  getTenantMembership(
    tenantId: string,
    userId: string,
    token?: string,
  ): Promise<TenantMembership | null>;
  updateTenantSettings(
    tenantId: string,
    input: UpdateTenantSettingsInput,
    token: string,
  ): Promise<TenantWorkspace>;
  listTenantMembers(
    tenantId: string,
    page: number,
    limit: number,
    token?: string,
  ): Promise<PaginatedResult<TenantMembership>>;
  listTenantActivity(
    tenantId: string,
    page: number,
    limit: number,
    token: string,
  ): Promise<PaginatedResult<ActivityEvent>>;
  recordActivityEvent(
    tenantId: string,
    actorId: string,
    action: string,
    summary: string,
    token?: string,
  ): Promise<ActivityEvent>;
  listWhatsAppAccounts(
    tenantId: string,
    token?: string,
  ): Promise<WhatsAppAccountSummary[]>;
  getWhatsAppAccountById(
    tenantId: string,
    accountId: string,
    token?: string,
  ): Promise<WhatsAppAccountSummary | null>;
  listWhatsAppPhoneNumbers(
    tenantId: string,
    accountId: string,
    token?: string,
  ): Promise<WhatsAppPhoneNumberSummary[]>;
  listTenantWhatsAppPhoneNumbers(
    tenantId: string,
    token?: string,
  ): Promise<WhatsAppPhoneNumberSummary[]>;
  getTenantPhoneNumberByMetaId(
    tenantId: string,
    phoneNumberId: string,
    token?: string,
  ): Promise<WhatsAppPhoneNumberSummary | null>;
  createOnboardingSession(
    input: CreateOnboardingSessionInput,
    token: string,
  ): Promise<WhatsAppOnboardingSessionPublic>;
  getOnboardingSession(
    tenantId: string,
    sessionId: string,
    token: string,
  ): Promise<WhatsAppOnboardingSessionInternal | null>;
  updateOnboardingSession(
    tenantId: string,
    sessionId: string,
    input: UpdateOnboardingSessionInput,
    token: string,
  ): Promise<WhatsAppOnboardingSessionPublic>;
  upsertWhatsAppConnection(
    input: UpsertWhatsAppConnectionInput,
    token: string,
  ): Promise<WhatsAppAccountSummary>;
  getEncryptedWhatsAppCredential(
    tenantId: string,
    accountId: string,
    token?: string,
  ): Promise<EncryptedWhatsAppCredentialRecord | null>;
  updateWhatsAppValidationState(
    input: {
      tenantId: string;
      accountId: string;
      status: WhatsAppConnectionStatus;
      displayName?: string;
      businessPortfolioId?: string | null;
      lastValidatedAt: string;
      errorMessage: string | null;
      phoneNumbers?: MetaPhoneAsset[];
    },
    token: string,
  ): Promise<WhatsAppAccountSummary>;
  updatePhoneRegistrationState(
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
  ): Promise<WhatsAppPhoneNumberSummary>;
  disconnectWhatsAppAccount(
    tenantId: string,
    accountId: string,
    token: string,
  ): Promise<WhatsAppAccountSummary>;
  resolveTenantByMetaAssets(params: {
    wabaId?: string | null;
    phoneNumberId?: string | null;
  }): Promise<{ tenantId: string; whatsappAccountId: string } | null>;
  hasMatchingWebhookVerifyToken(tokenHash: string): Promise<boolean>;
  recordWebhookEvent(
    input: RecordWebhookEventInput,
    token?: string,
  ): Promise<{ event: WebhookEventRecord; duplicate: boolean }>;
  listTenantWebhookEvents(
    tenantId: string,
    accountId: string | undefined,
    page: number,
    limit: number,
    token: string,
  ): Promise<PaginatedResult<WebhookEventRecord>>;

  // Phase 4 — AI Bots, Settings, Phone Assignments, Usage, Conversations
  listAIBots(tenantId: string, token?: string): Promise<AIBotSummary[]>;
  getAIBotById(tenantId: string, botId: string, token?: string): Promise<AIBotSummary | null>;
  createAIBot(input: CreateAIBotInput, token: string): Promise<AIBotSummary>;
  updateAIBot(
    tenantId: string,
    botId: string,
    input: UpdateAIBotInput,
    token: string,
  ): Promise<AIBotSummary>;
  updateAIBotStatus(
    tenantId: string,
    botId: string,
    status: AIBotStatus,
    token: string,
  ): Promise<AIBotSummary>;
  archiveAIBot(tenantId: string, botId: string, token: string): Promise<AIBotSummary>;
  deleteAIBot(tenantId: string, botId: string, token: string): Promise<AIBotSummary>;
  duplicateAIBot(tenantId: string, botId: string, token: string): Promise<AIBotSummary>;
  getAIBotSettings(
    tenantId: string,
    botId: string,
    token?: string,
  ): Promise<AIBotSettingsRecord>;
  updateAIBotSettings(
    tenantId: string,
    botId: string,
    input: UpdateAIBotSettingsInput,
    token: string,
  ): Promise<AIBotSettingsRecord>;
  listAIBotPhoneAssignments(
    tenantId: string,
    botId: string,
    token?: string,
  ): Promise<AIBotPhoneAssignmentRecord[]>;
  assignBotPhoneNumber(
    tenantId: string,
    botId: string,
    whatsappPhoneNumberId: string,
    isPrimary: boolean,
    token: string,
  ): Promise<AIBotPhoneAssignmentRecord>;
  unassignBotPhoneNumber(
    tenantId: string,
    botId: string,
    whatsappPhoneNumberId: string,
    token: string,
  ): Promise<void>;
  activateAIBot(tenantId: string, botId: string, token: string): Promise<AIBotSummary>;
  resolveActiveBotForPhoneNumber(
    tenantId: string,
    whatsappPhoneNumberId: string,
    token?: string,
  ): Promise<AIBotSummary | null>;
  recordAIBotUsage(input: RecordAIBotUsageInput, token?: string): Promise<AIBotUsageRecord>;
  listAIBotUsage(
    tenantId: string,
    botId: string | undefined,
    limit: number,
    token?: string,
  ): Promise<AIBotUsageRecord[]>;
  getAIBotUsageSummary(
    tenantId: string,
    botId: string | undefined,
    token: string,
  ): Promise<AIBotUsageSummary>;
  getOrCreateConversation(
    params: {
      tenantId: string;
      botId: string | null;
      whatsappPhoneNumberId: string;
      contactPhoneNumber: string;
      contactId?: string | null;
    },
    token?: string,
  ): Promise<ConversationRecord>;
  appendConversationMessage(
    params: AppendConversationMessageInput,
    token?: string,
  ): Promise<ConversationMessageRecord>;
  listConversationMessages(
    tenantId: string,
    conversationId: string,
    limit: number,
    token?: string,
  ): Promise<ConversationMessageRecord[]>;

  // Phase 5 — Contacts, Inbox Conversations, Delivery Statuses & Processing Jobs
  upsertContactFromWebhook(
    params: {
      tenantId: string;
      phoneNumber: string;
      waId?: string | null;
      profileName?: string | null;
      lastSeenAt: string;
    },
    token?: string,
  ): Promise<ContactRecord>;
  listContacts(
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
  ): Promise<PaginatedResult<ContactRecord>>;
  getContactById(tenantId: string, contactId: string, token?: string): Promise<ContactRecord | null>;
  findContactByPhoneOrWaId(
    tenantId: string,
    phoneNumber: string,
    waId?: string | null,
    token?: string,
  ): Promise<ContactRecord | null>;
  createContact(input: CreateContactStoreInput, token?: string): Promise<ContactRecord>;
  updateContact(
    tenantId: string,
    contactId: string,
    input: UpdateContactStoreInput,
    token?: string,
  ): Promise<ContactRecord>;
  archiveContact(tenantId: string, contactId: string, token?: string): Promise<ContactRecord>;
  restoreContact(tenantId: string, contactId: string, token?: string): Promise<ContactRecord>;
  deleteContact(tenantId: string, contactId: string, token?: string): Promise<void>;
  getContactStats(tenantId: string, token?: string): Promise<ContactStatsSummary>;

  // Phase 8 — Tags, Custom Fields, Pipeline, Segments, Notes, Activities, Consent & CSV Import
  listTags(tenantId: string, token?: string): Promise<TagRecord[]>;
  getTagById(tenantId: string, tagId: string, token?: string): Promise<TagRecord | null>;
  createTag(
    tenantId: string,
    input: { name: string; slug: string; color: string; description?: string | null },
    token?: string,
  ): Promise<TagRecord>;
  updateTag(
    tenantId: string,
    tagId: string,
    input: { name?: string; slug?: string; color?: string; description?: string | null },
    token?: string,
  ): Promise<TagRecord>;
  deleteTag(tenantId: string, tagId: string, token?: string): Promise<void>;
  syncContactTags(tenantId: string, contactId: string, tagIds: string[], token?: string): Promise<ContactRecord>;
  listContactTags(tenantId: string, contactId: string, token?: string): Promise<TagRecord[]>;
  listCustomFields(tenantId: string, token?: string): Promise<ContactCustomFieldRecord[]>;
  createCustomField(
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
  ): Promise<ContactCustomFieldRecord>;
  updateCustomField(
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
  ): Promise<ContactCustomFieldRecord>;
  deleteCustomField(tenantId: string, fieldId: string, token?: string): Promise<void>;
  listContactCustomFieldValues(
    tenantId: string,
    contactId: string,
    token?: string,
  ): Promise<ContactCustomFieldValueRecord[]>;
  upsertContactCustomFieldValues(
    tenantId: string,
    contactId: string,
    values: Array<{ fieldId: string; fieldKey: string; valueJson: string }>,
    token?: string,
  ): Promise<void>;
  getLeadStatusStages(tenantId: string, token?: string): Promise<LeadStatusStageConfig[]>;
  upsertLeadStatusStages(
    tenantId: string,
    stages: LeadStatusStageConfig[],
    token?: string,
  ): Promise<LeadStatusStageConfig[]>;
  listSegments(tenantId: string, token?: string): Promise<ContactSegmentRecord[]>;
  getSegmentById(
    tenantId: string,
    segmentId: string,
    token?: string,
  ): Promise<ContactSegmentRecord | null>;
  createSegment(
    tenantId: string,
    input: {
      name: string;
      description?: string | null;
      filterRules: SegmentConditionGroup;
      createdBy: string;
    },
    token?: string,
  ): Promise<ContactSegmentRecord>;
  updateSegment(
    tenantId: string,
    segmentId: string,
    input: { name?: string; description?: string | null; filterRules?: SegmentConditionGroup },
    token?: string,
  ): Promise<ContactSegmentRecord>;
  deleteSegment(tenantId: string, segmentId: string, token?: string): Promise<void>;
  listContactNotes(tenantId: string, contactId: string, token?: string): Promise<ContactNoteRecord[]>;
  createContactNote(
    tenantId: string,
    input: { contactId: string; authorId: string; authorName: string; content: string },
    token?: string,
  ): Promise<ContactNoteRecord>;
  listContactActivities(
    tenantId: string,
    contactId: string,
    limit?: number,
    token?: string,
  ): Promise<ContactActivityRecord[]>;
  recordContactActivity(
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
  ): Promise<ContactActivityRecord>;
  getContactConsent(
    tenantId: string,
    contactId: string,
    token?: string,
  ): Promise<ContactConsentRecord | null>;
  upsertContactConsent(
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
  ): Promise<ContactConsentRecord>;
  createContactAssignment(
    tenantId: string,
    input: {
      contactId: string;
      assignedToUserId: string;
      assignedByUserId: string;
      assignedToName: string;
    },
    token?: string,
  ): Promise<ContactAssignmentRecord>;
  listContactAssignments(
    tenantId: string,
    contactId: string,
    token?: string,
  ): Promise<ContactAssignmentRecord[]>;
  createContactImportJob(
    tenantId: string,
    input: {
      fileName: string;
      duplicateMode: CsvDuplicateMode;
      queueMode: 'bullmq_redis' | 'synchronous_fallback';
      totalRows: number;
      createdBy: string;
    },
    token?: string,
  ): Promise<ContactImportJobRecord>;
  updateContactImportJob(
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
  ): Promise<ContactImportJobRecord>;
  getContactImportJobById(
    tenantId: string,
    jobId: string,
    token?: string,
  ): Promise<ContactImportJobRecord | null>;
  listContactImportJobs(tenantId: string, token?: string): Promise<ContactImportJobRecord[]>;
  recordContactImportRow(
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
  ): Promise<ContactImportRowRecord>;
  listContactImportRows(
    tenantId: string,
    jobId: string,
    token?: string,
  ): Promise<ContactImportRowRecord[]>;
  findOrCreateWhatsAppConversation(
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
  ): Promise<ConversationRecord>;
  listConversations(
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
  ): Promise<PaginatedResult<ConversationRecord>>;
  getConversationById(
    tenantId: string,
    conversationId: string,
    token?: string,
  ): Promise<ConversationRecord | null>;
  updateConversation(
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
  ): Promise<ConversationRecord>;
  findConversationMessageByMetaId(
    tenantId: string,
    metaMessageId: string,
    token?: string,
  ): Promise<ConversationMessageRecord | null>;
  updateMessageDeliveryStatus(
    params: {
      tenantId: string;
      metaMessageId: string;
      status: DeliveryStatus;
      timestampIso: string;
      failureCode?: string | null;
      errorMessage?: string | null;
    },
    token?: string,
  ): Promise<ConversationMessageRecord | null>;
  finalizeOutboundMessageDispatch(
    params: {
      tenantId: string;
      messageId: string;
      status: 'SENT' | 'FAILED';
      metaMessageId?: string | null;
      timestampIso: string;
      failureCode?: string | null;
    },
    token?: string,
  ): Promise<ConversationMessageRecord | null>;
  createOrGetMessageProcessingJob(
    input: {
      tenantId: string;
      whatsappAccountId: string;
      whatsappPhoneNumberId: string;
      webhookEventId: string;
      metaMessageId: string;
    },
    token?: string,
  ): Promise<{ job: MessageProcessingJobRecord; duplicate: boolean }>;
  updateMessageProcessingJob(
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
  ): Promise<MessageProcessingJobRecord>;
  listMessageProcessingJobs(
    tenantId: string,
    limit: number,
    token?: string,
  ): Promise<MessageProcessingJobRecord[]>;
  recordOutboundMessageAttempt(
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
  ): Promise<OutboundMessageAttemptRecord>;
  listOutboundMessageAttempts(
    tenantId: string,
    messageId: string,
    token?: string,
  ): Promise<OutboundMessageAttemptRecord[]>;
  getMessagingUsageSummary(tenantId: string, token: string): Promise<MessagingUsageSummary>;

  // Knowledge Base & RAG Methods
  listKnowledgeBases(
    tenantId: string,
    token?: string,
  ): Promise<{ knowledgeBases: KnowledgeBaseRecord[]; usage: KnowledgeBaseUsageSummary }>;
  getKnowledgeBaseById(
    tenantId: string,
    kbId: string,
    token?: string,
  ): Promise<{ knowledgeBase: KnowledgeBaseRecord; sources: KnowledgeSourceRecord[] } | null>;
  createKnowledgeBase(
    tenantId: string,
    input: { name: string; description?: string; category?: string },
    token?: string,
  ): Promise<KnowledgeBaseRecord>;
  updateKnowledgeBase(
    tenantId: string,
    kbId: string,
    input: { name?: string; description?: string; category?: string; status?: string },
    token?: string,
  ): Promise<KnowledgeBaseRecord>;
  deleteKnowledgeBase(tenantId: string, kbId: string, token?: string): Promise<void>;
  listKnowledgeSources(tenantId: string, kbId: string, token?: string): Promise<KnowledgeSourceRecord[]>;
  createKnowledgeSource(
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
  ): Promise<KnowledgeSourceRecord>;
  deleteKnowledgeSource(tenantId: string, kbId: string, sourceId: string, token?: string): Promise<void>;
  searchKnowledge(
    tenantId: string,
    kbId: string,
    query: string,
    similarityThreshold: number,
    topK: number,
    token?: string,
  ): Promise<KnowledgeSearchResultItem[]>;
  listBotKnowledgeBases(tenantId: string, botId: string, token?: string): Promise<AIBotKnowledgeBaseRecord[]>;
  assignBotKnowledgeBase(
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
  ): Promise<AIBotKnowledgeBaseRecord>;
  unassignBotKnowledgeBase(tenantId: string, botId: string, knowledgeBaseId: string, token?: string): Promise<void>;
  getRelevantKnowledgeContext(tenantId: string, botId: string, query: string, token?: string): Promise<string[]>;

  // Phase 7 — Visual WhatsApp Automation Workflows
  listAutomations(
    tenantId: string,
    query?: { status?: string; search?: string },
    token?: string,
  ): Promise<AutomationRecord[]>;
  getAutomationById(
    tenantId: string,
    automationId: string,
    token?: string,
  ): Promise<AutomationRecord | null>;
  createAutomation(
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
  ): Promise<AutomationRecord>;
  updateAutomation(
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
  ): Promise<AutomationRecord>;
  deleteAutomation(tenantId: string, automationId: string, token?: string): Promise<AutomationRecord>;
  createAutomationVersion(
    input: {
      tenantId: string;
      automationId: string;
      versionNumber: number;
      definition: WorkflowDefinition;
      checksum: string;
      publishedBy: string;
    },
    token?: string,
  ): Promise<AutomationVersionRecord>;
  listAutomationVersions(
    tenantId: string,
    automationId: string,
    token?: string,
  ): Promise<AutomationVersionRecord[]>;
  getAutomationVersionById(
    tenantId: string,
    versionId: string,
    token?: string,
  ): Promise<AutomationVersionRecord | null>;
  syncAutomationTriggers(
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
  ): Promise<AutomationTriggerRecord[]>;
  deactivateAutomationTriggers(
    tenantId: string,
    automationId: string,
    token?: string,
  ): Promise<void>;
  listActiveAutomationTriggers(tenantId: string, token?: string): Promise<AutomationTriggerRecord[]>;
  createAutomationExecution(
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
  ): Promise<{ execution: AutomationExecutionRecord; duplicate: boolean }>;
  updateAutomationExecution(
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
  ): Promise<AutomationExecutionRecord>;
  getAutomationExecutionById(
    tenantId: string,
    executionId: string,
    token?: string,
  ): Promise<AutomationExecutionRecord | null>;
  listAutomationExecutions(
    tenantId: string,
    automationId: string,
    query: { page: number; limit: number; status?: string },
    token?: string,
  ): Promise<PaginatedResult<AutomationExecutionRecord>>;
  recordAutomationNodeExecution(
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
  ): Promise<AutomationNodeExecutionRecord>;
  listAutomationNodeExecutions(
    tenantId: string,
    executionId: string,
    token?: string,
  ): Promise<AutomationNodeExecutionRecord[]>;
  createAutomationSchedule(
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
  ): Promise<AutomationScheduleRecord>;
  updateAutomationSchedule(
    tenantId: string,
    scheduleId: string,
    patch: {
      status?: AutomationScheduleStatus;
      jobId?: string | null;
      deferredReason?: string | null;
    },
    token?: string,
  ): Promise<AutomationScheduleRecord>;
  listPendingAutomationSchedulesForExecution(
    tenantId: string,
    executionId: string,
    token?: string,
  ): Promise<AutomationScheduleRecord[]>;
  listAllTenantPendingSchedules(
    tenantId: string,
    token?: string,
  ): Promise<AutomationScheduleRecord[]>;
  // Phase 9 — Team Management, Shared Inbox, Assignments, Notes, Handover, Presence, Notifications & Analytics
  createTenantInvitation(
    tenantId: string,
    record: TenantInvitationRecord,
    token?: string,
  ): Promise<TenantInvitationRecord>;
  listTenantInvitations(tenantId: string, token?: string): Promise<TenantInvitationRecord[]>;
  getTenantInvitationById(
    tenantId: string,
    invitationId: string,
    token?: string,
  ): Promise<TenantInvitationRecord | null>;
  findTenantInvitationByHash(tokenHash: string, token?: string): Promise<TenantInvitationRecord | null>;
  updateTenantInvitation(
    tenantId: string,
    invitationId: string,
    patch: Partial<TenantInvitationRecord>,
    token?: string,
  ): Promise<TenantInvitationRecord>;
  createOrActivateTenantMembership(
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
  ): Promise<TenantMembership>;
  updateTenantMemberRole(
    tenantId: string,
    memberId: string,
    role: TeamRole,
    token?: string,
  ): Promise<TenantMembership>;
  updateTenantMemberStatus(
    tenantId: string,
    memberId: string,
    status: 'active' | 'suspended',
    token?: string,
  ): Promise<TenantMembership>;
  removeTenantMember(tenantId: string, memberId: string, token?: string): Promise<void>;
  upsertConversationAssignment(
    tenantId: string,
    input: {
      conversationId: string;
      agentId: string | null;
      agentName: string | null;
      assignedBy: string;
      assignmentMode: 'manual' | 'round_robin' | 'least_active';
    },
    token?: string,
  ): Promise<ConversationAssignmentRecord | null>;
  listConversationAssignmentHistory(
    tenantId: string,
    conversationId: string,
    token?: string,
  ): Promise<ConversationAssignmentHistoryRecord[]>;
  createInternalNote(
    tenantId: string,
    input: {
      conversationId: string;
      authorId: string;
      authorName: string;
      content: string;
      mentions: string[];
    },
    token?: string,
  ): Promise<ConversationInternalNoteRecord>;
  listInternalNotes(
    tenantId: string,
    conversationId: string,
    token?: string,
  ): Promise<ConversationInternalNoteRecord[]>;
  getInternalNoteById(
    tenantId: string,
    noteId: string,
    token?: string,
  ): Promise<ConversationInternalNoteRecord | null>;
  updateInternalNote(
    tenantId: string,
    noteId: string,
    content: string,
    token?: string,
  ): Promise<ConversationInternalNoteRecord>;
  deleteInternalNote(tenantId: string, noteId: string, token?: string): Promise<void>;
  createConversationHandover(
    tenantId: string,
    input: {
      conversationId: string;
      action: 'ai_paused' | 'human_takeover' | 'resume_ai';
      actorId: string;
      actorName: string;
      reason: string | null;
    },
    token?: string,
  ): Promise<ConversationHandoverRecord>;
  listConversationHandovers(
    tenantId: string,
    conversationId: string,
    token?: string,
  ): Promise<ConversationHandoverRecord[]>;
  upsertAgentPresence(
    tenantId: string,
    userId: string,
    status: AgentPresenceStatus,
    token?: string,
  ): Promise<AgentPresenceRecord>;
  listAgentPresence(tenantId: string, token?: string): Promise<AgentPresenceRecord[]>;
  createAgentNotification(
    tenantId: string,
    input: {
      userId: string;
      title: string;
      message: string;
      category: string;
      referenceId?: string | null;
    },
    token?: string,
  ): Promise<AgentNotificationRecord>;
  listAgentNotifications(tenantId: string, userId: string, token?: string): Promise<AgentNotificationRecord[]>;
  markAgentNotificationRead(
    tenantId: string,
    userId: string,
    notificationId: string,
    token?: string,
  ): Promise<AgentNotificationRecord>;
  markAllAgentNotificationsRead(tenantId: string, userId: string, token?: string): Promise<void>;
  getAgentNotificationPreferences(
    tenantId: string,
    userId: string,
    token?: string,
  ): Promise<AgentNotificationPreferenceRecord>;
  upsertAgentNotificationPreferences(
    tenantId: string,
    userId: string,
    patch: Partial<
      Pick<
        AgentNotificationPreferenceRecord,
        'emailAlerts' | 'inAppAlerts' | 'mentionAlerts' | 'assignmentAlerts'
      >
    >,
    token?: string,
  ): Promise<AgentNotificationPreferenceRecord>;
  getTeamAnalytics(
    tenantId: string,
    query: { startDate?: string; endDate?: string; agentId?: string },
    token?: string,
  ): Promise<TeamAnalyticsSummary>;

  // Platform Super Admin operations
  isPlatformAdmin(email: string, uid?: string, token?: string): Promise<boolean>;
  listPlatformAdmins(token?: string): Promise<PlatformAdminRecord[]>;
  addPlatformAdmin(
    input: { email: string; addedByEmail: string },
    token?: string,
  ): Promise<PlatformAdminRecord>;
  removePlatformAdmin(adminId: string, token?: string): Promise<void>;
  getPlatformSettings(token?: string): Promise<PlatformSettingsRecord>;
  updatePlatformSettings(
    patch: Partial<
      Pick<
        PlatformSettingsRecord,
        'allowNewSignups' | 'maintenanceMode' | 'defaultPlan' | 'announcementBanner'
      >
    >,
    updatedBy: string,
    token?: string,
  ): Promise<PlatformSettingsRecord>;
  recordPlatformAuditLog(
    input: {
      actorUid: string;
      actorEmail: string;
      action: string;
      targetType: 'tenant' | 'user' | 'settings' | 'admin';
      targetId: string;
      summary: string;
    },
    token?: string,
  ): Promise<PlatformAuditLogRecord>;
  listPlatformAuditLogs(limit?: number, token?: string): Promise<PlatformAuditLogRecord[]>;
  listAllTenantsForAdmin(
    query?: { search?: string; status?: string; plan?: string },
    token?: string,
  ): Promise<AdminTenantListItem[]>;
  adminUpdateTenant(
    tenantId: string,
    patch: { status?: TenantStatus; subscriptionPlan?: SubscriptionPlan },
    token?: string,
  ): Promise<TenantWorkspace>;
  listAllUsersForAdmin(
    query?: { search?: string; status?: string },
    token?: string,
  ): Promise<AdminUserListItem[]>;
  adminUpdateUser(
    userId: string,
    patch: { status?: UserStatus },
    token?: string,
  ): Promise<UserProfile>;

  // Payoza Billing Orders
  createBillingOrder(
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
  ): Promise<BillingOrderRecord>;
  getBillingOrderById(
    tenantId: string,
    orderId: string,
    token?: string,
  ): Promise<BillingOrderRecord | null>;
  findBillingOrderByPayozaRef(
    ref: { orderId?: string; requestId?: string },
    token?: string,
  ): Promise<BillingOrderRecord | null>;
  listBillingOrders(tenantId: string, token?: string): Promise<BillingOrderRecord[]>;
  updateBillingOrder(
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
  ): Promise<BillingOrderRecord>;
  activatePaidBillingOrder(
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
  }>;
}

