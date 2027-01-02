import type {
  ActivityEvent,
  AIBotPersonality,
  AIBotPhoneAssignmentRecord,
  AIBotSettingsRecord,
  AIBotSummary,
  AIBotType,
  AIBotUsageRecord,
  AIBotUsageSummary,
  AIModelDescriptor,
  AIProviderId,
  AIProviderPublicSummary,
  AISupportedLanguage,
  ApiErrorResponse,
  ApiSuccessResponse,
  ContactActivityRecord,
  ContactConsentRecord,
  ContactCustomFieldRecord,
  ContactImportJobRecord,
  ContactImportRowRecord,
  ContactNoteRecord,
  ContactOptInStatus,
  ContactPipelineColumn,
  ContactProfileBundle,
  ContactRecord,
  ContactSegmentRecord,
  ContactSortField,
  ContactSource,
  ContactStatsSummary,
  ConversationHandlingMode,
  CsvDuplicateMode,
  CustomFieldType,
  LeadStatusStageConfig,
  SegmentConditionGroup,
  TagRecord,
  ConversationMessageRecord,
  ConversationRecord,
  ConversationStatus,
  DashboardOverviewData,
  MessageProcessingJobRecord,
  MessagingStatusSummary,
  MessagingUsageSummary,
  MetaPublicEmbeddedSignupConfig,
  ManualConnectGuide,
  ManualConnectWhatsAppResult,
  PaginatedResult,
  PlaygroundTestResult,
  SafeConfigStatus,
  TenantMembership,
  TenantWorkspace,
  UserNotificationPreference,
  UserProfile,
  WebhookEventRecord,
  WhatsAppAccountSummary,
  WhatsAppOnboardingSessionPublic,
  WhatsAppPhoneNumberSummary,
  WhatsAppStatusSummary,
  AIBotKnowledgeBaseRecord,
  KnowledgeBaseRecord,
  KnowledgeBaseUsageSummary,
  KnowledgeSearchResultItem,
  KnowledgeSourceRecord,
  AgentNotificationPreferenceRecord,
  AgentNotificationRecord,
  AgentPresenceRecord,
  AgentPresenceStatus,
  ConversationAssignmentHistoryRecord,
  ConversationAssignmentRecord,
  ConversationHandoverRecord,
  ConversationInternalNoteRecord,
  TeamAnalyticsSummary,
  TeamRole,
  TenantInvitationRecord,
  AdminTenantListItem,
  AdminUserListItem,
  PlatformAdminRecord,
  PlatformAuditLogRecord,
  PlatformOverviewSummary,
  PlatformPublicNotice,
  PlatformSettingsRecord,
  SubscriptionPlan,
  TenantStatus,
  UserStatus,
  BillingOrderRecord,
  BillingPlansResponse,
  PaidSubscriptionPlan,
  PayozaCheckoutRequestInfo,
  PayozaSettlementInfo,
} from '../../packages/shared/src/index.ts';
import { auth } from '../lib/supabase.ts';

const ACTIVE_TENANT_STORAGE_KEY = 'relaydesk_active_tenant_id';

export function getActiveTenantId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(ACTIVE_TENANT_STORAGE_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function setActiveTenantId(tenantId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (tenantId && tenantId.trim()) {
      window.localStorage.setItem(ACTIVE_TENANT_STORAGE_KEY, tenantId.trim());
    } else {
      window.localStorage.removeItem(ACTIVE_TENANT_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

export class ApiClientError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.name = 'ApiClientError';
  }
}

async function performFetch<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    requireAuth?: boolean;
    tenantId?: string;
    forceRefreshToken?: boolean;
  } = {},
): Promise<{ ok: boolean; status: number; payload: ApiSuccessResponse<T> | ApiErrorResponse }> {
  const {
    method = 'GET',
    body,
    requireAuth = true,
    tenantId,
    forceRefreshToken = false,
  } = options;
  const headers = new Headers();

  if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  if (requireAuth) {
    await auth.authStateReady();
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new ApiClientError(401, 'UNAUTHORIZED', 'User session is not authenticated');
    }
    const token = await currentUser.getIdToken(forceRefreshToken);
    headers.set('Authorization', `Bearer ${token}`);
  }

  const resolvedTenantId = tenantId ?? getActiveTenantId() ?? undefined;
  if (resolvedTenantId) {
    headers.set('X-Tenant-Id', resolvedTenantId);
  }

  const response = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const payload = (await response.json()) as ApiSuccessResponse<T> | ApiErrorResponse;
  return { ok: response.ok, status: response.status, payload };
}

async function request<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    requireAuth?: boolean;
    tenantId?: string;
  } = {},
): Promise<T> {
  const { requireAuth = true } = options;
  let result = await performFetch<T>(path, options);

  // Retry once with a refreshed Supabase access token if a 401 occurs
  if (result.status === 401 && requireAuth && auth.currentUser) {
    result = await performFetch<T>(path, { ...options, forceRefreshToken: true });
  }

  if (!result.ok || !result.payload.success) {
    const errPayload = !result.payload.success ? result.payload.error : null;
    throw new ApiClientError(
      result.status,
      errPayload?.code || 'API_ERROR',
      errPayload?.message || 'Request failed',
    );
  }

  return result.payload.data;
}

export interface EmbeddedSignupCallbackInput {
  sessionId: string;
  state: string;
  csrfToken: string;
  outcome: 'finish' | 'cancel' | 'error';
  code?: string;
  wabaId?: string;
  phoneNumberId?: string;
  businessPortfolioId?: string;
  currentStep?: string;
  errorMessage?: string;
  eventVersion?: string;
}

export interface AvailableBotPhoneNumber extends WhatsAppPhoneNumberSummary {
  accountDisplayName: string | null;
  accountStatus: string;
  eligible: boolean;
  activeBotId: string | null;
  activeBotName: string | null;
}

export const apiClient = {
  getHealth: () =>
    request<{ status: string; service: string; phase: string; timestamp: string }>(
      '/api/v1/health',
      { requireAuth: false },
    ),

  getConfigStatus: () =>
    request<SafeConfigStatus>('/api/v1/config/status', { requireAuth: false }),

  bootstrapUser: (payload: { fullName: string; businessName?: string; workspaceName?: string }) =>
    request<{
      user: UserProfile;
      tenant: TenantWorkspace;
      membership: TenantMembership;
      notificationPreferences: UserNotificationPreference;
      created: boolean;
    }>('/api/v1/users/bootstrap', {
      method: 'POST',
      body: payload,
    }),

  getMe: () =>
    request<{
      user: UserProfile;
      tenant: TenantWorkspace | null;
      membership: TenantMembership | null;
      notificationPreferences: UserNotificationPreference;
      isSuperAdmin?: boolean;
      platform?: PlatformPublicNotice;
    }>('/api/v1/users/me'),

  updateMe: (payload: { fullName: string; avatarUrl?: string | null }) =>
    request<{ user: UserProfile }>('/api/v1/users/me', {
      method: 'PATCH',
      body: payload,
    }),

  getNotificationPreferences: () =>
    request<UserNotificationPreference>('/api/v1/users/me/notifications'),

  updateNotificationPreferences: (payload: {
    emailNotifications: boolean;
    whatsappNotifications: boolean;
    automationAlerts: boolean;
    billingAlerts: boolean;
  }) =>
    request<UserNotificationPreference>('/api/v1/users/me/notifications', {
      method: 'PATCH',
      body: payload,
    }),

  getCurrentTenant: (tenantId?: string) =>
    request<{
      tenant: TenantWorkspace;
      membership: TenantMembership;
    }>('/api/v1/tenants/current', { tenantId }),

  updateCurrentTenant: (
    payload: {
      name: string;
      businessName?: string;
      businessEmail?: string;
      website?: string;
      country?: string;
      timezone?: string;
    },
    tenantId?: string,
  ) =>
    request<{
      tenant: TenantWorkspace;
      membership: TenantMembership;
    }>('/api/v1/tenants/current', {
      method: 'PATCH',
      body: payload,
      tenantId,
    }),

  getTenantMembers: (page = 1, limit = 10, tenantId?: string) =>
    request<PaginatedResult<TenantMembership>>(
      `/api/v1/tenants/current/members?page=${page}&limit=${limit}`,
      { tenantId },
    ),

  getDashboardOverview: (tenantId?: string) =>
    request<DashboardOverviewData>('/api/v1/dashboard/overview', { tenantId }),

  getDashboardActivity: (page = 1, limit = 10, tenantId?: string) =>
    request<PaginatedResult<ActivityEvent>>(
      `/api/v1/dashboard/activity?page=${page}&limit=${limit}`,
      { tenantId },
    ),

  getEmbeddedSignupConfig: (tenantId?: string) =>
    request<MetaPublicEmbeddedSignupConfig>('/api/v1/whatsapp/embedded-signup/config', {
      tenantId,
    }),

  getManualConnectGuide: (tenantId?: string) =>
    request<ManualConnectGuide>('/api/v1/whatsapp/manual-connect/guide', { tenantId }),

  manualConnectWhatsApp: (
    payload: {
      phoneNumberId: string;
      accessToken: string;
      wabaId?: string;
      webhookVerifyToken?: string;
    },
    tenantId?: string,
  ) =>
    request<ManualConnectWhatsAppResult>('/api/v1/whatsapp/manual-connect', {
      method: 'POST',
      body: payload,
      tenantId,
    }),

  createOnboardingSession: (
    payload: {
      featureType?: 'whatsapp_embedded_signup' | 'whatsapp_business_app_onboarding';
    } = {},
    tenantId?: string,
  ) =>
    request<{
      session: WhatsAppOnboardingSessionPublic;
      state: string;
      csrfToken: string;
      config: MetaPublicEmbeddedSignupConfig;
    }>('/api/v1/whatsapp/embedded-signup/session', {
      method: 'POST',
      body: payload,
      tenantId,
    }),

  submitEmbeddedSignupCallback: (payload: EmbeddedSignupCallbackInput, tenantId?: string) =>
    request<{
      idempotent: boolean;
      session: WhatsAppOnboardingSessionPublic;
      account: WhatsAppAccountSummary | null;
    }>('/api/v1/whatsapp/embedded-signup/callback', {
      method: 'POST',
      body: payload,
      tenantId,
    }),

  getOnboardingStatus: (sessionId: string, tenantId?: string) =>
    request<{ session: WhatsAppOnboardingSessionPublic }>(
      `/api/v1/whatsapp/embedded-signup/status/${encodeURIComponent(sessionId)}`,
      { tenantId },
    ),

  getWhatsAppAccounts: (tenantId?: string) =>
    request<{
      tenantId: string;
      accounts: WhatsAppAccountSummary[];
    }>('/api/v1/whatsapp/accounts', { tenantId }),

  getWhatsAppAccountDetail: (accountId: string, tenantId?: string) =>
    request<{
      account: WhatsAppAccountSummary;
      phoneNumbers: WhatsAppPhoneNumberSummary[];
      recentWebhookEvents: WebhookEventRecord[];
    }>(`/api/v1/whatsapp/accounts/${encodeURIComponent(accountId)}`, { tenantId }),

  getWhatsAppPhoneNumbers: (accountId: string, tenantId?: string) =>
    request<{
      accountId: string;
      phoneNumbers: WhatsAppPhoneNumberSummary[];
    }>(`/api/v1/whatsapp/accounts/${encodeURIComponent(accountId)}/phone-numbers`, { tenantId }),

  getWhatsAppProfilePicture: (accountId: string, tenantId?: string) =>
    request<{
      profilePictureUrl: string | null;
    }>(`/api/v1/whatsapp/accounts/${encodeURIComponent(accountId)}/profile-picture`, {
      tenantId,
    }),

  validateWhatsAppAccount: (accountId: string, tenantId?: string) =>
    request<{
      valid: boolean;
      account: WhatsAppAccountSummary;
    }>(`/api/v1/whatsapp/accounts/${encodeURIComponent(accountId)}/validate`, {
      method: 'POST',
      tenantId,
    }),

  registerWhatsAppPhoneNumber: (
    accountId: string,
    phoneNumberId: string,
    pin: string,
    tenantId?: string,
  ) =>
    request<{
      phoneNumber: WhatsAppPhoneNumberSummary;
    }>(
      `/api/v1/whatsapp/accounts/${encodeURIComponent(accountId)}/phone-numbers/${encodeURIComponent(phoneNumberId)}/register`,
      {
        method: 'POST',
        body: { pin },
        tenantId,
      },
    ),

  disconnectWhatsAppAccount: (accountId: string, tenantId?: string) =>
    request<{ account: WhatsAppAccountSummary }>(
      `/api/v1/whatsapp/accounts/${encodeURIComponent(accountId)}`,
      {
        method: 'DELETE',
        tenantId,
      },
    ),

  getWhatsAppWebhookEvents: (
    page = 1,
    limit = 10,
    accountId?: string,
    tenantId?: string,
  ) => {
    const query = new URLSearchParams({
      page: String(page),
      limit: String(limit),
    });
    if (accountId) {
      query.set('accountId', accountId);
    }
    return request<PaginatedResult<WebhookEventRecord>>(
      `/api/v1/whatsapp/webhook-events?${query.toString()}`,
      { tenantId },
    );
  },

  getWhatsAppStatus: (tenantId?: string) =>
    request<WhatsAppStatusSummary>('/api/v1/whatsapp/status', { tenantId }),

  // Phase 4 — AI Providers, Models & AI Bots
  getAiProviders: (tenantId?: string) =>
    request<{ providers: AIProviderPublicSummary[] }>('/api/v1/ai/providers', { tenantId }),

  getAiModels: (provider?: AIProviderId, tenantId?: string) => {
    const query = provider ? `?provider=${encodeURIComponent(provider)}` : '';
    return request<{ models: AIModelDescriptor[] }>(`/api/v1/ai/models${query}`, { tenantId });
  },

  getAiModelById: (modelId: string, tenantId?: string) =>
    request<{ model: AIModelDescriptor }>(`/api/v1/ai/models/${encodeURIComponent(modelId)}`, {
      tenantId,
    }),

  getAiUsageSummary: (botId?: string, tenantId?: string) => {
    const query = botId ? `?botId=${encodeURIComponent(botId)}` : '';
    return request<{ summary: AIBotUsageSummary }>(`/api/v1/ai/usage/summary${query}`, {
      tenantId,
    });
  },

  getAiBots: (params: { status?: string; search?: string } = {}, tenantId?: string) => {
    const query = new URLSearchParams();
    if (params.status) query.set('status', params.status);
    if (params.search) query.set('search', params.search);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return request<{
      bots: AIBotSummary[];
      stats: {
        total: number;
        active: number;
        paused: number;
        draft: number;
        archived: number;
      };
    }>(`/api/v1/ai-bots${suffix}`, { tenantId });
  },

  getAvailableBotPhones: (tenantId?: string) =>
    request<{ phoneNumbers: AvailableBotPhoneNumber[] }>('/api/v1/ai-bots/available-phones', {
      tenantId,
    }),

  createAiBot: (
    payload: {
      name: string;
      description?: string;
      botType: AIBotType;
      whatsappPhoneNumberId?: string | null;
      provider: AIProviderId;
      modelId: string;
      systemPrompt: string;
      language: AISupportedLanguage;
      personality: AIBotPersonality;
      temperature: number;
      maxOutputTokens: number;
      welcomeMessage?: string;
      fallbackMessage?: string;
      responseEnabled?: boolean;
    },
    tenantId?: string,
  ) =>
    request<{ bot: AIBotSummary }>('/api/v1/ai-bots', {
      method: 'POST',
      body: payload,
      tenantId,
    }),

  getAiBotDetail: (botId: string, tenantId?: string) =>
    request<{
      bot: AIBotSummary;
      settings: AIBotSettingsRecord;
      assignments: AIBotPhoneAssignmentRecord[];
      usageSummary: AIBotUsageSummary;
      usageHistory: AIBotUsageRecord[];
    }>(`/api/v1/ai-bots/${encodeURIComponent(botId)}`, { tenantId }),

  updateAiBot: (
    botId: string,
    payload: Partial<{
      name: string;
      description: string;
      botType: AIBotType;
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
    }>,
    tenantId?: string,
  ) =>
    request<{ bot: AIBotSummary }>(`/api/v1/ai-bots/${encodeURIComponent(botId)}`, {
      method: 'PATCH',
      body: payload,
      tenantId,
    }),

  archiveAiBot: (botId: string, tenantId?: string) =>
    request<{ bot: AIBotSummary }>(`/api/v1/ai-bots/${encodeURIComponent(botId)}`, {
      method: 'DELETE',
      tenantId,
    }),

  deleteAiBot: (botId: string, tenantId?: string) =>
    request<{ bot: AIBotSummary }>(`/api/v1/ai-bots/${encodeURIComponent(botId)}/permanent`, {
      method: 'DELETE',
      tenantId,
    }),

  activateAiBot: (botId: string, tenantId?: string) =>
    request<{ bot: AIBotSummary }>(`/api/v1/ai-bots/${encodeURIComponent(botId)}/activate`, {
      method: 'POST',
      tenantId,
    }),

  pauseAiBot: (botId: string, tenantId?: string) =>
    request<{ bot: AIBotSummary }>(`/api/v1/ai-bots/${encodeURIComponent(botId)}/pause`, {
      method: 'POST',
      tenantId,
    }),

  duplicateAiBot: (botId: string, tenantId?: string) =>
    request<{ bot: AIBotSummary }>(`/api/v1/ai-bots/${encodeURIComponent(botId)}/duplicate`, {
      method: 'POST',
      tenantId,
    }),

  updateAiBotSettings: (
    botId: string,
    payload: Partial<{
      responseLanguage: AISupportedLanguage;
      detectUserLanguage: boolean;
      useConversationHistory: boolean;
      conversationHistoryLimit: number;
      responseDelaySeconds: number;
      typingIndicatorEnabled: boolean;
      welcomeMessageEnabled: boolean;
      fallbackEnabled: boolean;
      maximumResponseLength: number;
    }>,
    tenantId?: string,
  ) =>
    request<{ settings: AIBotSettingsRecord }>(
      `/api/v1/ai-bots/${encodeURIComponent(botId)}/settings`,
      {
        method: 'PATCH',
        body: payload,
        tenantId,
      },
    ),

  assignAiBotPhone: (
    botId: string,
    whatsappPhoneNumberId: string,
    isPrimary = true,
    tenantId?: string,
  ) =>
    request<{ assignment: AIBotPhoneAssignmentRecord }>(
      `/api/v1/ai-bots/${encodeURIComponent(botId)}/assignments`,
      {
        method: 'POST',
        body: { whatsappPhoneNumberId, isPrimary },
        tenantId,
      },
    ),

  unassignAiBotPhone: (botId: string, phoneNumberId: string, tenantId?: string) =>
    request<{ unassigned: boolean }>(
      `/api/v1/ai-bots/${encodeURIComponent(botId)}/assignments/${encodeURIComponent(phoneNumberId)}`,
      {
        method: 'DELETE',
        tenantId,
      },
    ),

  testAiBot: (
    botId: string,
    payload: {
      message: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    },
    tenantId?: string,
  ) =>
    request<{ result: PlaygroundTestResult }>(
      `/api/v1/ai-bots/${encodeURIComponent(botId)}/test`,
      {
        method: 'POST',
        body: payload,
        tenantId,
      },
    ),

  getAiBotUsage: (botId: string, tenantId?: string) =>
    request<{ summary: AIBotUsageSummary; records: AIBotUsageRecord[] }>(
      `/api/v1/ai-bots/${encodeURIComponent(botId)}/usage`,
      { tenantId },
    ),

  // Phase 5 — WhatsApp Conversations, Contacts & Messaging Engine
  getMessagingStatus: (tenantId?: string) =>
    request<MessagingStatusSummary>('/api/v1/whatsapp/messaging/status', { tenantId }),

  getMessagingUsage: (tenantId?: string) =>
    request<MessagingUsageSummary>('/api/v1/messaging/usage', { tenantId }),

  getMessagingJobs: (limit = 30, tenantId?: string) =>
    request<{ jobs: MessageProcessingJobRecord[] }>(
      `/api/v1/messaging/jobs?limit=${limit}`,
      { tenantId },
    ),

  getConversations: (
    params: {
      page?: number;
      limit?: number;
      status?: ConversationStatus | 'all';
      handlingMode?: ConversationHandlingMode | 'all';
      assignedAgentId?: string;
      unassignedOnly?: boolean;
      unreadOnly?: boolean;
      search?: string;
    } = {},
    tenantId?: string,
  ) => {
    const query = new URLSearchParams();
    if (params.page) query.set('page', String(params.page));
    if (params.limit) query.set('limit', String(params.limit));
    if (params.status) query.set('status', params.status);
    if (params.handlingMode) query.set('handlingMode', params.handlingMode);
    if (params.assignedAgentId) query.set('assignedAgentId', params.assignedAgentId);
    if (params.unassignedOnly) query.set('unassignedOnly', 'true');
    if (params.unreadOnly) query.set('unreadOnly', 'true');
    if (params.search) query.set('search', params.search);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return request<PaginatedResult<ConversationRecord>>(`/api/v1/conversations${suffix}`, {
      tenantId,
    });
  },

  getConversationDetail: (conversationId: string, tenantId?: string) =>
    request<{
      conversation: ConversationRecord;
      contact: ContactRecord | null;
      messages: ConversationMessageRecord[];
      serviceWindow: { active: boolean; expiresAt: string | null; remainingMs: number };
    }>(`/api/v1/conversations/${encodeURIComponent(conversationId)}`, { tenantId }),

  updateConversation: (
    conversationId: string,
    payload: {
      status?: ConversationStatus;
      handlingMode?: ConversationHandlingMode;
      markRead?: boolean;
    },
    tenantId?: string,
  ) =>
    request<{ conversation: ConversationRecord }>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}`,
      {
        method: 'PATCH',
        body: payload,
        tenantId,
      },
    ),

  updateConversationHandlingMode: (
    conversationId: string,
    handlingMode: ConversationHandlingMode,
    tenantId?: string,
  ) =>
    request<{ conversation: ConversationRecord }>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/handling-mode`,
      {
        method: 'POST',
        body: { handlingMode },
        tenantId,
      },
    ),

  closeConversation: (conversationId: string, tenantId?: string) =>
    request<{ conversation: ConversationRecord }>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/close`,
      { method: 'POST', tenantId },
    ),

  reopenConversation: (conversationId: string, tenantId?: string) =>
    request<{ conversation: ConversationRecord }>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/reopen`,
      { method: 'POST', tenantId },
    ),

  sendConversationMessage: (
    conversationId: string,
    payload:
      | { type: 'text'; content: string }
      | {
          type: 'template';
          templateName: string;
          languageCode: string;
          bodyParameters?: string[];
        },
    tenantId?: string,
  ) =>
    request<{
      conversation: ConversationRecord;
      message: ConversationMessageRecord;
    }>(`/api/v1/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: 'POST',
      body: payload,
      tenantId,
    }),

  getContacts: (
    params: {
      page?: number;
      limit?: number;
      search?: string;
      optInStatus?: ContactOptInStatus | 'all';
      leadStatus?: string;
      source?: ContactSource | 'all';
      assignedAgentId?: string;
      tags?: string[];
      archived?: 'exclude' | 'only' | 'all';
      sortBy?: ContactSortField;
      sortDir?: 'asc' | 'desc';
    } = {},
    tenantId?: string,
  ) => {
    const query = new URLSearchParams();
    if (params.page) query.set('page', String(params.page));
    if (params.limit) query.set('limit', String(params.limit));
    if (params.search) query.set('search', params.search);
    if (params.optInStatus) query.set('optInStatus', params.optInStatus);
    if (params.leadStatus) query.set('leadStatus', params.leadStatus);
    if (params.source) query.set('source', params.source);
    if (params.assignedAgentId) query.set('assignedAgentId', params.assignedAgentId);
    if (params.tags?.length) query.set('tags', params.tags.join(','));
    if (params.archived) query.set('archived', params.archived);
    if (params.sortBy) query.set('sortBy', params.sortBy);
    if (params.sortDir) query.set('sortDir', params.sortDir);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return request<PaginatedResult<ContactRecord>>(`/api/v1/contacts${suffix}`, { tenantId });
  },

  getContactStats: (tenantId?: string) =>
    request<{ stats: ContactStatsSummary }>('/api/v1/contacts/stats', { tenantId }),

  createContact: (
    payload: {
      phoneNumber: string;
      displayName?: string | null;
      email?: string | null;
      companyName?: string | null;
      source?: ContactSource;
      location?: string | null;
      leadStatus?: string;
      assignedAgentId?: string | null;
      optInStatus?: ContactOptInStatus;
      notes?: string | null;
      tags?: string[];
      customFields?: Record<string, unknown>;
    },
    tenantId?: string,
  ) =>
    request<{ contact: ContactRecord }>('/api/v1/contacts', {
      method: 'POST',
      body: payload,
      tenantId,
    }),

  getContactProfile: (contactId: string, tenantId?: string) =>
    request<ContactProfileBundle>(`/api/v1/contacts/${encodeURIComponent(contactId)}`, {
      tenantId,
    }),

  updateContact: (
    contactId: string,
    payload: {
      displayName?: string | null;
      profileName?: string | null;
      email?: string | null;
      companyName?: string | null;
      source?: ContactSource;
      location?: string | null;
      leadStatus?: string;
      assignedAgentId?: string | null;
      optInStatus?: ContactOptInStatus;
      blocked?: boolean;
      notes?: string | null;
      tags?: string[];
      customFields?: Record<string, unknown>;
    },
    tenantId?: string,
  ) =>
    request<{ contact: ContactRecord }>(`/api/v1/contacts/${encodeURIComponent(contactId)}`, {
      method: 'PATCH',
      body: payload,
      tenantId,
    }),

  deleteContact: (contactId: string, tenantId?: string) =>
    request<{ deleted: boolean }>(`/api/v1/contacts/${encodeURIComponent(contactId)}`, {
      method: 'DELETE',
      tenantId,
    }),

  archiveContact: (contactId: string, tenantId?: string) =>
    request<{ contact: ContactRecord }>(
      `/api/v1/contacts/${encodeURIComponent(contactId)}/archive`,
      { method: 'POST', tenantId },
    ),

  restoreContact: (contactId: string, tenantId?: string) =>
    request<{ contact: ContactRecord }>(
      `/api/v1/contacts/${encodeURIComponent(contactId)}/restore`,
      { method: 'POST', tenantId },
    ),

  assignContactTags: (
    contactId: string,
    payload: { tagIds?: string[]; tagNames?: string[] },
    tenantId?: string,
  ) =>
    request<{ contact: ContactRecord }>(
      `/api/v1/contacts/${encodeURIComponent(contactId)}/tags`,
      {
        method: 'POST',
        body: payload,
        tenantId,
      },
    ),

  removeContactTag: (contactId: string, tagId: string, tenantId?: string) =>
    request<{ contact: ContactRecord }>(
      `/api/v1/contacts/${encodeURIComponent(contactId)}/tags/${encodeURIComponent(tagId)}`,
      { method: 'DELETE', tenantId },
    ),

  updateContactLeadStatus: (contactId: string, leadStatus: string, tenantId?: string) =>
    request<{ contact: ContactRecord }>(
      `/api/v1/contacts/${encodeURIComponent(contactId)}/lead-status`,
      {
        method: 'PATCH',
        body: { leadStatus },
        tenantId,
      },
    ),

  updateContactConsent: (
    contactId: string,
    payload: {
      optInStatus: ContactOptInStatus;
      optInSource?: string | null;
      optOutReason?: string | null;
      suppressed?: boolean;
    },
    tenantId?: string,
  ) =>
    request<{ contact: ContactRecord; consent: ContactConsentRecord }>(
      `/api/v1/contacts/${encodeURIComponent(contactId)}/consent`,
      {
        method: 'PATCH',
        body: payload,
        tenantId,
      },
    ),

  listContactActivities: (contactId: string, tenantId?: string) =>
    request<{ activities: ContactActivityRecord[] }>(
      `/api/v1/contacts/${encodeURIComponent(contactId)}/activities`,
      { tenantId },
    ),

  listContactNotes: (contactId: string, tenantId?: string) =>
    request<{ notes: ContactNoteRecord[] }>(
      `/api/v1/contacts/${encodeURIComponent(contactId)}/notes`,
      { tenantId },
    ),

  createContactNote: (contactId: string, content: string, tenantId?: string) =>
    request<{ note: ContactNoteRecord }>(
      `/api/v1/contacts/${encodeURIComponent(contactId)}/notes`,
      {
        method: 'POST',
        body: { content },
        tenantId,
      },
    ),

  importContactsCsv: (
    payload: {
      fileName: string;
      csvContent: string;
      duplicateMode: CsvDuplicateMode;
      columnMapping: Record<string, string>;
      defaultSource?: ContactSource;
      defaultLeadStatus?: string;
      defaultTags?: string[];
      dryRun?: boolean;
    },
    tenantId?: string,
  ) =>
    request<
      | {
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
      | {
          dryRun: false;
          job: ContactImportJobRecord;
          rows: ContactImportRowRecord[];
        }
    >('/api/v1/contacts/import', {
      method: 'POST',
      body: payload,
      tenantId,
    }),

  getContactImportJob: (jobId: string, tenantId?: string) =>
    request<{ job: ContactImportJobRecord; rows: ContactImportRowRecord[] }>(
      `/api/v1/contacts/import/${encodeURIComponent(jobId)}`,
      { tenantId },
    ),

  exportContactsCsv: (
    params: {
      search?: string;
      optInStatus?: ContactOptInStatus | 'all';
      leadStatus?: string;
      source?: ContactSource | 'all';
      assignedAgentId?: string;
      tags?: string[];
      archived?: 'exclude' | 'only' | 'all';
      ids?: string[];
      customFields?: string[];
    } = {},
    tenantId?: string,
  ) => {
    const query = new URLSearchParams();
    query.set('format', 'json');
    if (params.search) query.set('search', params.search);
    if (params.optInStatus) query.set('optInStatus', params.optInStatus);
    if (params.leadStatus) query.set('leadStatus', params.leadStatus);
    if (params.source) query.set('source', params.source);
    if (params.assignedAgentId) query.set('assignedAgentId', params.assignedAgentId);
    if (params.tags?.length) query.set('tags', params.tags.join(','));
    if (params.archived) query.set('archived', params.archived);
    if (params.ids?.length) query.set('ids', params.ids.join(','));
    if (params.customFields?.length) query.set('customFields', params.customFields.join(','));
    return request<{ fileName: string; csv: string; count: number }>(
      `/api/v1/contacts/export?${query.toString()}`,
      { tenantId },
    );
  },

  listTags: (tenantId?: string) =>
    request<{ tags: TagRecord[] }>('/api/v1/contact-tags', { tenantId }),

  createTag: (
    payload: { name: string; color?: string; description?: string | null },
    tenantId?: string,
  ) =>
    request<{ tag: TagRecord }>('/api/v1/contact-tags', {
      method: 'POST',
      body: payload,
      tenantId,
    }),

  updateTag: (
    tagId: string,
    payload: { name?: string; color?: string; description?: string | null },
    tenantId?: string,
  ) =>
    request<{ tag: TagRecord }>(`/api/v1/contact-tags/${encodeURIComponent(tagId)}`, {
      method: 'PATCH',
      body: payload,
      tenantId,
    }),

  deleteTag: (tagId: string, tenantId?: string) =>
    request<{ deleted: boolean }>(`/api/v1/contact-tags/${encodeURIComponent(tagId)}`, {
      method: 'DELETE',
      tenantId,
    }),

  listCustomFields: (tenantId?: string) =>
    request<{ fields: ContactCustomFieldRecord[] }>('/api/v1/contact-custom-fields', { tenantId }),

  createCustomField: (
    payload: {
      fieldKey: string;
      label: string;
      fieldType: CustomFieldType;
      required?: boolean;
      description?: string | null;
      defaultValue?: string | null;
      options?: string[];
      displayOrder?: number;
    },
    tenantId?: string,
  ) =>
    request<{ field: ContactCustomFieldRecord }>('/api/v1/contact-custom-fields', {
      method: 'POST',
      body: payload,
      tenantId,
    }),

  updateCustomField: (
    fieldId: string,
    payload: {
      label?: string;
      required?: boolean;
      description?: string | null;
      defaultValue?: string | null;
      options?: string[];
      displayOrder?: number;
    },
    tenantId?: string,
  ) =>
    request<{ field: ContactCustomFieldRecord }>(
      `/api/v1/contact-custom-fields/${encodeURIComponent(fieldId)}`,
      {
        method: 'PATCH',
        body: payload,
        tenantId,
      },
    ),

  deleteCustomField: (fieldId: string, tenantId?: string) =>
    request<{ deleted: boolean }>(
      `/api/v1/contact-custom-fields/${encodeURIComponent(fieldId)}`,
      { method: 'DELETE', tenantId },
    ),

  getContactPipeline: (tenantId?: string) =>
    request<{ stages: LeadStatusStageConfig[]; columns: ContactPipelineColumn[] }>(
      '/api/v1/contact-pipeline',
      { tenantId },
    ),

  updatePipelineStages: (stages: LeadStatusStageConfig[], tenantId?: string) =>
    request<{ stages: LeadStatusStageConfig[] }>('/api/v1/contact-pipeline/statuses', {
      method: 'PUT',
      body: { stages },
      tenantId,
    }),

  listSegments: (tenantId?: string) =>
    request<{ segments: ContactSegmentRecord[] }>('/api/v1/contact-segments', { tenantId }),

  createSegment: (
    payload: { name: string; description?: string | null; filterRules: SegmentConditionGroup },
    tenantId?: string,
  ) =>
    request<{ segment: ContactSegmentRecord }>('/api/v1/contact-segments', {
      method: 'POST',
      body: payload,
      tenantId,
    }),

  updateSegment: (
    segmentId: string,
    payload: { name?: string; description?: string | null; filterRules?: SegmentConditionGroup },
    tenantId?: string,
  ) =>
    request<{ segment: ContactSegmentRecord }>(
      `/api/v1/contact-segments/${encodeURIComponent(segmentId)}`,
      {
        method: 'PATCH',
        body: payload,
        tenantId,
      },
    ),

  deleteSegment: (segmentId: string, tenantId?: string) =>
    request<{ deleted: boolean }>(
      `/api/v1/contact-segments/${encodeURIComponent(segmentId)}`,
      { method: 'DELETE', tenantId },
    ),

  listSegmentContacts: (segmentId: string, page = 1, limit = 25, tenantId?: string) =>
    request<{ segment: ContactSegmentRecord; result: PaginatedResult<ContactRecord> }>(
      `/api/v1/contact-segments/${encodeURIComponent(segmentId)}/contacts?page=${page}&limit=${limit}`,
      { tenantId },
    ),

  listKnowledgeBases: (tenantId?: string) =>
    request<{ knowledgeBases: KnowledgeBaseRecord[]; usage: KnowledgeBaseUsageSummary }>('/api/v1/knowledge-bases', { tenantId }),

  createKnowledgeBase: (payload: { name: string; description?: string; category?: string }, tenantId?: string) =>
    request<{ knowledgeBase: KnowledgeBaseRecord }>('/api/v1/knowledge-bases', { method: 'POST', body: payload, tenantId }),

  getKnowledgeBase: (kbId: string, tenantId?: string) =>
    request<{ knowledgeBase: KnowledgeBaseRecord; sources: KnowledgeSourceRecord[] }>(`/api/v1/knowledge-bases/${encodeURIComponent(kbId)}`, { tenantId }),

  updateKnowledgeBase: (kbId: string, payload: { name?: string; description?: string; category?: string }, tenantId?: string) =>
    request<{ knowledgeBase: KnowledgeBaseRecord }>(`/api/v1/knowledge-bases/${encodeURIComponent(kbId)}`, { method: 'PATCH', body: payload, tenantId }),

  deleteKnowledgeBase: (kbId: string, tenantId?: string) =>
    request<{ deleted: boolean }>(`/api/v1/knowledge-bases/${encodeURIComponent(kbId)}`, { method: 'DELETE', tenantId }),

  createKnowledgeSource: (kbId: string, payload: { title: string; type?: string; rawContent?: string; sourceUrl?: string }, tenantId?: string) =>
    request<{ source: KnowledgeSourceRecord }>(`/api/v1/knowledge-bases/${encodeURIComponent(kbId)}/sources`, { method: 'POST', body: payload, tenantId }),

  deleteKnowledgeSource: (kbId: string, sourceId: string, tenantId?: string) =>
    request<{ deleted: boolean }>(`/api/v1/knowledge-bases/${encodeURIComponent(kbId)}/sources/${encodeURIComponent(sourceId)}`, { method: 'DELETE', tenantId }),

  searchKnowledge: (kbId: string, payload: { query: string; similarityThreshold?: number; topK?: number }, tenantId?: string) =>
    request<{ results: KnowledgeSearchResultItem[] }>(`/api/v1/knowledge-bases/${encodeURIComponent(kbId)}/search`, { method: 'POST', body: payload, tenantId }),

  listBotKnowledgeBases: (botId: string, tenantId?: string) =>
    request<{ assignments: AIBotKnowledgeBaseRecord[] }>(`/api/v1/ai-bots/${encodeURIComponent(botId)}/knowledge-bases`, { tenantId }),

  assignBotKnowledgeBase: (botId: string, payload: { knowledgeBaseId: string; enabled?: boolean; similarityThreshold?: number; topK?: number }, tenantId?: string) =>
    request<{ assignment: AIBotKnowledgeBaseRecord }>(`/api/v1/ai-bots/${encodeURIComponent(botId)}/knowledge-bases`, { method: 'POST', body: payload, tenantId }),

  unassignBotKnowledgeBase: (botId: string, knowledgeBaseId: string, tenantId?: string) =>
    request<{ unassigned: boolean }>(`/api/v1/ai-bots/${encodeURIComponent(botId)}/knowledge-bases/${encodeURIComponent(knowledgeBaseId)}`, { method: 'DELETE', tenantId }),

  // Phase 9 — Team Management, Multi-Agent System & Shared Inbox
  listTeamMembers: (tenantId?: string) =>
    request<{ members: TenantMembership[] }>('/api/v1/team/members', { tenantId }),

  listTeamInvitations: (tenantId?: string) =>
    request<{ invitations: TenantInvitationRecord[] }>('/api/v1/team/invitations', { tenantId }),

  createTeamInvitation: (
    payload: { email: string; role: TeamRole },
    tenantId?: string,
  ) =>
    request<{
      invitation: TenantInvitationRecord;
      devInviteUrl?: string;
      emailSent?: boolean;
      emailStatus?: 'sent' | 'not_configured' | 'failed';
    }>('/api/v1/team/invitations', {
      method: 'POST',
      body: payload,
      tenantId,
    }),

  resendTeamInvitation: (invitationId: string, tenantId?: string) =>
    request<{
      invitation: TenantInvitationRecord;
      devInviteUrl?: string;
      emailSent?: boolean;
      emailStatus?: 'sent' | 'not_configured' | 'failed';
    }>(`/api/v1/team/invitations/${encodeURIComponent(invitationId)}/resend`, {
      method: 'POST',
      tenantId,
    }),

  revokeTeamInvitation: (invitationId: string, tenantId?: string) =>
    request<{ revoked: boolean }>(
      `/api/v1/team/invitations/${encodeURIComponent(invitationId)}`,
      {
        method: 'DELETE',
        tenantId,
      },
    ),

  acceptTeamInvitation: (token: string) =>
    request<{ membership: TenantMembership }>('/api/v1/team/invitations/accept', {
      method: 'POST',
      body: { token },
    }),

  updateTeamMemberRole: (memberId: string, role: TeamRole, tenantId?: string) =>
    request<{ member: TenantMembership }>(
      `/api/v1/team/members/${encodeURIComponent(memberId)}/role`,
      {
        method: 'PATCH',
        body: { role },
        tenantId,
      },
    ),

  updateTeamMemberStatus: (
    memberId: string,
    status: 'active' | 'suspended',
    tenantId?: string,
  ) =>
    request<{ member: TenantMembership }>(
      `/api/v1/team/members/${encodeURIComponent(memberId)}/status`,
      {
        method: 'PATCH',
        body: { status },
        tenantId,
      },
    ),

  removeTeamMember: (memberId: string, tenantId?: string) =>
    request<{ deleted: boolean }>(`/api/v1/team/members/${encodeURIComponent(memberId)}`, {
      method: 'DELETE',
      tenantId,
    }),

  getTeamPresence: (tenantId?: string) =>
    request<{ presence: AgentPresenceRecord[] }>('/api/v1/team/presence', { tenantId }),

  updateTeamPresence: (status: AgentPresenceStatus, tenantId?: string) =>
    request<{ presence: AgentPresenceRecord }>('/api/v1/team/presence', {
      method: 'PATCH',
      body: { status },
      tenantId,
    }),

  listAgentNotifications: (tenantId?: string) =>
    request<{ notifications: AgentNotificationRecord[] }>('/api/v1/team/notifications', {
      tenantId,
    }),

  markAgentNotificationRead: (notificationId: string, tenantId?: string) =>
    request<{ notification: AgentNotificationRecord }>(
      `/api/v1/team/notifications/${encodeURIComponent(notificationId)}/read`,
      {
        method: 'PATCH',
        tenantId,
      },
    ),

  markAllAgentNotificationsRead: (tenantId?: string) =>
    request<{ markedAllRead: boolean }>('/api/v1/team/notifications/read-all', {
      method: 'POST',
      tenantId,
    }),

  getAgentNotificationPreferences: (tenantId?: string) =>
    request<{ preferences: AgentNotificationPreferenceRecord }>(
      '/api/v1/team/notification-preferences',
      { tenantId },
    ),

  updateAgentNotificationPreferences: (
    payload: Partial<
      Pick<
        AgentNotificationPreferenceRecord,
        'emailAlerts' | 'inAppAlerts' | 'mentionAlerts' | 'assignmentAlerts'
      >
    >,
    tenantId?: string,
  ) =>
    request<{ preferences: AgentNotificationPreferenceRecord }>(
      '/api/v1/team/notification-preferences',
      {
        method: 'PATCH',
        body: payload,
        tenantId,
      },
    ),

  updateInboxConversationStatus: (
    conversationId: string,
    status: ConversationStatus,
    tenantId?: string,
  ) =>
    request<{ conversation: ConversationRecord }>(
      `/api/v1/inbox/conversations/${encodeURIComponent(conversationId)}/status`,
      {
        method: 'PATCH',
        body: { status },
        tenantId,
      },
    ),

  assignInboxConversation: (
    conversationId: string,
    payload: { agentId?: string | null; mode?: 'manual' | 'round_robin' | 'least_active' },
    tenantId?: string,
  ) =>
    request<{ assignment: ConversationAssignmentRecord | null; conversation: ConversationRecord }>(
      `/api/v1/inbox/conversations/${encodeURIComponent(conversationId)}/assign`,
      {
        method: 'POST',
        body: payload,
        tenantId,
      },
    ),

  unassignInboxConversation: (conversationId: string, tenantId?: string) =>
    request<{ assignment: null; conversation: ConversationRecord }>(
      `/api/v1/inbox/conversations/${encodeURIComponent(conversationId)}/assign`,
      {
        method: 'DELETE',
        tenantId,
      },
    ),

  listInboxAssignmentHistory: (conversationId: string, tenantId?: string) =>
    request<{ history: ConversationAssignmentHistoryRecord[] }>(
      `/api/v1/inbox/conversations/${encodeURIComponent(conversationId)}/assignment-history`,
      { tenantId },
    ),

  listInboxNotes: (conversationId: string, tenantId?: string) =>
    request<{ notes: ConversationInternalNoteRecord[] }>(
      `/api/v1/inbox/conversations/${encodeURIComponent(conversationId)}/notes`,
      { tenantId },
    ),

  createInboxNote: (
    conversationId: string,
    payload: { content: string; mentions?: string[] },
    tenantId?: string,
  ) =>
    request<{ note: ConversationInternalNoteRecord }>(
      `/api/v1/inbox/conversations/${encodeURIComponent(conversationId)}/notes`,
      {
        method: 'POST',
        body: payload,
        tenantId,
      },
    ),

  updateInboxNote: (noteId: string, content: string, tenantId?: string) =>
    request<{ note: ConversationInternalNoteRecord }>(
      `/api/v1/inbox/notes/${encodeURIComponent(noteId)}`,
      {
        method: 'PATCH',
        body: { content },
        tenantId,
      },
    ),

  deleteInboxNote: (noteId: string, tenantId?: string) =>
    request<{ deleted: boolean }>(`/api/v1/inbox/notes/${encodeURIComponent(noteId)}`, {
      method: 'DELETE',
      tenantId,
    }),

  handoverInboxConversation: (conversationId: string, reason?: string | null, tenantId?: string) =>
    request<{ handover: ConversationHandoverRecord }>(
      `/api/v1/inbox/conversations/${encodeURIComponent(conversationId)}/handover`,
      {
        method: 'POST',
        body: { reason: reason ?? null },
        tenantId,
      },
    ),

  resumeInboxAi: (conversationId: string, reason?: string | null, tenantId?: string) =>
    request<{ handover: ConversationHandoverRecord }>(
      `/api/v1/inbox/conversations/${encodeURIComponent(conversationId)}/resume-ai`,
      {
        method: 'POST',
        body: { reason: reason ?? null },
        tenantId,
      },
    ),

  listInboxHandovers: (conversationId: string, tenantId?: string) =>
    request<{ handovers: ConversationHandoverRecord[] }>(
      `/api/v1/inbox/conversations/${encodeURIComponent(conversationId)}/handovers`,
      { tenantId },
    ),

  getTeamAnalytics: (
    params: { startDate?: string; endDate?: string; agentId?: string } = {},
    tenantId?: string,
  ) => {
    const query = new URLSearchParams();
    if (params.startDate) query.set('startDate', params.startDate);
    if (params.endDate) query.set('endDate', params.endDate);
    if (params.agentId) query.set('agentId', params.agentId);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return request<{ analytics: TeamAnalyticsSummary }>(`/api/v1/inbox/analytics${suffix}`, {
      tenantId,
    });
  },

  // Platform Super Admin API
  getAdminOverview: () => request<PlatformOverviewSummary>('/api/v1/admin/overview'),

  listAdminTenants: (params: { search?: string; status?: string; plan?: string } = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.status && params.status !== 'all') query.set('status', params.status);
    if (params.plan && params.plan !== 'all') query.set('plan', params.plan);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return request<{ items: AdminTenantListItem[]; total: number }>(
      `/api/v1/admin/tenants${suffix}`,
    );
  },

  updateAdminTenant: (
    tenantId: string,
    payload: { status?: TenantStatus; subscriptionPlan?: SubscriptionPlan; reason?: string },
  ) =>
    request<{ tenant: TenantWorkspace }>(`/api/v1/admin/tenants/${encodeURIComponent(tenantId)}`, {
      method: 'PATCH',
      body: payload,
    }),

  listAdminUsers: (params: { search?: string; status?: string } = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.status && params.status !== 'all') query.set('status', params.status);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return request<{ items: AdminUserListItem[]; total: number }>(
      `/api/v1/admin/users${suffix}`,
    );
  },

  updateAdminUser: (userId: string, payload: { status?: UserStatus; reason?: string }) =>
    request<{ user: UserProfile }>(`/api/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: payload,
    }),

  getAdminSettings: () => request<PlatformSettingsRecord>('/api/v1/admin/settings'),

  updateAdminSettings: (payload: {
    allowNewSignups?: boolean;
    maintenanceMode?: boolean;
    defaultPlan?: SubscriptionPlan;
    announcementBanner?: string;
  }) =>
    request<PlatformSettingsRecord>('/api/v1/admin/settings', {
      method: 'PATCH',
      body: payload,
    }),

  listPlatformAdmins: () =>
    request<{ items: PlatformAdminRecord[]; total: number }>('/api/v1/admin/admins'),

  addPlatformAdmin: (email: string) =>
    request<{ admin: PlatformAdminRecord }>('/api/v1/admin/admins', {
      method: 'POST',
      body: { email },
    }),

  removePlatformAdmin: (adminId: string) =>
    request<{ deleted: boolean; id: string }>(
      `/api/v1/admin/admins/${encodeURIComponent(adminId)}`,
      { method: 'DELETE' },
    ),

  listAdminAuditLogs: (limit = 50) =>
    request<{ items: PlatformAuditLogRecord[]; total: number }>(
      `/api/v1/admin/audit-logs?limit=${encodeURIComponent(String(limit))}`,
    ),

  // Payoza (USD Wallet) Billing API
  getBillingPlans: (tenantId?: string) =>
    request<BillingPlansResponse>('/api/v1/billing/plans', { tenantId }),

  listBillingOrders: (tenantId?: string) =>
    request<{ items: BillingOrderRecord[]; total: number }>('/api/v1/billing/orders', {
      tenantId,
    }),

  createPayozaCheckout: (
    payload: { planId: PaidSubscriptionPlan; customerEmail?: string },
    tenantId?: string,
  ) =>
    request<{
      order: BillingOrderRecord;
      request: PayozaCheckoutRequestInfo;
      otpDashboardUrl: string;
    }>('/api/v1/billing/payoza/checkout', {
      method: 'POST',
      body: payload,
      tenantId,
    }),

  verifyPayozaOtp: (orderId: string, otp: string, tenantId?: string) =>
    request<{
      verified: boolean;
      settled: boolean;
      alreadyPaid?: boolean;
      settlement?: PayozaSettlementInfo;
      request?: PayozaCheckoutRequestInfo;
      order: BillingOrderRecord;
      subscriptionPlan?: SubscriptionPlan;
      persistedPlanToDb?: boolean;
      error?: string;
    }>(`/api/v1/billing/payoza/orders/${encodeURIComponent(orderId)}/verify-otp`, {
      method: 'POST',
      body: { otp },
      tenantId,
    }),

  pollPayozaOrderStatus: (orderId: string, tenantId?: string) =>
    request<{
      order: BillingOrderRecord;
      request?: PayozaCheckoutRequestInfo;
      settled: boolean;
      subscriptionPlan?: SubscriptionPlan;
      persistedPlanToDb?: boolean;
    }>(`/api/v1/billing/payoza/orders/${encodeURIComponent(orderId)}/status`, {
      tenantId,
    }),
};

