import { z } from 'zod';

export const USER_ROLES = ['owner', 'admin', 'manager', 'agent', 'viewer'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ['active', 'invited', 'suspended'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const INVITATION_STATUSES = ['active', 'pending', 'revoked'] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export const TENANT_STATUSES = ['active', 'suspended'] as const;
export type TenantStatus = (typeof TENANT_STATUSES)[number];

export const SUBSCRIPTION_PLANS = ['free', 'pro', 'enterprise'] as const;
export type SubscriptionPlan = (typeof SUBSCRIPTION_PLANS)[number];

export const WHATSAPP_CONNECTION_STATUSES = [
  'not_connected',
  'connecting',
  'pending',
  'connected',
  'action_required',
  'expired',
  'disconnected',
  'error',
] as const;
export type WhatsAppConnectionStatus = (typeof WHATSAPP_CONNECTION_STATUSES)[number];

export const WHATSAPP_PHONE_REGISTRATION_STATUSES = [
  'unregistered',
  'pending',
  'pin_required',
  'registered',
  'failed',
] as const;
export type WhatsAppPhoneRegistrationStatus =
  (typeof WHATSAPP_PHONE_REGISTRATION_STATUSES)[number];

export const WHATSAPP_CONNECTION_SOURCES = ['embedded_signup', 'manual'] as const;
export type WhatsAppConnectionSource = (typeof WHATSAPP_CONNECTION_SOURCES)[number];

export const ONBOARDING_SESSION_STATUSES = [
  'created',
  'in_progress',
  'completed',
  'cancelled',
  'expired',
  'failed',
] as const;
export type OnboardingSessionStatus = (typeof ONBOARDING_SESSION_STATUSES)[number];

export const WEBHOOK_PROCESSING_STATUSES = [
  'received',
  'processing',
  'processed',
  'duplicate',
  'unmatched',
  'failed',
] as const;
export type WebhookProcessingStatus = (typeof WEBHOOK_PROCESSING_STATUSES)[number];

export const BootstrapUserSchema = z.object({
  fullName: z.string().trim().min(1, 'Full name is required').max(120),
  businessName: z
    .string()
    .trim()
    .min(2, 'Business name must be at least 2 characters')
    .max(120)
    .optional(),
  workspaceName: z
    .string()
    .trim()
    .min(2, 'Workspace name must be at least 2 characters')
    .max(120)
    .optional(),
});

export const UpdateUserProfileSchema = z.object({
  fullName: z.string().trim().min(1, 'Full name is required').max(120),
  avatarUrl: z
    .union([
      z.string().trim().url('Avatar URL must be a valid URL').max(512),
      z.literal(''),
      z.null(),
    ])
    .optional()
    .transform((val) => (val === '' ? null : val)),
});

export const UpdateTenantSchema = z.object({
  name: z.string().trim().min(2, 'Workspace name must be at least 2 characters').max(120),
  businessName: z.string().trim().min(2).max(120).optional().or(z.literal('')),
  businessEmail: z
    .string()
    .trim()
    .email('Business email must be a valid email address')
    .max(320)
    .optional()
    .or(z.literal('')),
  website: z
    .string()
    .trim()
    .url('Website must be a valid URL (including https://)')
    .max(255)
    .optional()
    .or(z.literal('')),
  country: z.string().trim().max(100).optional().or(z.literal('')),
  timezone: z.string().trim().max(100).optional().or(z.literal('')),
});

export const UpdateNotificationPreferencesSchema = z.object({
  emailNotifications: z.boolean(),
  whatsappNotifications: z.boolean(),
  automationAlerts: z.boolean(),
  billingAlerts: z.boolean(),
});

export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const CreateOnboardingSessionSchema = z.object({
  featureType: z
    .enum(['whatsapp_embedded_signup', 'whatsapp_business_app_onboarding'])
    .optional()
    .default('whatsapp_embedded_signup'),
});

export const EmbeddedSignupCallbackSchema = z.object({
  sessionId: z
    .string()
    .trim()
    .min(8, 'Valid onboarding sessionId is required')
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid sessionId format'),
  state: z.string().trim().min(16, 'Valid OAuth state is required').max(256),
  csrfToken: z.string().trim().min(16, 'Valid CSRF token is required').max(256),
  outcome: z.enum(['finish', 'cancel', 'error']),
  code: z.string().trim().min(4).max(2048).optional(),
  wabaId: z
    .string()
    .trim()
    .min(4)
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .optional(),
  phoneNumberId: z
    .string()
    .trim()
    .min(4)
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .optional(),
  businessPortfolioId: z
    .string()
    .trim()
    .min(4)
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .optional(),
  currentStep: z.string().trim().max(120).optional(),
  errorMessage: z.string().trim().max(400).optional(),
  eventVersion: z.string().trim().max(32).optional(),
});

export const RegisterPhoneNumberSchema = z.object({
  pin: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Two-step verification PIN must be exactly 6 numeric digits'),
});

export const ManualConnectWhatsAppSchema = z.object({
  phoneNumberId: z
    .string()
    .trim()
    .min(4, 'Valid Meta Phone Number ID is required')
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid Phone Number ID format'),
  accessToken: z
    .string()
    .trim()
    .min(20, 'Meta access token looks too short')
    .max(4096, 'Meta access token is too long'),
  wabaId: z
    .string()
    .trim()
    .min(4)
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid WhatsApp Business Account ID format')
    .optional(),
  webhookVerifyToken: z
    .string()
    .trim()
    .min(8, 'Webhook verify token must be at least 8 characters')
    .max(256, 'Webhook verify token is too long')
    .optional(),
});

export interface UserProfile {
  id: string;
  firebaseUid: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
  avatarUrl: string | null;
  role: UserRole;
  status: UserStatus;
  defaultTenantId: string;
  lastLoginAt: string | null;
  profileUpdatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TenantWorkspace {
  id: string;
  name: string;
  businessName: string | null;
  slug: string;
  ownerId: string;
  status: TenantStatus;
  subscriptionPlan: SubscriptionPlan;
  businessEmail: string | null;
  website: string | null;
  country: string | null;
  timezone: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TenantMembership {
  id: string;
  tenantId: string;
  userId: string;
  role: UserRole;
  email: string;
  fullName: string;
  invitationStatus: InvitationStatus;
  invitationId?: string;
  joinedAt: string;
  createdAt: string;
}

export interface UserNotificationPreference {
  userId: string;
  emailNotifications: boolean;
  whatsappNotifications: boolean;
  automationAlerts: boolean;
  billingAlerts: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityEvent {
  id: string;
  tenantId: string;
  actorId: string;
  action: string;
  summary: string;
  createdAt: string;
}

export interface WhatsAppPhoneNumberSummary {
  id: string;
  tenantId: string;
  whatsappAccountId: string;
  phoneNumberId: string;
  displayPhoneNumber: string;
  verifiedName: string;
  qualityRating: string | null;
  codeVerificationStatus: string | null;
  status: string;
  registrationStatus: WhatsAppPhoneRegistrationStatus;
  pinRequired: boolean;
  lastRegisteredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsAppAccountSummary {
  id: string;
  tenantId: string;
  wabaId: string;
  businessPortfolioId: string | null;
  displayName: string;
  phoneNumber: string | null;
  phoneNumberId?: string | null;
  status: WhatsAppConnectionStatus;
  connectionStatus?: WhatsAppConnectionStatus;
  connectionSource?: WhatsAppConnectionSource;
  webhookVerifyTokenSet?: boolean;
  connectedAt: string | null;
  disconnectedAt: string | null;
  lastValidatedAt?: string | null;
  errorMessage?: string | null;
  phoneNumbers?: WhatsAppPhoneNumberSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface ManualConnectGuide {
  callbackUrl: string;
  graphApiVersion: string;
  encryptionReady: boolean;
  platformVerifyTokenConfigured: boolean;
}

export interface ManualConnectWhatsAppResult {
  account: WhatsAppAccountSummary;
  webhookVerifyTokenSet: boolean;
  guide: ManualConnectGuide;
}

export interface WhatsAppOnboardingSessionPublic {
  id: string;
  tenantId: string;
  userId: string;
  status: OnboardingSessionStatus;
  featureType: string;
  failureReason: string | null;
  currentStep: string | null;
  wabaId: string | null;
  phoneNumberId: string | null;
  expiresAt: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MetaPublicEmbeddedSignupConfig {
  configured: boolean;
  onboardingReady: boolean;
  webhookReady: boolean;
  encryptionReady: boolean;
  appId: string | null;
  configId: string | null;
  graphApiVersion: string;
  redirectUri: string | null;
  sdkUrl: string;
  sessionInfoVersion: string;
  embeddedSignupVersion: string;
  missingKeys: string[];
  missingKeysCount: number;
}

export interface WebhookEventRecord {
  id: string;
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
  errorMessage: string | null;
  receivedAt: string;
  processedAt: string | null;
}

export interface DashboardOverviewData {
  tenantId: string;
  whatsappAccounts: number;
  connectedAccounts: number;
  activeBots: number;
  messagesSent: number;
  messagesReceived: number;
  connectionStatus: WhatsAppConnectionStatus;
  subscriptionPlan: SubscriptionPlan;
  tenantStatus: TenantStatus;
  memberCount: number;
}

export interface PaginatedResult<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface SafeConfigStatus {
  environment: string;
  supabaseConfigured: boolean;
  meta: {
    configured: boolean;
    onboardingReady?: boolean;
    webhookReady?: boolean;
    graphApiVersion: string;
    missingKeysCount: number;
    embeddedSignupPhaseEnabled: boolean;
  };
  encryptionReady: boolean;
  corsConfigured: boolean;
}

export interface WhatsAppStatusSummary {
  tenantId: string;
  totalAccounts: number;
  connectedAccounts: number;
  activeBots: number;
  messagesSent: number;
  messagesReceived: number;
  connectionStatus: WhatsAppConnectionStatus;
  embeddedSignupPhaseEnabled: boolean;
  onboardingReady?: boolean;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  requestId?: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  requestId?: string;
}

// =========================================================================
// Phase 4 — Multi-Tenant AI Bot Management & AI Provider Contracts
// =========================================================================

export const AI_PROVIDER_IDS = ['gemini', 'openai', 'anthropic', 'openrouter'] as const;
export type AIProviderId = (typeof AI_PROVIDER_IDS)[number];

export const AI_PROVIDER_STATUSES = ['configured', 'unconfigured', 'disabled', 'error'] as const;
export type AIProviderStatus = (typeof AI_PROVIDER_STATUSES)[number];

export const AI_BOT_STATUSES = ['draft', 'active', 'paused', 'error', 'archived'] as const;
export type AIBotStatus = (typeof AI_BOT_STATUSES)[number];

export const AI_BOT_TYPES = [
  'customer_support',
  'sales_assistant',
  'lead_generation',
  'appointment_assistant',
  'general_assistant',
  'custom',
] as const;
export type AIBotType = (typeof AI_BOT_TYPES)[number];

export const AI_SUPPORTED_LANGUAGES = [
  'English',
  'Bengali',
  'Arabic',
  'Hindi',
  'Spanish',
  'French',
  'German',
] as const;
export type AISupportedLanguage = (typeof AI_SUPPORTED_LANGUAGES)[number];

export const AI_BOT_PERSONALITIES = [
  'professional',
  'friendly',
  'concise',
  'consultative',
  'empathetic',
] as const;
export type AIBotPersonality = (typeof AI_BOT_PERSONALITIES)[number];

export const AI_ASSIGNMENT_STATUSES = ['active', 'inactive'] as const;
export type AIAssignmentStatus = (typeof AI_ASSIGNMENT_STATUSES)[number];

export const CONVERSATION_STATUSES = ['open', 'pending', 'resolved', 'closed', 'archived'] as const;
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];

export const CONVERSATION_DIRECTIONS = ['inbound', 'outbound', 'system'] as const;
export type ConversationDirection = (typeof CONVERSATION_DIRECTIONS)[number];

export const DEFAULT_BOT_SYSTEM_PROMPT =
  'You are a helpful and professional WhatsApp customer support assistant. Answer customer questions clearly, politely, and accurately. Use the configured business information and instructions. If you do not know an answer, do not invent information. Ask a relevant follow-up question or use the configured fallback response.';

export const CreateAIBotSchema = z.object({
  name: z.string().trim().min(2, 'Bot name must be at least 2 characters').max(120),
  description: z.string().trim().max(500).optional().default(''),
  botType: z.enum(AI_BOT_TYPES).default('customer_support'),
  whatsappPhoneNumberId: z
    .union([
      z
        .string()
        .trim()
        .min(1)
        .max(128)
        .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid WhatsApp phone number identifier'),
      z.literal(''),
      z.null(),
    ])
    .optional()
    .transform((v) => (v === '' ? null : v ?? null)),
  provider: z.enum(AI_PROVIDER_IDS),
  modelId: z.string().trim().min(2, 'AI model is required').max(128),
  systemPrompt: z
    .string()
    .trim()
    .min(10, 'System prompt must be at least 10 characters')
    .max(12000, 'System prompt cannot exceed 12,000 characters'),
  language: z.enum(AI_SUPPORTED_LANGUAGES).default('English'),
  personality: z.enum(AI_BOT_PERSONALITIES).default('professional'),
  temperature: z.coerce.number().min(0).max(2).default(0.4),
  maxOutputTokens: z.coerce.number().int().min(64).max(8192).default(1024),
  welcomeMessage: z.string().trim().max(1000).optional().default(''),
  fallbackMessage: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .default(
      'I am not certain about that right now. Let me connect you with a member of our team.',
    ),
  responseEnabled: z.boolean().optional().default(true),
});

export const UpdateAIBotSchema = z.object({
  name: z.string().trim().min(2, 'Bot name must be at least 2 characters').max(120).optional(),
  description: z.string().trim().max(500).optional(),
  botType: z.enum(AI_BOT_TYPES).optional(),
  provider: z.enum(AI_PROVIDER_IDS).optional(),
  modelId: z.string().trim().min(2).max(128).optional(),
  systemPrompt: z
    .string()
    .trim()
    .min(10, 'System prompt must be at least 10 characters')
    .max(12000, 'System prompt cannot exceed 12,000 characters')
    .optional(),
  language: z.enum(AI_SUPPORTED_LANGUAGES).optional(),
  personality: z.enum(AI_BOT_PERSONALITIES).optional(),
  temperature: z.coerce.number().min(0).max(2).optional(),
  maxOutputTokens: z.coerce.number().int().min(64).max(8192).optional(),
  welcomeMessage: z.string().trim().max(1000).optional(),
  fallbackMessage: z.string().trim().max(1000).optional(),
  responseEnabled: z.boolean().optional(),
});

export const UpdateAIBotSettingsSchema = z.object({
  responseLanguage: z.enum(AI_SUPPORTED_LANGUAGES).optional(),
  detectUserLanguage: z.boolean().optional(),
  useConversationHistory: z.boolean().optional(),
  conversationHistoryLimit: z.coerce.number().int().min(1).max(50).optional(),
  responseDelaySeconds: z.coerce.number().int().min(0).max(30).optional(),
  typingIndicatorEnabled: z.boolean().optional(),
  welcomeMessageEnabled: z.boolean().optional(),
  fallbackEnabled: z.boolean().optional(),
  maximumResponseLength: z.coerce.number().int().min(50).max(4096).optional(),
});

export const CreatePhoneAssignmentSchema = z.object({
  whatsappPhoneNumberId: z
    .string()
    .trim()
    .min(1, 'WhatsApp phone number is required')
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid WhatsApp phone number identifier'),
  isPrimary: z.boolean().optional().default(true),
});

export const TestAIBotPlaygroundSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Test message cannot be empty')
    .max(4000, 'Test message cannot exceed 4,000 characters'),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(4000),
      }),
    )
    .max(20)
    .optional()
    .default([]),
});

export interface AIProviderPublicSummary {
  id: AIProviderId;
  name: string;
  configured: boolean;
  status: AIProviderStatus;
  defaultModelId: string | null;
  supportsStreaming: boolean;
  baseUrlConfigured: boolean;
  modelCount: number;
  missingConfigReason: string | null;
}

export interface AIModelDescriptor {
  id: string;
  provider: AIProviderId;
  modelId: string;
  displayName: string;
  description: string;
  capabilities: string[];
  contextWindow: number | null;
  maxOutputTokens: number | null;
  status: 'available' | 'unavailable';
  supportsStreaming: boolean;
  supportsTools: boolean;
  supportsVision: boolean;
  supportsTemperature: boolean;
  minTemperature: number;
  maxTemperature: number;
  defaultTemperature: number;
}

export interface AIBotSettingsRecord {
  id: string;
  botId: string;
  tenantId: string;
  responseLanguage: AISupportedLanguage;
  detectUserLanguage: boolean;
  useConversationHistory: boolean;
  conversationHistoryLimit: number;
  responseDelaySeconds: number;
  typingIndicatorEnabled: boolean;
  welcomeMessageEnabled: boolean;
  fallbackEnabled: boolean;
  maximumResponseLength: number;
  createdAt: string;
  updatedAt: string;
}

export interface AIBotPhoneAssignmentRecord {
  id: string;
  tenantId: string;
  botId: string;
  whatsappPhoneNumberId: string;
  displayPhoneNumber?: string | null;
  verifiedName?: string | null;
  phoneNumberStatus?: string | null;
  isPrimary: boolean;
  status: AIAssignmentStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AIBotSummary {
  id: string;
  tenantId: string;
  name: string;
  description: string;
  status: AIBotStatus;
  botType: AIBotType;
  systemPrompt: string;
  language: AISupportedLanguage;
  personality: AIBotPersonality;
  provider: AIProviderId;
  modelId: string;
  temperature: number;
  maxOutputTokens: number;
  fallbackMessage: string;
  welcomeMessage: string;
  responseEnabled: boolean;
  assignedPhoneNumberId?: string | null;
  assignedDisplayPhoneNumber?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AIBotUsageRecord {
  id: string;
  tenantId: string;
  botId: string;
  provider: AIProviderId;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCost: number;
  status: 'success' | 'error';
  createdAt: string;
}

export interface AIBotUsageSummary {
  tenantId: string;
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  estimatedCost: number;
}

export const CONVERSATION_HANDLING_MODES = [
  'AI_ACTIVE',
  'AI_PAUSED',
  'HUMAN_HANDLING',
] as const;
export type ConversationHandlingMode = (typeof CONVERSATION_HANDLING_MODES)[number];

export const DELIVERY_STATUSES = ['PENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED'] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export const MESSAGE_PROCESSING_JOB_STATUSES = [
  'RECEIVED',
  'QUEUED',
  'PROCESSING',
  'AI_GENERATING',
  'SENDING',
  'SENT',
  'DELIVERED',
  'READ',
  'FAILED',
  'SKIPPED',
] as const;
export type MessageProcessingJobStatus = (typeof MESSAGE_PROCESSING_JOB_STATUSES)[number];

export const CONTACT_OPT_IN_STATUSES = ['opted_in', 'unknown', 'opted_out'] as const;
export type ContactOptInStatus = (typeof CONTACT_OPT_IN_STATUSES)[number];

export const CONVERSATION_MESSAGE_TYPES = [
  'text',
  'image',
  'audio',
  'video',
  'document',
  'location',
  'contacts',
  'interactive',
  'button',
  'template',
  'system_notice',
  'unsupported',
] as const;
export type ConversationMessageType = (typeof CONVERSATION_MESSAGE_TYPES)[number];

export const MESSAGING_ERROR_CODES = [
  'META_AUTH_ERROR',
  'META_PERMISSION_ERROR',
  'META_RATE_LIMIT',
  'META_TEMPLATE_REQUIRED',
  'META_INVALID_RECIPIENT',
  'META_MESSAGE_REJECTED',
  'AI_PROVIDER_ERROR',
  'AI_TIMEOUT',
  'AI_RATE_LIMIT',
  'BOT_NOT_ACTIVE',
  'TENANT_NOT_RESOLVED',
  'WEBHOOK_DUPLICATE',
  'MESSAGE_PROCESSING_FAILED',
] as const;
export type MessagingErrorCode = (typeof MESSAGING_ERROR_CODES)[number];

export const CONTACT_SOURCES = ['whatsapp', 'manual', 'csv_import', 'automation', 'api'] as const;
export type ContactSource = (typeof CONTACT_SOURCES)[number];

export const DEFAULT_LEAD_STATUSES = [
  'NEW',
  'CONTACTED',
  'QUALIFIED',
  'CUSTOMER',
  'LOST',
] as const;
export type DefaultLeadStatus = (typeof DEFAULT_LEAD_STATUSES)[number];

export interface TagRecord {
  id: string;
  tenantId: string;
  name: string;
  slug: string;
  color: string;
  description: string | null;
  contactCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ContactTagSummary {
  id: string;
  name: string;
  slug: string;
  color: string;
}

export interface ContactConsentRecord {
  id: string;
  tenantId: string;
  contactId: string;
  optInStatus: ContactOptInStatus;
  optInSource: string | null;
  optInTimestamp: string | null;
  optOutTimestamp: string | null;
  optOutReason: string | null;
  suppressed: boolean;
  updatedAt: string;
  createdAt: string;
}

export interface ContactRecord {
  id: string;
  tenantId: string;
  phoneNumber: string;
  waId: string | null;
  displayName: string | null;
  profileName: string | null;
  email?: string | null;
  companyName?: string | null;
  source?: ContactSource;
  location?: string | null;
  leadStatus?: string;
  assignedAgentId?: string | null;
  assignedAgentName?: string | null;
  optInStatus: ContactOptInStatus;
  tags?: string[];
  tagObjects?: ContactTagSummary[];
  customFields?: Record<string, unknown>;
  consent?: ContactConsentRecord | null;
  lastSeenAt: string | null;
  blockedAt: string | null;
  archivedAt?: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationRecord {
  id: string;
  tenantId: string;
  botId: string | null;
  botName?: string | null;
  whatsappPhoneNumberId: string;
  displayPhoneNumber?: string | null;
  contactId: string | null;
  contactPhoneNumber: string;
  contactName?: string | null;
  assignedAgentId?: string | null;
  assignedAgentName?: string | null;
  status: ConversationStatus;
  handlingMode: ConversationHandlingMode;
  unreadCount: number;
  lastInboundMessageAt: string | null;
  serviceWindowExpiresAt: string | null;
  lastMessagePreview?: string | null;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationMessageRecord {
  id: string;
  tenantId: string;
  conversationId: string;
  direction: ConversationDirection;
  messageType: ConversationMessageType;
  content: string;
  metaMessageId: string | null;
  rawMetadata: Record<string, unknown> | null;
  deliveryStatus: DeliveryStatus | null;
  sentAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  failedAt: string | null;
  failureCode: string | null;
  provider: AIProviderId | null;
  modelId: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  createdAt: string;
}

export interface MessageProcessingJobRecord {
  id: string;
  tenantId: string;
  whatsappAccountId: string;
  whatsappPhoneNumberId: string;
  webhookEventId: string;
  metaMessageId: string;
  conversationId: string | null;
  contactId: string | null;
  status: MessageProcessingJobStatus;
  attempts: number;
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OutboundMessageAttemptRecord {
  id: string;
  tenantId: string;
  conversationId: string;
  messageId: string;
  attemptNumber: number;
  status: 'PENDING' | 'SENT' | 'FAILED';
  metaMessageId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface MessagingStatusSummary {
  tenantId: string;
  queueBackend: 'bullmq_redis' | 'in_process_async_fallback';
  redisConfigured: boolean;
  metaCloudApiVersion: string;
  connectedAccounts: number;
  activeBots: number;
  openConversations: number;
  humanHandlingConversations: number;
  recentFailedJobs: number;
}

export interface MessagingUsageSummary {
  tenantId: string;
  messagesSent: number;
  messagesReceived: number;
  aiRepliesSent: number;
  manualRepliesSent: number;
  deliveredCount: number;
  readCount: number;
  failedCount: number;
  openConversations: number;
  activeWindowConversations: number;
}

export const ListConversationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(['open', 'pending', 'resolved', 'closed', 'archived', 'all']).optional().default('all'),
  handlingMode: z.enum(['AI_ACTIVE', 'AI_PAUSED', 'HUMAN_HANDLING', 'all']).optional().default('all'),
  assignedAgentId: z.string().trim().max(128).optional(),
  unassignedOnly: z
    .union([z.literal('true'), z.literal('false'), z.boolean()])
    .optional()
    .transform((v) => v === true || v === 'true'),
  unreadOnly: z
    .union([z.literal('true'), z.literal('false'), z.boolean()])
    .optional()
    .transform((v) => v === true || v === 'true'),
  search: z.string().trim().max(120).optional().default(''),
});

export const UpdateConversationSchema = z.object({
  status: z.enum(CONVERSATION_STATUSES).optional(),
  handlingMode: z.enum(CONVERSATION_HANDLING_MODES).optional(),
  markRead: z.boolean().optional(),
});

export const UpdateHandlingModeSchema = z.object({
  handlingMode: z.enum(CONVERSATION_HANDLING_MODES),
});

export const SendConversationMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('text').default('text'),
    content: z
      .string()
      .trim()
      .min(1, 'Message content cannot be empty')
      .max(4096, 'WhatsApp text message cannot exceed 4,096 characters'),
  }),
  z.object({
    type: z.literal('template'),
    templateName: z
      .string()
      .trim()
      .min(1, 'Template name is required')
      .max(512)
      .regex(/^[a-z0-9_]+$/i, 'Invalid WhatsApp template name'),
    languageCode: z.string().trim().min(2).max(16).default('en_US'),
    bodyParameters: z.array(z.string().trim().max(1024)).max(10).optional().default([]),
  }),
]);

export const CONTACT_SORT_FIELDS = [
  'name',
  'newest',
  'oldest',
  'last_interaction',
  'lead_status',
] as const;
export type ContactSortField = (typeof CONTACT_SORT_FIELDS)[number];

export const ListContactsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(120).optional().default(''),
  optInStatus: z.enum(['opted_in', 'unknown', 'opted_out', 'all']).optional().default('all'),
  leadStatus: z.string().trim().max(60).optional().default('all'),
  source: z.enum(['whatsapp', 'manual', 'csv_import', 'automation', 'api', 'all']).optional().default('all'),
  assignedAgentId: z.string().trim().max(128).optional().default('all'),
  tags: z
    .union([z.string().trim().max(500), z.array(z.string().trim().max(60))])
    .optional()
    .transform((v) => {
      if (!v) return [];
      if (Array.isArray(v)) return v.map((t) => t.trim()).filter(Boolean);
      return v
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
    }),
  createdFrom: z.string().trim().max(64).optional(),
  createdTo: z.string().trim().max(64).optional(),
  archived: z
    .enum(['exclude', 'only', 'all'])
    .optional()
    .default('exclude'),
  sortBy: z.enum(CONTACT_SORT_FIELDS).optional().default('last_interaction'),
  sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
});

export const CreateContactSchema = z.object({
  phoneNumber: z
    .string()
    .trim()
    .min(6, 'Phone number is required')
    .max(32, 'Phone number is too long'),
  waId: z.string().trim().max(64).nullable().optional(),
  displayName: z.string().trim().max(120).nullable().optional(),
  profileName: z.string().trim().max(120).nullable().optional(),
  email: z
    .union([z.string().trim().email('Invalid email address').max(320), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v === '' ? null : v)),
  companyName: z.string().trim().max(120).nullable().optional(),
  source: z.enum(CONTACT_SOURCES).optional().default('manual'),
  location: z.string().trim().max(160).nullable().optional(),
  leadStatus: z.string().trim().min(1).max(60).optional().default('NEW'),
  assignedAgentId: z.string().trim().max(128).nullable().optional(),
  optInStatus: z.enum(CONTACT_OPT_IN_STATUSES).optional().default('unknown'),
  optInSource: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(20).optional().default([]),
  customFields: z.record(z.string(), z.unknown()).optional().default({}),
});

export const UpdateContactSchema = z.object({
  phoneNumber: z.string().trim().min(6).max(32).optional(),
  waId: z.string().trim().max(64).nullable().optional(),
  displayName: z.string().trim().max(120).nullable().optional(),
  profileName: z.string().trim().max(120).nullable().optional(),
  email: z
    .union([z.string().trim().email('Invalid email address').max(320), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v === '' ? null : v)),
  companyName: z.string().trim().max(120).nullable().optional(),
  source: z.enum(CONTACT_SOURCES).optional(),
  location: z.string().trim().max(160).nullable().optional(),
  leadStatus: z.string().trim().min(1).max(60).optional(),
  assignedAgentId: z.string().trim().max(128).nullable().optional(),
  optInStatus: z.enum(CONTACT_OPT_IN_STATUSES).optional(),
  blocked: z.boolean().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  customFields: z.record(z.string(), z.unknown()).optional(),
});

export interface PlaygroundTestResult {
  botId: string;
  reply: string;
  provider: AIProviderId;
  modelId: string;
  latencyMs: number;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCost: number;
  };
  testMode: true;
  sentToWhatsApp: false;
}

export const KNOWLEDGE_BASE_CATEGORIES = [
  'products',
  'services',
  'pricing',
  'faqs',
  'policies',
  'company_info',
  'support',
  'custom',
] as const;
export type KnowledgeBaseCategory = (typeof KNOWLEDGE_BASE_CATEGORIES)[number];

export const KNOWLEDGE_SOURCE_TYPES = [
  'pdf',
  'docx',
  'txt',
  'csv',
  'xlsx',
  'markdown',
  'url',
] as const;
export type KnowledgeSourceType = (typeof KNOWLEDGE_SOURCE_TYPES)[number];

export const KNOWLEDGE_PROCESSING_STATUSES = [
  'pending',
  'processing',
  'completed',
  'failed',
] as const;
export type KnowledgeProcessingStatus = (typeof KNOWLEDGE_PROCESSING_STATUSES)[number];

export interface KnowledgeBaseRecord {
  id: string;
  tenantId: string;
  name: string;
  description: string;
  category: KnowledgeBaseCategory;
  status: 'active' | 'archived';
  documentCount?: number;
  completedDocumentCount?: number;
  processingDocumentCount?: number;
  failedDocumentCount?: number;
  totalStorageBytes?: number;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeSourceRecord {
  id: string;
  tenantId: string;
  knowledgeBaseId: string;
  sourceType: KnowledgeSourceType;
  fileName: string | null;
  originalFileName: string | null;
  mimeType: string | null;
  fileSize: number | null;
  storageKey: string | null;
  sourceUrl: string | null;
  processingStatus: KnowledgeProcessingStatus;
  processingError: string | null;
  extractedTextLength: number;
  chunkCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeChunkRecord {
  id: string;
  tenantId: string;
  knowledgeBaseId: string;
  sourceId: string;
  chunkIndex: number;
  content: string;
  metadata?: Record<string, unknown> | null;
  tokenEstimate: number;
  embeddingModel: string | null;
  embeddingDimensions: number | null;
  createdAt: string;
}

export interface AIBotKnowledgeBaseRecord {
  id: string;
  tenantId: string;
  botId: string;
  knowledgeBaseId: string;
  knowledgeBaseName?: string;
  enabled: boolean;
  similarityThreshold: number;
  topK: number;
  maxContextChars: number;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeBaseUsageSummary {
  tenantId: string;
  totalKnowledgeBases: number;
  totalDocuments: number;
  completedDocuments: number;
  processingDocuments: number;
  failedDocuments: number;
  totalStorageBytes: number;
}

export interface KnowledgeSearchResultItem {
  chunkId: string;
  knowledgeBaseId: string;
  knowledgeBaseName?: string;
  sourceId: string;
  sourceName?: string | null;
  content: string;
  similarityScore: number;
  tokenEstimate: number;
}

export const CreateKnowledgeBaseSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  description: z.string().trim().max(500).optional().default(''),
  category: z.enum(KNOWLEDGE_BASE_CATEGORIES).optional().default('custom'),
});

export const UpdateKnowledgeBaseSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(500).optional(),
  category: z.enum(KNOWLEDGE_BASE_CATEGORIES).optional(),
  status: z.enum(['active', 'archived']).optional(),
});

export const ImportUrlKnowledgeSourceSchema = z.object({
  url: z.string().url('Must be a valid HTTP or HTTPS URL').max(1000),
  title: z.string().trim().max(200).optional(),
});

export const SearchKnowledgeSchema = z.object({
  query: z.string().trim().min(1, 'Search query cannot be empty').max(1000),
  similarityThreshold: z.coerce.number().min(0).max(1).optional().default(0.2),
  topK: z.coerce.number().int().min(1).max(20).optional().default(5),
});

export const AssignBotKnowledgeBaseSchema = z.object({
  knowledgeBaseId: z.string().trim().min(1),
  enabled: z.boolean().optional().default(true),
  similarityThreshold: z.coerce.number().min(0).max(1).optional().default(0.25),
  topK: z.coerce.number().int().min(1).max(20).optional().default(5),
  maxContextChars: z.coerce.number().int().min(200).max(16000).optional().default(4000),
});

// =========================================================================
// Phase 7 — Visual WhatsApp Automation Workflow Builder Contracts
// =========================================================================

export const AUTOMATION_STATUSES = ['draft', 'active', 'paused', 'archived'] as const;
export type AutomationStatus = (typeof AUTOMATION_STATUSES)[number];

export const AUTOMATION_TRIGGER_TYPES = [
  'trigger_inbound_message',
  'trigger_keyword_match',
  'trigger_new_contact',
  'trigger_button_reply',
  'trigger_schedule',
  // Phase 8 CRM Triggers
  'trigger_contact_created',
  'trigger_contact_updated',
  'trigger_contact_tag_added',
  'trigger_contact_tag_removed',
  'trigger_lead_status_changed',
] as const;
export type AutomationTriggerType = (typeof AUTOMATION_TRIGGER_TYPES)[number];

export const AUTOMATION_NODE_CATEGORIES = [
  'trigger',
  'condition',
  'message',
  'ai',
  'contact',
  'delay',
  'handover',
] as const;
export type AutomationNodeCategory = (typeof AUTOMATION_NODE_CATEGORIES)[number];

export const AUTOMATION_NODE_TYPES = [
  // Triggers (10)
  'trigger_inbound_message',
  'trigger_keyword_match',
  'trigger_new_contact',
  'trigger_button_reply',
  'trigger_schedule',
  'trigger_contact_created',
  'trigger_contact_updated',
  'trigger_contact_tag_added',
  'trigger_contact_tag_removed',
  'trigger_lead_status_changed',
  // Conditions (6)
  'condition_text',
  'condition_contact_attribute',
  'condition_time_window',
  'condition_intent',
  'condition_conversation_status',
  'condition_variable',
  // Messages (4)
  'action_send_text',
  'action_send_template',
  'action_send_interactive_buttons',
  'action_send_interactive_list',
  // AI & Knowledge (4)
  'action_ai_reply',
  'action_ai_summarize',
  'action_ai_extract',
  'action_kb_search',
  // Contact & Data (8)
  'action_create_contact',
  'action_update_contact',
  'action_add_tag',
  'action_remove_tag',
  'action_update_lead_status',
  'action_update_custom_field',
  'action_assign_agent',
  'action_set_variable',
  // Delays & Flow Control (4)
  'flow_delay',
  'flow_wait_for_reply',
  'flow_branch_split',
  'flow_stop',
  // Human Handover (5)
  'handover_assign_human',
  'handover_pause_ai',
  'handover_resume_ai',
  'handover_internal_note',
  'handover_close_conversation',
] as const;
export type AutomationNodeType = (typeof AUTOMATION_NODE_TYPES)[number];

export const AUTOMATION_EXECUTION_STATUSES = [
  'PENDING',
  'RUNNING',
  'WAITING',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
  'TIMED_OUT',
] as const;
export type AutomationExecutionStatus = (typeof AUTOMATION_EXECUTION_STATUSES)[number];

export const AUTOMATION_NODE_EXECUTION_STATUSES = [
  'PENDING',
  'RUNNING',
  'WAITING',
  'COMPLETED',
  'FAILED',
  'SKIPPED',
] as const;
export type AutomationNodeExecutionStatus = (typeof AUTOMATION_NODE_EXECUTION_STATUSES)[number];

export const AUTOMATION_SCHEDULE_STATUSES = [
  'PENDING',
  'EXECUTED',
  'CANCELLED',
  'FAILED',
] as const;
export type AutomationScheduleStatus = (typeof AUTOMATION_SCHEDULE_STATUSES)[number];

export interface WorkflowNodePosition {
  x: number;
  y: number;
}

export interface WorkflowNode {
  id: string;
  type: AutomationNodeType;
  category: AutomationNodeCategory;
  label: string;
  position: WorkflowNodePosition;
  config: Record<string, unknown>;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  label?: string | null;
}

export interface WorkflowDefinition {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  viewport?: { x: number; y: number; zoom: number } | null;
}

export interface WorkflowValidationError {
  code: string;
  message: string;
  nodeId?: string | null;
  edgeId?: string | null;
  field?: string | null;
}

export interface WorkflowValidationResult {
  valid: boolean;
  errors: WorkflowValidationError[];
  warnings: WorkflowValidationError[];
  nodeCount: number;
  edgeCount: number;
  triggerCount: number;
}

export interface AutomationNodePortDescriptor {
  id: string;
  label: string;
}

export interface AutomationNodeFieldSchema {
  key: string;
  label: string;
  type:
    | 'text'
    | 'textarea'
    | 'number'
    | 'boolean'
    | 'select'
    | 'string_list'
    | 'phone_select'
    | 'bot_select'
    | 'kb_select'
    | 'json_buttons'
    | 'json_sections'
    | 'json_extract_fields';
  required?: boolean;
  placeholder?: string;
  helpText?: string;
  options?: Array<{ value: string; label: string }>;
  defaultValue?: unknown;
}

export interface NodeTypeDescriptor {
  type: AutomationNodeType;
  category: AutomationNodeCategory;
  title: string;
  description: string;
  inputs: AutomationNodePortDescriptor[];
  outputs: AutomationNodePortDescriptor[];
  defaultConfig: Record<string, unknown>;
  fields: AutomationNodeFieldSchema[];
}

export interface AutomationRecord {
  id: string;
  tenantId: string;
  name: string;
  description: string;
  status: AutomationStatus;
  triggerType: AutomationTriggerType;
  whatsappPhoneNumberId: string | null;
  priority: number;
  activeVersionId: string | null;
  latestVersionNumber: number;
  draftDefinition: WorkflowDefinition;
  executionCount: number;
  lastExecutedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationVersionRecord {
  id: string;
  tenantId: string;
  automationId: string;
  versionNumber: number;
  definition: WorkflowDefinition;
  checksum: string;
  isPublished: boolean;
  publishedBy: string;
  publishedAt: string;
  createdAt: string;
}

export interface AutomationTriggerRecord {
  id: string;
  tenantId: string;
  automationId: string;
  versionId: string;
  triggerType: AutomationTriggerType;
  whatsappPhoneNumberId: string | null;
  keywords: string[];
  matchType: string | null;
  caseSensitive: boolean;
  buttonIds: string[];
  isActive: boolean;
  priority: number;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationExecutionRecord {
  id: string;
  tenantId: string;
  automationId: string;
  automationName?: string;
  versionId: string;
  versionNumber?: number;
  triggerEventId: string;
  triggerType: AutomationTriggerType;
  conversationId: string | null;
  contactId: string | null;
  whatsappPhoneNumberId: string | null;
  isTestRun: boolean;
  status: AutomationExecutionStatus;
  currentNodeId: string | null;
  stepCount: number;
  contextSnapshot: Record<string, unknown>;
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationNodeExecutionRecord {
  id: string;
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
}

export interface AutomationScheduleRecord {
  id: string;
  tenantId: string;
  automationId: string;
  executionId: string;
  nodeId: string;
  nextRunAt: string;
  status: AutomationScheduleStatus;
  jobId: string | null;
  deferredReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationQueueStatus {
  queueBackend: 'bullmq_redis' | 'in_process_async_fallback';
  redisConfigured: boolean;
  productionSchedulingActive: boolean;
  queues: {
    trigger: string;
    execution: string;
    delay: string;
    retry: string;
  };
  pendingInProcessJobs: number;
}

export const WorkflowNodeSchema = z.object({
  id: z.string().trim().min(1).max(80),
  type: z.enum(AUTOMATION_NODE_TYPES),
  category: z.enum(AUTOMATION_NODE_CATEGORIES),
  label: z.string().trim().min(1).max(120),
  position: z.object({
    x: z.number().finite(),
    y: z.number().finite(),
  }),
  config: z.record(z.string(), z.unknown()).default({}),
});

export const WorkflowEdgeSchema = z.object({
  id: z.string().trim().min(1).max(120),
  source: z.string().trim().min(1).max(80),
  target: z.string().trim().min(1).max(80),
  sourceHandle: z.string().trim().max(64).nullable().optional(),
  targetHandle: z.string().trim().max(64).nullable().optional(),
  label: z.string().trim().max(80).nullable().optional(),
});

export const WorkflowDefinitionSchema = z.object({
  nodes: z.array(WorkflowNodeSchema).max(100),
  edges: z.array(WorkflowEdgeSchema).max(200),
  viewport: z
    .object({
      x: z.number().finite(),
      y: z.number().finite(),
      zoom: z.number().finite().min(0.1).max(4),
    })
    .nullable()
    .optional(),
});

export const CreateAutomationSchema = z.object({
  name: z.string().trim().min(2, 'Workflow name must be at least 2 characters').max(120),
  description: z.string().trim().max(500).optional().default(''),
  whatsappPhoneNumberId: z
    .union([
      z
        .string()
        .trim()
        .min(1)
        .max(128)
        .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid WhatsApp phone number identifier'),
      z.literal(''),
      z.null(),
    ])
    .optional()
    .transform((v) => (v === '' ? null : v ?? null)),
  priority: z.coerce.number().int().min(1).max(1000).optional().default(100),
  definition: WorkflowDefinitionSchema.optional(),
});

export const UpdateAutomationSchema = z.object({
  name: z.string().trim().min(2, 'Workflow name must be at least 2 characters').max(120).optional(),
  description: z.string().trim().max(500).optional(),
  whatsappPhoneNumberId: z
    .union([
      z
        .string()
        .trim()
        .min(1)
        .max(128)
        .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid WhatsApp phone number identifier'),
      z.literal(''),
      z.null(),
    ])
    .optional()
    .transform((v) => (v === '' ? null : v)),
  priority: z.coerce.number().int().min(1).max(1000).optional(),
  definition: WorkflowDefinitionSchema.optional(),
});

export const ValidateAutomationSchema = z.object({
  definition: WorkflowDefinitionSchema.optional(),
});

export const TestAutomationSchema = z.object({
  inboundMessage: z
    .string()
    .trim()
    .min(1, 'Test inbound message cannot be empty')
    .max(4000),
  messageType: z.enum(['text', 'interactive', 'button']).optional().default('text'),
  contactPhoneNumber: z.string().trim().max(40).optional().default('+15550001234'),
  contactName: z.string().trim().max(120).optional().default('Test Customer'),
  buttonId: z.string().trim().max(120).optional(),
  variables: z.record(z.string(), z.string().max(1000)).optional().default({}),
  definition: WorkflowDefinitionSchema.optional(),
});

export const ListAutomationsQuerySchema = z.object({
  status: z.enum(['draft', 'active', 'paused', 'archived', 'all']).optional().default('all'),
  search: z.string().trim().max(120).optional().default(''),
});

export const ListExecutionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  status: z
    .enum(['PENDING', 'RUNNING', 'WAITING', 'COMPLETED', 'FAILED', 'CANCELLED', 'TIMED_OUT', 'all'])
    .optional()
    .default('all'),
});

// =========================================================================
// Phase 8 — Contact Management & CRM Contracts
// =========================================================================

export const CUSTOM_FIELD_TYPES = [
  'text',
  'number',
  'email',
  'phone',
  'date',
  'boolean',
  'single_select',
  'multi_select',
  'url',
] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

export interface ContactCustomFieldRecord {
  id: string;
  tenantId: string;
  fieldKey: string;
  label: string;
  fieldType: CustomFieldType;
  required: boolean;
  description: string | null;
  defaultValue: string | null;
  options: string[];
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface ContactCustomFieldValueRecord {
  id: string;
  tenantId: string;
  contactId: string;
  fieldId: string;
  fieldKey: string;
  valueJson: string;
  createdAt: string;
  updatedAt: string;
}

export interface ContactNoteRecord {
  id: string;
  tenantId: string;
  contactId: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export const CONTACT_ACTIVITY_TYPES = [
  'created',
  'updated',
  'tag_added',
  'tag_removed',
  'lead_status_changed',
  'custom_field_updated',
  'agent_assigned',
  'note_added',
  'consent_updated',
  'archived',
  'restored',
  'csv_imported',
  'whatsapp_message',
] as const;
export type ContactActivityType = (typeof CONTACT_ACTIVITY_TYPES)[number];

export interface ContactActivityRecord {
  id: string;
  tenantId: string;
  contactId: string;
  actorId: string;
  actorType: 'user' | 'automation' | 'webhook' | 'import' | 'system';
  actorName: string;
  activityType: ContactActivityType;
  summary: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ContactAssignmentRecord {
  id: string;
  tenantId: string;
  contactId: string;
  assignedToUserId: string;
  assignedByUserId: string;
  assignedToName: string;
  createdAt: string;
  updatedAt: string;
}

export interface LeadStatusStageConfig {
  key: string;
  label: string;
  color: string;
  order: number;
  isDefault: boolean;
}

export interface ContactPipelineColumn {
  stage: LeadStatusStageConfig;
  count: number;
  contacts: ContactRecord[];
}

export const SEGMENT_CONDITION_FIELDS = [
  'leadStatus',
  'tag',
  'source',
  'createdAt',
  'lastSeenAt',
  'assignedAgentId',
  'hasEmail',
  'optInStatus',
  'blocked',
  'archived',
  'customField',
] as const;
export type SegmentConditionField = (typeof SEGMENT_CONDITION_FIELDS)[number];

export const SEGMENT_OPERATORS = [
  'equals',
  'not_equals',
  'contains',
  'not_contains',
  'in',
  'not_in',
  'gt',
  'lt',
  'before',
  'after',
  'is_set',
  'is_empty',
] as const;
export type SegmentOperator = (typeof SEGMENT_OPERATORS)[number];

export interface SegmentRuleCondition {
  id: string;
  field: SegmentConditionField;
  customFieldKey?: string;
  operator: SegmentOperator;
  value?: string | string[] | boolean | number | null;
}

export interface SegmentConditionGroup {
  logic: 'AND' | 'OR';
  conditions: SegmentRuleCondition[];
}

export interface ContactSegmentRecord {
  id: string;
  tenantId: string;
  name: string;
  description: string | null;
  filterRules: SegmentConditionGroup;
  contactCount?: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export const CSV_DUPLICATE_MODES = ['skip', 'update', 'new_only'] as const;
export type CsvDuplicateMode = (typeof CSV_DUPLICATE_MODES)[number];

export const IMPORT_JOB_STATUSES = ['pending', 'processing', 'completed', 'failed'] as const;
export type ImportJobStatus = (typeof IMPORT_JOB_STATUSES)[number];

export interface ContactImportJobRecord {
  id: string;
  tenantId: string;
  fileName: string;
  duplicateMode: CsvDuplicateMode;
  status: ImportJobStatus;
  queueMode: 'bullmq_redis' | 'synchronous_fallback';
  totalRows: number;
  processedRows: number;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  failedCount: number;
  errorSummary: string | null;
  createdBy: string;
  createdAt: string;
  completedAt: string | null;
  updatedAt: string;
}

export interface ContactImportRowRecord {
  id: string;
  tenantId: string;
  jobId: string;
  rowNumber: number;
  phoneNumber: string | null;
  status: 'created' | 'updated' | 'skipped' | 'failed';
  contactId: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface ContactStatsSummary {
  total: number;
  optedIn: number;
  optedOut: number;
  blocked: number;
  archived: number;
  byLeadStatus: Record<string, number>;
}

export interface ContactProfileBundle {
  contact: ContactRecord;
  tags: TagRecord[];
  customFieldDefinitions: ContactCustomFieldRecord[];
  notes: ContactNoteRecord[];
  activities: ContactActivityRecord[];
  conversations: Array<{
    conversation: ConversationRecord;
    messages: ConversationMessageRecord[];
  }>;
  consent: ContactConsentRecord | null;
}

export const TAG_COLOR_OPTIONS = [
  '#047857', // emerald
  '#0369a1', // sky
  '#4338ca', // indigo
  '#7c3aed', // violet
  '#be123c', // rose
  '#b45309', // amber
  '#475569', // slate
  '#0f766e', // teal
] as const;

export const CreateTagSchema = z.object({
  name: z.string().trim().min(1, 'Tag name is required').max(60),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a 6-digit hex code')
    .optional()
    .default('#047857'),
  description: z.string().trim().max(240).nullable().optional(),
});

export const UpdateTagSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a 6-digit hex code')
    .optional(),
  description: z.string().trim().max(240).nullable().optional(),
});

export const AssignContactTagsSchema = z.object({
  tagIds: z.array(z.string().trim().min(1).max(128)).min(1).max(20).optional(),
  tagNames: z.array(z.string().trim().min(1).max(60)).min(1).max(20).optional(),
});

export const CreateCustomFieldSchema = z.object({
  fieldKey: z
    .string()
    .trim()
    .min(1, 'Field key is required')
    .max(64)
    .regex(/^[a-z][a-z0-9_]*$/, 'Field key must start with a lowercase letter and use only lowercase letters, numbers, and underscores'),
  label: z.string().trim().min(1, 'Label is required').max(80),
  fieldType: z.enum(CUSTOM_FIELD_TYPES),
  required: z.boolean().optional().default(false),
  description: z.string().trim().max(240).nullable().optional(),
  defaultValue: z.string().trim().max(240).nullable().optional(),
  options: z.array(z.string().trim().min(1).max(80)).max(50).optional().default([]),
  displayOrder: z.coerce.number().int().min(0).max(999).optional().default(0),
});

export const UpdateCustomFieldSchema = z.object({
  label: z.string().trim().min(1).max(80).optional(),
  required: z.boolean().optional(),
  description: z.string().trim().max(240).nullable().optional(),
  defaultValue: z.string().trim().max(240).nullable().optional(),
  options: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
  displayOrder: z.coerce.number().int().min(0).max(999).optional(),
});

export const CreateContactNoteSchema = z.object({
  content: z.string().trim().min(1, 'Note content is required').max(2000),
});

export const UpdateLeadStatusSchema = z.object({
  leadStatus: z.string().trim().min(1, 'Lead status is required').max(60),
});

export const UpdatePipelineStagesSchema = z.object({
  stages: z
    .array(
      z.object({
        key: z
          .string()
          .trim()
          .min(1)
          .max(40)
          .regex(/^[A-Z0-9_]+$/, 'Stage key must be uppercase alphanumeric with underscores'),
        label: z.string().trim().min(1).max(60),
        color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default('#475569'),
        order: z.coerce.number().int().min(0).max(100),
        isDefault: z.boolean().optional().default(false),
      }),
    )
    .min(1)
    .max(20),
});

export const UpdateContactConsentSchema = z.object({
  optInStatus: z.enum(CONTACT_OPT_IN_STATUSES),
  optInSource: z.string().trim().max(120).nullable().optional(),
  optOutReason: z.string().trim().max(300).nullable().optional(),
  suppressed: z.boolean().optional(),
});

export const SegmentRuleConditionSchema = z.object({
  id: z.string().trim().min(1).max(80),
  field: z.enum(SEGMENT_CONDITION_FIELDS),
  customFieldKey: z.string().trim().max(64).optional(),
  operator: z.enum(SEGMENT_OPERATORS),
  value: z.union([z.string().max(300), z.array(z.string().max(120)).max(30), z.boolean(), z.number(), z.null()]).optional(),
});

export const SegmentConditionGroupSchema = z.object({
  logic: z.enum(['AND', 'OR']).default('AND'),
  conditions: z.array(SegmentRuleConditionSchema).max(25).default([]),
});

export const CreateContactSegmentSchema = z.object({
  name: z.string().trim().min(1, 'Segment name is required').max(120),
  description: z.string().trim().max(300).nullable().optional(),
  filterRules: SegmentConditionGroupSchema,
});

export const UpdateContactSegmentSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(300).nullable().optional(),
  filterRules: SegmentConditionGroupSchema.optional(),
});

export const ImportCsvContactsSchema = z.object({
  fileName: z.string().trim().min(1).max(180).default('contacts.csv'),
  csvContent: z
    .string()
    .min(1, 'CSV content cannot be empty')
    .max(5_000_000, 'CSV file exceeds 5 MB limit'),
  duplicateMode: z.enum(CSV_DUPLICATE_MODES).default('skip'),
  columnMapping: z.record(z.string(), z.string()).default({}),
  defaultSource: z.enum(CONTACT_SOURCES).optional().default('csv_import'),
  defaultLeadStatus: z.string().trim().max(60).optional().default('NEW'),
  defaultTags: z.array(z.string().trim().min(1).max(60)).max(10).optional().default([]),
  dryRun: z.boolean().optional().default(false),
});

export const TEAM_ROLES = ['owner', 'admin', 'manager', 'agent', 'viewer'] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

export const INVITATION_RECORD_STATUSES = ['pending', 'accepted', 'revoked', 'expired'] as const;
export type InvitationRecordStatus = (typeof INVITATION_RECORD_STATUSES)[number];

export interface TenantInvitationRecord {
  id: string;
  tenantId: string;
  email: string;
  role: TeamRole;
  tokenHash: string;
  status: InvitationRecordStatus;
  expiresAt: string;
  invitedBy: string;
  devInviteUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationAssignmentRecord {
  id: string;
  tenantId: string;
  conversationId: string;
  agentId: string;
  agentName: string | null;
  assignedBy: string;
  assignmentMode: 'manual' | 'round_robin' | 'least_active';
  assignedAt: string;
}

export interface ConversationAssignmentHistoryRecord {
  id: string;
  tenantId: string;
  conversationId: string;
  previousAgentId: string | null;
  newAgentId: string | null;
  changedBy: string;
  reason: string | null;
  createdAt: string;
}

export interface ConversationInternalNoteRecord {
  id: string;
  tenantId: string;
  conversationId: string;
  authorId: string;
  authorName: string;
  content: string;
  mentions: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ConversationHandoverRecord {
  id: string;
  tenantId: string;
  conversationId: string;
  action: 'ai_paused' | 'human_takeover' | 'resume_ai';
  actorId: string;
  actorName: string;
  reason: string | null;
  createdAt: string;
}

export const AGENT_PRESENCE_STATUSES = ['online', 'offline', 'busy', 'away'] as const;
export type AgentPresenceStatus = (typeof AGENT_PRESENCE_STATUSES)[number];

export interface AgentPresenceRecord {
  userId: string;
  tenantId: string;
  status: AgentPresenceStatus;
  lastHeartbeatAt: string;
  assignedCount: number;
  openCount: number;
  updatedAt: string;
}

export interface AgentNotificationRecord {
  id: string;
  tenantId: string;
  userId: string;
  title: string;
  message: string;
  category: 'assignment' | 'mention' | 'handover' | 'invitation' | 'system';
  referenceId: string | null;
  read: boolean;
  createdAt: string;
}

export interface AgentNotificationPreferenceRecord {
  userId: string;
  tenantId: string;
  emailAlerts: boolean;
  inAppAlerts: boolean;
  mentionAlerts: boolean;
  assignmentAlerts: boolean;
  updatedAt: string;
}

export interface TeamAuditLogRecord {
  id: string;
  tenantId: string;
  actorId: string;
  actorName: string;
  action: string;
  summary: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export const CreateInvitationSchema = z.object({
  email: z.string().trim().email('Valid email address is required').max(320),
  role: z.enum(TEAM_ROLES).default('agent'),
});

export const AcceptInvitationSchema = z.object({
  token: z.string().trim().min(10, 'Invitation token is required').max(256),
});

export const UpdateMemberRoleSchema = z.object({
  role: z.enum(TEAM_ROLES),
});

export const UpdateMemberStatusSchema = z.object({
  status: z.enum(['active', 'suspended']),
});

export const AssignConversationSchema = z.object({
  agentId: z.string().trim().max(128).nullable().optional(),
  mode: z.enum(['manual', 'round_robin', 'least_active']).optional().default('manual'),
});

export const CreateInternalNoteSchema = z.object({
  content: z.string().trim().min(1, 'Note content cannot be empty').max(2000),
  mentions: z.array(z.string().trim().max(128)).max(10).optional().default([]),
});

export const UpdateInternalNoteSchema = z.object({
  content: z.string().trim().min(1, 'Note content cannot be empty').max(2000),
});

export const ConversationHandoverSchema = z.object({
  reason: z.string().trim().max(300).nullable().optional(),
});

export const UpdatePresenceSchema = z.object({
  status: z.enum(AGENT_PRESENCE_STATUSES),
});

export const UpdateAgentNotificationPreferenceSchema = z.object({
  emailAlerts: z.boolean().optional(),
  inAppAlerts: z.boolean().optional(),
  mentionAlerts: z.boolean().optional(),
  assignmentAlerts: z.boolean().optional(),
});

export const TeamAnalyticsQuerySchema = z.object({
  startDate: z.string().trim().max(40).optional(),
  endDate: z.string().trim().max(40).optional(),
  agentId: z.string().trim().max(128).optional(),
});

export const UpdateInboxConversationStatusSchema = z.object({
  status: z
    .string()
    .trim()
    .transform((val) => val.toLowerCase())
    .pipe(z.enum(CONVERSATION_STATUSES)),
});

export interface TeamAnalyticsSummary {
  totalConversations: number;
  openConversations: number;
  pendingConversations: number;
  resolvedConversations: number;
  closedConversations: number;
  conversationsAssigned: number;
  conversationsResolved: number;
  aiHandledCount: number;
  humanTakeoverCount: number;
  avgFirstResponseMinutes: number;
  avgResolutionMinutes: number;
  workloadByAgent: Array<{
    agentId: string;
    name: string;
    assignedCount: number;
    resolvedCount: number;
  }>;
  messageVolume: { incoming: number; outgoing: number };
}

// =========================================================================
// Platform Super Admin Panel Contracts
// =========================================================================

export interface PlatformSettingsRecord {
  id: string;
  allowNewSignups: boolean;
  maintenanceMode: boolean;
  defaultPlan: SubscriptionPlan;
  announcementBanner: string;
  updatedBy: string;
  updatedAt: string;
}

export interface PlatformAdminRecord {
  id: string;
  email: string;
  uid: string | null;
  source: 'env' | 'database';
  addedByEmail: string;
  createdAt: string;
}

export interface PlatformAuditLogRecord {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: 'tenant' | 'user' | 'settings' | 'admin';
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface AdminTenantListItem extends TenantWorkspace {
  ownerEmail: string | null;
  ownerName: string | null;
}

export interface AdminUserListItem extends UserProfile {
  workspaceName: string | null;
  workspaceStatus: TenantStatus | null;
}

export interface PlatformOverviewSummary {
  totalTenants: number;
  activeTenants: number;
  suspendedTenants: number;
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  verifiedUsers: number;
  planBreakdown: Record<SubscriptionPlan, number>;
  platformAdminsCount: number;
  settings: PlatformSettingsRecord;
  recentAuditLogs: PlatformAuditLogRecord[];
}

export const AdminUpdateTenantSchema = z.object({
  status: z.enum(TENANT_STATUSES).optional(),
  subscriptionPlan: z.enum(SUBSCRIPTION_PLANS).optional(),
  reason: z.string().trim().max(240).optional(),
});

export const AdminUpdateUserSchema = z.object({
  status: z.enum(USER_STATUSES).optional(),
  reason: z.string().trim().max(240).optional(),
});

export const AdminUpdatePlatformSettingsSchema = z.object({
  allowNewSignups: z.boolean().optional(),
  maintenanceMode: z.boolean().optional(),
  defaultPlan: z.enum(SUBSCRIPTION_PLANS).optional(),
  announcementBanner: z.string().trim().max(300).optional(),
});

export const AdminAddPlatformAdminSchema = z.object({
  email: z.string().trim().email('Valid email address is required').max(320),
});

export interface PlatformPublicNotice {
  allowNewSignups: boolean;
  maintenanceMode: boolean;
  defaultPlan: SubscriptionPlan;
  announcementBanner: string;
}

export interface PlanEntitlements {
  id: SubscriptionPlan;
  label: string;
  priceUsd: string;
  maxWhatsAppNumbers: number;
  maxAiBots: number;
  maxKnowledgeBases: number;
  maxAutomations: number;
  maxTeamMembers: number;
  maxContacts: number;
  description: string;
}

export const PLAN_ENTITLEMENTS: Record<SubscriptionPlan, PlanEntitlements> = {
  free: {
    id: 'free',
    label: 'Free',
    priceUsd: '0.00',
    maxWhatsAppNumbers: 1,
    maxAiBots: 2,
    maxKnowledgeBases: 2,
    maxAutomations: 0,
    maxTeamMembers: 3,
    maxContacts: 1000,
    description: 'Starter plan for testing WhatsApp Cloud API messaging and AI bots.',
  },
  pro: {
    id: 'pro',
    label: 'Pro',
    priceUsd: '25.00',
    maxWhatsAppNumbers: 5,
    maxAiBots: 10,
    maxKnowledgeBases: 10,
    maxAutomations: 0,
    maxTeamMembers: 15,
    maxContacts: 25000,
    description: 'Growing teams running AI bots, knowledge bases, CRM, and shared inbox.',
  },
  enterprise: {
    id: 'enterprise',
    label: 'Enterprise',
    priceUsd: '99.00',
    maxWhatsAppNumbers: 25,
    maxAiBots: 50,
    maxKnowledgeBases: 50,
    maxAutomations: 0,
    maxTeamMembers: 100,
    maxContacts: 250000,
    description: 'High-volume multi-number operations with expanded team and contact limits.',
  },
};

export function getPlanEntitlements(plan: SubscriptionPlan | string | undefined): PlanEntitlements {
  if (plan === 'pro' || plan === 'enterprise') {
    return PLAN_ENTITLEMENTS[plan];
  }
  return PLAN_ENTITLEMENTS.free;
}

// =========================================================================
// Payoza (USD Wallet) Billing & Checkout Contracts
// =========================================================================

export const BILLING_ORDER_STATUSES = [
  'awaiting_otp',
  'otp_generated',
  'otp_verified',
  'paid',
  'expired',
  'locked',
  'failed',
] as const;
export type BillingOrderStatus = (typeof BILLING_ORDER_STATUSES)[number];

export const PAID_SUBSCRIPTION_PLANS = ['pro', 'enterprise'] as const;
export type PaidSubscriptionPlan = (typeof PAID_SUBSCRIPTION_PLANS)[number];

export const PAYOZA_OTP_DASHBOARD_URL = 'https://payoza.onrender.com/dashboard?tab=otp-requests';

export const CreatePayozaCheckoutSchema = z.object({
  planId: z.enum(PAID_SUBSCRIPTION_PLANS),
  customerEmail: z
    .string()
    .trim()
    .email('Please enter a valid Payoza account email address')
    .max(320)
    .optional(),
});

export const VerifyPayozaOtpSchema = z.object({
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'OTP must be exactly 6 digits'),
});

export interface BillingOrderRecord {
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
  paymentId: string | null;
  transactionId: string | null;
  receiptNumber: string | null;
  webhookStatus: string | null;
  lastError: string | null;
  settledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PayozaSettlementInfo {
  attempted: boolean;
  settled: boolean;
  paymentId?: string | null;
  transactionId?: string | null;
  receiptNumber?: string | null;
  webhookStatus?: string | null;
  error?: string | null;
}

export interface PayozaCheckoutRequestInfo {
  requestId: string;
  status: string;
  amountMinor?: number;
  currency?: string;
  expiresAtUtc?: string | null;
  otpExpiresAtUtc?: string | null;
  paymentId?: string | null;
  transactionId?: string | null;
  receiptNumber?: string | null;
}

export interface BillingPlansResponse {
  provider: 'payoza';
  providerLabel: string;
  websiteId: string;
  otpDashboardUrl: string;
  webhookConfigured: boolean;
  plans: PlanEntitlements[];
  currentPlan: SubscriptionPlan;
  canManageBilling: boolean;
}
