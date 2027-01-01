-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('owner', 'admin', 'manager', 'agent', 'viewer');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('active', 'invited', 'suspended');

-- CreateEnum
CREATE TYPE "TenantStatus" AS ENUM ('active', 'suspended');

-- CreateEnum
CREATE TYPE "SubscriptionPlan" AS ENUM ('free', 'pro', 'enterprise');

-- CreateEnum
CREATE TYPE "PaidSubscriptionPlan" AS ENUM ('pro', 'enterprise');

-- CreateEnum
CREATE TYPE "TenantMemberRole" AS ENUM ('owner', 'admin', 'manager', 'agent', 'viewer');

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('active', 'pending', 'revoked');

-- CreateEnum
CREATE TYPE "MetaConfigurationStatus" AS ENUM ('unconfigured', 'partial', 'ready');

-- CreateEnum
CREATE TYPE "WhatsAppAccountStatus" AS ENUM ('not_connected', 'connecting', 'pending', 'connected', 'action_required', 'expired', 'disconnected', 'error');

-- CreateEnum
CREATE TYPE "WhatsAppPhoneStatus" AS ENUM ('pending', 'verified', 'disconnected');

-- CreateEnum
CREATE TYPE "WhatsAppPhoneRegistrationStatus" AS ENUM ('unregistered', 'pending', 'pin_required', 'registered', 'failed');

-- CreateEnum
CREATE TYPE "OnboardingSessionStatus" AS ENUM ('created', 'in_progress', 'completed', 'cancelled', 'expired', 'failed');

-- CreateEnum
CREATE TYPE "WebhookProcessingStatus" AS ENUM ('received', 'processing', 'processed', 'duplicate', 'unmatched', 'failed');

-- CreateEnum
CREATE TYPE "AIProviderType" AS ENUM ('gemini', 'openai', 'anthropic', 'openrouter');

-- CreateEnum
CREATE TYPE "AIProviderStatus" AS ENUM ('configured', 'unconfigured', 'disabled', 'error');

-- CreateEnum
CREATE TYPE "AIBotStatus" AS ENUM ('draft', 'active', 'paused', 'error', 'archived');

-- CreateEnum
CREATE TYPE "AIBotType" AS ENUM ('customer_support', 'sales_assistant', 'lead_generation', 'appointment_assistant', 'general_assistant', 'custom');

-- CreateEnum
CREATE TYPE "AIBotPersonality" AS ENUM ('professional', 'friendly', 'concise', 'consultative', 'empathetic');

-- CreateEnum
CREATE TYPE "AIAssignmentStatus" AS ENUM ('active', 'inactive');

-- CreateEnum
CREATE TYPE "AIBotUsageStatus" AS ENUM ('success', 'error');

-- CreateEnum
CREATE TYPE "ConversationStatus" AS ENUM ('open', 'pending', 'resolved', 'closed', 'archived');

-- CreateEnum
CREATE TYPE "ConversationDirection" AS ENUM ('inbound', 'outbound', 'system');

-- CreateEnum
CREATE TYPE "ConversationMessageType" AS ENUM ('text', 'image', 'audio', 'video', 'document', 'location', 'contacts', 'interactive', 'button', 'template', 'system_notice', 'unsupported');

-- CreateEnum
CREATE TYPE "ConversationHandlingMode" AS ENUM ('AI_ACTIVE', 'AI_PAUSED', 'HUMAN_HANDLING');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('PENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED');

-- CreateEnum
CREATE TYPE "MessageProcessingJobStatus" AS ENUM ('RECEIVED', 'QUEUED', 'PROCESSING', 'AI_GENERATING', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "ContactOptInStatus" AS ENUM ('opted_in', 'unknown', 'opted_out');

-- CreateEnum
CREATE TYPE "OutboundAttemptStatus" AS ENUM ('pending', 'sent', 'failed');

-- CreateEnum
CREATE TYPE "KnowledgeBaseCategory" AS ENUM ('products', 'services', 'pricing', 'faqs', 'policies', 'company_info', 'support', 'custom');

-- CreateEnum
CREATE TYPE "KnowledgeBaseStatus" AS ENUM ('active', 'archived');

-- CreateEnum
CREATE TYPE "KnowledgeSourceType" AS ENUM ('pdf', 'docx', 'txt', 'csv', 'xlsx', 'markdown', 'url');

-- CreateEnum
CREATE TYPE "KnowledgeProcessingStatus" AS ENUM ('pending', 'processing', 'completed', 'failed');

-- CreateEnum
CREATE TYPE "AutomationStatus" AS ENUM ('draft', 'active', 'paused', 'archived');

-- CreateEnum
CREATE TYPE "AutomationTriggerType" AS ENUM ('trigger_inbound_message', 'trigger_keyword_match', 'trigger_new_contact', 'trigger_button_reply', 'trigger_schedule', 'trigger_contact_created', 'trigger_contact_updated', 'trigger_contact_tag_added', 'trigger_contact_tag_removed', 'trigger_lead_status_changed');

-- CreateEnum
CREATE TYPE "AutomationExecutionStatus" AS ENUM ('PENDING', 'RUNNING', 'WAITING', 'COMPLETED', 'FAILED', 'CANCELLED', 'TIMED_OUT');

-- CreateEnum
CREATE TYPE "AutomationNodeExecutionStatus" AS ENUM ('PENDING', 'RUNNING', 'WAITING', 'COMPLETED', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "AutomationScheduleStatus" AS ENUM ('PENDING', 'EXECUTED', 'CANCELLED', 'FAILED');

-- CreateEnum
CREATE TYPE "CustomFieldType" AS ENUM ('text', 'number', 'email', 'phone', 'date', 'boolean', 'single_select', 'multi_select', 'url');

-- CreateEnum
CREATE TYPE "ImportJobStatus" AS ENUM ('pending', 'processing', 'completed', 'failed');

-- CreateEnum
CREATE TYPE "InvitationRecordStatus" AS ENUM ('pending', 'accepted', 'revoked', 'expired');

-- CreateEnum
CREATE TYPE "AssignmentMode" AS ENUM ('manual', 'round_robin', 'least_active');

-- CreateEnum
CREATE TYPE "HandoverAction" AS ENUM ('ai_paused', 'human_takeover', 'resume_ai');

-- CreateEnum
CREATE TYPE "AgentPresenceStatus" AS ENUM ('online', 'offline', 'busy', 'away');

-- CreateEnum
CREATE TYPE "NotificationCategory" AS ENUM ('assignment', 'mention', 'handover', 'invitation', 'system');

-- CreateEnum
CREATE TYPE "BillingOrderStatus" AS ENUM ('awaiting_otp', 'otp_generated', 'otp_verified', 'paid', 'expired', 'locked', 'failed');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "authUserId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "fullName" TEXT NOT NULL,
    "avatarUrl" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'owner',
    "status" "UserStatus" NOT NULL DEFAULT 'active',
    "defaultTenantId" TEXT NOT NULL DEFAULT '',
    "lastLoginAt" TIMESTAMP(3),
    "profileUpdatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tenant" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "businessName" TEXT,
    "slug" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "status" "TenantStatus" NOT NULL DEFAULT 'active',
    "subscriptionPlan" "SubscriptionPlan" NOT NULL DEFAULT 'free',
    "businessEmail" TEXT,
    "website" TEXT,
    "country" TEXT,
    "timezone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tenant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantMember" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "role" "TenantMemberRole" NOT NULL DEFAULT 'owner',
    "invitationStatus" "InvitationStatus" NOT NULL DEFAULT 'active',
    "invitationId" TEXT,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TenantMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserNotificationPreference" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emailNotifications" BOOLEAN NOT NULL DEFAULT true,
    "whatsappNotifications" BOOLEAN NOT NULL DEFAULT true,
    "automationAlerts" BOOLEAN NOT NULL DEFAULT true,
    "billingAlerts" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserNotificationPreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityEvent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaAppConfiguration" (
    "id" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "appName" TEXT NOT NULL,
    "graphApiVersion" TEXT NOT NULL,
    "configurationStatus" "MetaConfigurationStatus" NOT NULL DEFAULT 'unconfigured',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MetaAppConfiguration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsAppAccount" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "wabaId" TEXT NOT NULL,
    "businessPortfolioId" TEXT,
    "displayName" TEXT NOT NULL,
    "status" "WhatsAppAccountStatus" NOT NULL DEFAULT 'pending',
    "connectionStatus" "WhatsAppAccountStatus" NOT NULL DEFAULT 'pending',
    "connectedAt" TIMESTAMP(3),
    "disconnectedAt" TIMESTAMP(3),
    "lastValidatedAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsAppPhoneNumber" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "whatsappAccountId" TEXT NOT NULL,
    "phoneNumberId" TEXT NOT NULL,
    "displayPhoneNumber" TEXT NOT NULL,
    "verifiedName" TEXT NOT NULL,
    "qualityRating" TEXT,
    "codeVerificationStatus" TEXT,
    "status" "WhatsAppPhoneStatus" NOT NULL DEFAULT 'pending',
    "registrationStatus" "WhatsAppPhoneRegistrationStatus" NOT NULL DEFAULT 'unregistered',
    "pinRequired" BOOLEAN NOT NULL DEFAULT false,
    "lastRegisteredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppPhoneNumber_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsAppCredential" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "whatsappAccountId" TEXT NOT NULL,
    "encryptedAccessToken" TEXT NOT NULL,
    "encryptionIv" TEXT NOT NULL,
    "encryptionAuthTag" TEXT NOT NULL,
    "encryptionAlgorithm" TEXT NOT NULL DEFAULT 'aes-256-gcm',
    "encryptionKeyVersion" TEXT NOT NULL DEFAULT 'v1',
    "tokenType" TEXT NOT NULL DEFAULT 'bearer',
    "tokenExpiresAt" TIMESTAMP(3),
    "lastValidatedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppCredential_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsAppOnboardingSession" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "stateHash" TEXT NOT NULL,
    "csrfTokenHash" TEXT NOT NULL,
    "featureType" TEXT NOT NULL DEFAULT 'whatsapp_embedded_signup',
    "status" "OnboardingSessionStatus" NOT NULL DEFAULT 'created',
    "failureReason" TEXT,
    "currentStep" TEXT,
    "wabaId" TEXT,
    "phoneNumberId" TEXT,
    "businessPortfolioId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppOnboardingSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebhookEvent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT,
    "whatsappAccountId" TEXT,
    "eventType" TEXT NOT NULL,
    "eventCategory" TEXT NOT NULL DEFAULT 'unknown',
    "eventId" TEXT NOT NULL,
    "wabaId" TEXT,
    "phoneNumberId" TEXT,
    "matched" BOOLEAN NOT NULL DEFAULT true,
    "processingStatus" "WebhookProcessingStatus" NOT NULL DEFAULT 'received',
    "payloadSummary" TEXT,
    "errorMessage" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "WebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIProviderConfiguration" (
    "id" TEXT NOT NULL,
    "provider" "AIProviderType" NOT NULL,
    "displayName" TEXT NOT NULL,
    "encryptedApiKey" TEXT,
    "encryptionIv" TEXT,
    "encryptionAuthTag" TEXT,
    "encryptionAlgorithm" TEXT NOT NULL DEFAULT 'aes-256-gcm',
    "encryptionKeyVersion" TEXT NOT NULL DEFAULT 'v1',
    "baseUrl" TEXT,
    "defaultModelId" TEXT,
    "availableModelsJson" TEXT,
    "status" "AIProviderStatus" NOT NULL DEFAULT 'unconfigured',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AIProviderConfiguration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIBot" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" "AIBotStatus" NOT NULL DEFAULT 'draft',
    "botType" "AIBotType" NOT NULL DEFAULT 'customer_support',
    "systemPrompt" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'English',
    "personality" "AIBotPersonality" NOT NULL DEFAULT 'professional',
    "provider" "AIProviderType" NOT NULL,
    "modelId" TEXT NOT NULL,
    "temperature" DOUBLE PRECISION NOT NULL DEFAULT 0.4,
    "maxOutputTokens" INTEGER NOT NULL DEFAULT 1024,
    "fallbackMessage" TEXT NOT NULL DEFAULT '',
    "welcomeMessage" TEXT NOT NULL DEFAULT '',
    "responseEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AIBot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIBotPhoneAssignment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "botId" TEXT NOT NULL,
    "whatsappPhoneNumberId" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT true,
    "status" "AIAssignmentStatus" NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AIBotPhoneAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIBotSettings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "botId" TEXT NOT NULL,
    "responseLanguage" TEXT NOT NULL DEFAULT 'English',
    "detectUserLanguage" BOOLEAN NOT NULL DEFAULT false,
    "useConversationHistory" BOOLEAN NOT NULL DEFAULT true,
    "conversationHistoryLimit" INTEGER NOT NULL DEFAULT 10,
    "responseDelaySeconds" INTEGER NOT NULL DEFAULT 0,
    "typingIndicatorEnabled" BOOLEAN NOT NULL DEFAULT true,
    "welcomeMessageEnabled" BOOLEAN NOT NULL DEFAULT false,
    "fallbackEnabled" BOOLEAN NOT NULL DEFAULT true,
    "maximumResponseLength" INTEGER NOT NULL DEFAULT 1500,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AIBotSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIBotUsage" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "botId" TEXT NOT NULL,
    "provider" "AIProviderType" NOT NULL,
    "modelId" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "estimatedCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" "AIBotUsageStatus" NOT NULL DEFAULT 'success',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AIBotUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contact" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "phoneNumber" TEXT NOT NULL,
    "waId" TEXT,
    "displayName" TEXT,
    "profileName" TEXT,
    "email" TEXT,
    "companyName" TEXT,
    "source" TEXT NOT NULL DEFAULT 'whatsapp',
    "location" TEXT,
    "leadStatus" TEXT NOT NULL DEFAULT 'NEW',
    "assignedAgentId" TEXT,
    "assignedAgentName" TEXT,
    "optInStatus" "ContactOptInStatus" NOT NULL DEFAULT 'opted_in',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "customFields" JSONB,
    "lastSeenAt" TIMESTAMP(3),
    "blockedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "botId" TEXT,
    "whatsappPhoneNumberId" TEXT NOT NULL,
    "contactId" TEXT,
    "contactPhoneNumber" TEXT NOT NULL,
    "status" "ConversationStatus" NOT NULL DEFAULT 'open',
    "handlingMode" "ConversationHandlingMode" NOT NULL DEFAULT 'AI_ACTIVE',
    "assignedAgentId" TEXT,
    "assignedAgentName" TEXT,
    "unreadCount" INTEGER NOT NULL DEFAULT 0,
    "lastInboundMessageAt" TIMESTAMP(3),
    "serviceWindowExpiresAt" TIMESTAMP(3),
    "lastMessagePreview" TEXT,
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationMessage" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "direction" "ConversationDirection" NOT NULL,
    "messageType" "ConversationMessageType" NOT NULL DEFAULT 'text',
    "content" TEXT NOT NULL,
    "metaMessageId" TEXT,
    "rawMetadata" JSONB,
    "deliveryStatus" "DeliveryStatus",
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "failureCode" TEXT,
    "provider" "AIProviderType",
    "modelId" TEXT,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageProcessingJob" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "whatsappAccountId" TEXT NOT NULL,
    "whatsappPhoneNumberId" TEXT NOT NULL,
    "webhookEventId" TEXT NOT NULL,
    "metaMessageId" TEXT NOT NULL,
    "conversationId" TEXT,
    "contactId" TEXT,
    "status" "MessageProcessingJobStatus" NOT NULL DEFAULT 'RECEIVED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MessageProcessingJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutboundMessageAttempt" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL DEFAULT 1,
    "status" "OutboundAttemptStatus" NOT NULL DEFAULT 'pending',
    "metaMessageId" TEXT,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutboundMessageAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeBase" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "category" "KnowledgeBaseCategory" NOT NULL DEFAULT 'custom',
    "status" "KnowledgeBaseStatus" NOT NULL DEFAULT 'active',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KnowledgeBase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeSource" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "knowledgeBaseId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "sourceType" "KnowledgeSourceType" NOT NULL DEFAULT 'txt',
    "rawContent" TEXT,
    "fileName" TEXT,
    "originalFileName" TEXT,
    "mimeType" TEXT,
    "fileSize" INTEGER,
    "fileUrl" TEXT,
    "storageKey" TEXT,
    "sourceUrl" TEXT,
    "processingStatus" "KnowledgeProcessingStatus" NOT NULL DEFAULT 'pending',
    "processingError" TEXT,
    "extractedTextLength" INTEGER NOT NULL DEFAULT 0,
    "chunkCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KnowledgeSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeChunk" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "knowledgeBaseId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "chunkIndex" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "metadata" JSONB,
    "tokenEstimate" INTEGER NOT NULL DEFAULT 0,
    "embeddingModel" TEXT,
    "embeddingDimensions" INTEGER,
    "embedding" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KnowledgeChunk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIBotKnowledgeBase" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "botId" TEXT NOT NULL,
    "knowledgeBaseId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "similarityThreshold" DOUBLE PRECISION NOT NULL DEFAULT 0.25,
    "topK" INTEGER NOT NULL DEFAULT 5,
    "maxContextChars" INTEGER NOT NULL DEFAULT 4000,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AIBotKnowledgeBase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Automation" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" "AutomationStatus" NOT NULL DEFAULT 'draft',
    "triggerType" "AutomationTriggerType" NOT NULL DEFAULT 'trigger_inbound_message',
    "whatsappPhoneNumberId" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "activeVersionId" TEXT,
    "latestVersionNumber" INTEGER NOT NULL DEFAULT 0,
    "draftDefinition" JSONB NOT NULL,
    "executionCount" INTEGER NOT NULL DEFAULT 0,
    "lastExecutedAt" TIMESTAMP(3),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Automation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationVersion" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "automationId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "definition" JSONB NOT NULL,
    "checksum" TEXT NOT NULL,
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "publishedBy" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AutomationVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationTrigger" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "automationId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "triggerType" "AutomationTriggerType" NOT NULL,
    "whatsappPhoneNumberId" TEXT,
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "matchType" TEXT,
    "caseSensitive" BOOLEAN NOT NULL DEFAULT false,
    "buttonIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutomationTrigger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationExecution" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "automationId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "triggerEventId" TEXT NOT NULL,
    "triggerType" "AutomationTriggerType" NOT NULL,
    "conversationId" TEXT,
    "contactId" TEXT,
    "whatsappPhoneNumberId" TEXT,
    "isTestRun" BOOLEAN NOT NULL DEFAULT false,
    "status" "AutomationExecutionStatus" NOT NULL DEFAULT 'PENDING',
    "currentNodeId" TEXT,
    "stepCount" INTEGER NOT NULL DEFAULT 0,
    "contextSnapshot" JSONB NOT NULL,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutomationExecution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationNodeExecution" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "executionId" TEXT NOT NULL,
    "automationId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "nodeType" TEXT NOT NULL,
    "nodeLabel" TEXT NOT NULL,
    "stepOrder" INTEGER NOT NULL,
    "status" "AutomationNodeExecutionStatus" NOT NULL DEFAULT 'PENDING',
    "selectedBranch" TEXT,
    "inputSnapshot" JSONB,
    "outputSnapshot" JSONB,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "AutomationNodeExecution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationSchedule" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "automationId" TEXT NOT NULL,
    "executionId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "nextRunAt" TIMESTAMP(3) NOT NULL,
    "status" "AutomationScheduleStatus" NOT NULL DEFAULT 'PENDING',
    "jobId" TEXT,
    "deferredReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutomationSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tag" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#047857',
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactTag" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactTag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactCustomField" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "fieldKey" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "fieldType" "CustomFieldType" NOT NULL DEFAULT 'text',
    "required" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT,
    "defaultValue" TEXT,
    "options" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactCustomField_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactCustomFieldValue" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "fieldId" TEXT NOT NULL,
    "fieldKey" TEXT NOT NULL,
    "valueJson" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactCustomFieldValue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactSegment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "filterRules" JSONB NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactSegment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactNote" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactActivity" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorType" TEXT NOT NULL DEFAULT 'user',
    "actorName" TEXT NOT NULL,
    "activityType" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactImportJob" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "duplicateMode" TEXT NOT NULL DEFAULT 'skip',
    "status" "ImportJobStatus" NOT NULL DEFAULT 'pending',
    "queueMode" TEXT NOT NULL DEFAULT 'synchronous_fallback',
    "totalRows" INTEGER NOT NULL DEFAULT 0,
    "processedRows" INTEGER NOT NULL DEFAULT 0,
    "createdCount" INTEGER NOT NULL DEFAULT 0,
    "updatedCount" INTEGER NOT NULL DEFAULT 0,
    "skippedCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "errorSummary" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactImportJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactImportRow" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "phoneNumber" TEXT,
    "status" TEXT NOT NULL,
    "contactId" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactImportRow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactConsent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "optInStatus" "ContactOptInStatus" NOT NULL DEFAULT 'unknown',
    "optInSource" TEXT,
    "optInTimestamp" TIMESTAMP(3),
    "optOutTimestamp" TIMESTAMP(3),
    "optOutReason" TEXT,
    "suppressed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactConsent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactAssignment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "assignedToUserId" TEXT NOT NULL,
    "assignedByUserId" TEXT NOT NULL,
    "assignedToName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantLeadStatusConfig" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "stages" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantLeadStatusConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantInvitation" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "TenantMemberRole" NOT NULL DEFAULT 'agent',
    "tokenHash" TEXT NOT NULL,
    "status" "InvitationRecordStatus" NOT NULL DEFAULT 'pending',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "invitedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationAssignment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "agentName" TEXT,
    "assignedBy" TEXT NOT NULL,
    "assignmentMode" "AssignmentMode" NOT NULL DEFAULT 'manual',
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationAssignmentHistory" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "previousAgentId" TEXT,
    "newAgentId" TEXT,
    "changedBy" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationAssignmentHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationInternalNote" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "mentions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConversationInternalNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationHandover" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "action" "HandoverAction" NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationHandover_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentPresence" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "AgentPresenceStatus" NOT NULL DEFAULT 'offline',
    "lastHeartbeatAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assignedCount" INTEGER NOT NULL DEFAULT 0,
    "openCount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentPresence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentNotification" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "category" "NotificationCategory" NOT NULL DEFAULT 'system',
    "referenceId" TEXT,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentNotificationPreference" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emailAlerts" BOOLEAN NOT NULL DEFAULT true,
    "inAppAlerts" BOOLEAN NOT NULL DEFAULT true,
    "mentionAlerts" BOOLEAN NOT NULL DEFAULT true,
    "assignmentAlerts" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentNotificationPreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingOrder" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "customerEmail" TEXT NOT NULL,
    "planId" "PaidSubscriptionPlan" NOT NULL,
    "serviceName" TEXT NOT NULL,
    "amountUsd" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "provider" TEXT NOT NULL DEFAULT 'payoza',
    "payozaRequestId" TEXT NOT NULL,
    "status" "BillingOrderStatus" NOT NULL DEFAULT 'awaiting_otp',
    "otpExpiresAtUtc" TIMESTAMP(3),
    "expiresAtUtc" TIMESTAMP(3),
    "paymentId" TEXT,
    "transactionId" TEXT,
    "receiptNumber" TEXT,
    "webhookStatus" TEXT,
    "lastError" TEXT,
    "settledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BillingOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamAuditLog" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformAdmin" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "uid" TEXT,
    "source" TEXT NOT NULL,
    "addedByEmail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformAdmin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformSettings" (
    "id" TEXT NOT NULL,
    "allowNewSignups" BOOLEAN NOT NULL DEFAULT true,
    "maintenanceMode" BOOLEAN NOT NULL DEFAULT false,
    "defaultPlan" "SubscriptionPlan" NOT NULL DEFAULT 'free',
    "announcementBanner" TEXT NOT NULL DEFAULT '',
    "updatedBy" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformAuditLog" (
    "id" TEXT NOT NULL,
    "actorUid" TEXT NOT NULL,
    "actorEmail" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_authUserId_key" ON "User"("authUserId");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_authUserId_idx" ON "User"("authUserId");

-- CreateIndex
CREATE INDEX "User_email_idx" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Tenant_slug_key" ON "Tenant"("slug");

-- CreateIndex
CREATE INDEX "Tenant_ownerId_idx" ON "Tenant"("ownerId");

-- CreateIndex
CREATE INDEX "Tenant_slug_idx" ON "Tenant"("slug");

-- CreateIndex
CREATE INDEX "TenantMember_tenantId_idx" ON "TenantMember"("tenantId");

-- CreateIndex
CREATE INDEX "TenantMember_userId_idx" ON "TenantMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "TenantMember_tenantId_userId_key" ON "TenantMember"("tenantId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "UserNotificationPreference_userId_key" ON "UserNotificationPreference"("userId");

-- CreateIndex
CREATE INDEX "ActivityEvent_tenantId_createdAt_idx" ON "ActivityEvent"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "ActivityEvent_actorId_idx" ON "ActivityEvent"("actorId");

-- CreateIndex
CREATE UNIQUE INDEX "MetaAppConfiguration_appId_key" ON "MetaAppConfiguration"("appId");

-- CreateIndex
CREATE INDEX "WhatsAppAccount_tenantId_idx" ON "WhatsAppAccount"("tenantId");

-- CreateIndex
CREATE INDEX "WhatsAppAccount_wabaId_idx" ON "WhatsAppAccount"("wabaId");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppAccount_tenantId_wabaId_key" ON "WhatsAppAccount"("tenantId", "wabaId");

-- CreateIndex
CREATE INDEX "WhatsAppPhoneNumber_tenantId_idx" ON "WhatsAppPhoneNumber"("tenantId");

-- CreateIndex
CREATE INDEX "WhatsAppPhoneNumber_whatsappAccountId_idx" ON "WhatsAppPhoneNumber"("whatsappAccountId");

-- CreateIndex
CREATE INDEX "WhatsAppPhoneNumber_phoneNumberId_idx" ON "WhatsAppPhoneNumber"("phoneNumberId");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppPhoneNumber_whatsappAccountId_phoneNumberId_key" ON "WhatsAppPhoneNumber"("whatsappAccountId", "phoneNumberId");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppCredential_whatsappAccountId_key" ON "WhatsAppCredential"("whatsappAccountId");

-- CreateIndex
CREATE INDEX "WhatsAppCredential_tenantId_idx" ON "WhatsAppCredential"("tenantId");

-- CreateIndex
CREATE INDEX "WhatsAppCredential_whatsappAccountId_idx" ON "WhatsAppCredential"("whatsappAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppOnboardingSession_stateHash_key" ON "WhatsAppOnboardingSession"("stateHash");

-- CreateIndex
CREATE INDEX "WhatsAppOnboardingSession_tenantId_status_idx" ON "WhatsAppOnboardingSession"("tenantId", "status");

-- CreateIndex
CREATE INDEX "WhatsAppOnboardingSession_userId_idx" ON "WhatsAppOnboardingSession"("userId");

-- CreateIndex
CREATE INDEX "WhatsAppOnboardingSession_expiresAt_idx" ON "WhatsAppOnboardingSession"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "WebhookEvent_eventId_key" ON "WebhookEvent"("eventId");

-- CreateIndex
CREATE INDEX "WebhookEvent_tenantId_idx" ON "WebhookEvent"("tenantId");

-- CreateIndex
CREATE INDEX "WebhookEvent_whatsappAccountId_idx" ON "WebhookEvent"("whatsappAccountId");

-- CreateIndex
CREATE INDEX "WebhookEvent_wabaId_idx" ON "WebhookEvent"("wabaId");

-- CreateIndex
CREATE INDEX "WebhookEvent_receivedAt_idx" ON "WebhookEvent"("receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AIProviderConfiguration_provider_key" ON "AIProviderConfiguration"("provider");

-- CreateIndex
CREATE INDEX "AIBot_tenantId_status_idx" ON "AIBot"("tenantId", "status");

-- CreateIndex
CREATE INDEX "AIBot_tenantId_updatedAt_idx" ON "AIBot"("tenantId", "updatedAt");

-- CreateIndex
CREATE INDEX "AIBotPhoneAssignment_tenantId_whatsappPhoneNumberId_idx" ON "AIBotPhoneAssignment"("tenantId", "whatsappPhoneNumberId");

-- CreateIndex
CREATE INDEX "AIBotPhoneAssignment_botId_idx" ON "AIBotPhoneAssignment"("botId");

-- CreateIndex
CREATE UNIQUE INDEX "AIBotPhoneAssignment_botId_whatsappPhoneNumberId_key" ON "AIBotPhoneAssignment"("botId", "whatsappPhoneNumberId");

-- CreateIndex
CREATE UNIQUE INDEX "AIBotSettings_botId_key" ON "AIBotSettings"("botId");

-- CreateIndex
CREATE INDEX "AIBotSettings_tenantId_idx" ON "AIBotSettings"("tenantId");

-- CreateIndex
CREATE INDEX "AIBotUsage_tenantId_createdAt_idx" ON "AIBotUsage"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "AIBotUsage_botId_createdAt_idx" ON "AIBotUsage"("botId", "createdAt");

-- CreateIndex
CREATE INDEX "Contact_tenantId_lastSeenAt_idx" ON "Contact"("tenantId", "lastSeenAt");

-- CreateIndex
CREATE INDEX "Contact_tenantId_optInStatus_idx" ON "Contact"("tenantId", "optInStatus");

-- CreateIndex
CREATE INDEX "Contact_tenantId_leadStatus_idx" ON "Contact"("tenantId", "leadStatus");

-- CreateIndex
CREATE INDEX "Contact_tenantId_source_idx" ON "Contact"("tenantId", "source");

-- CreateIndex
CREATE INDEX "Contact_tenantId_assignedAgentId_idx" ON "Contact"("tenantId", "assignedAgentId");

-- CreateIndex
CREATE INDEX "Contact_tenantId_archivedAt_idx" ON "Contact"("tenantId", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Contact_tenantId_phoneNumber_key" ON "Contact"("tenantId", "phoneNumber");

-- CreateIndex
CREATE INDEX "Conversation_tenantId_lastMessageAt_idx" ON "Conversation"("tenantId", "lastMessageAt");

-- CreateIndex
CREATE INDEX "Conversation_tenantId_status_handlingMode_idx" ON "Conversation"("tenantId", "status", "handlingMode");

-- CreateIndex
CREATE INDEX "Conversation_tenantId_assignedAgentId_idx" ON "Conversation"("tenantId", "assignedAgentId");

-- CreateIndex
CREATE INDEX "Conversation_tenantId_whatsappPhoneNumberId_contactPhoneNum_idx" ON "Conversation"("tenantId", "whatsappPhoneNumberId", "contactPhoneNumber");

-- CreateIndex
CREATE INDEX "Conversation_botId_contactPhoneNumber_idx" ON "Conversation"("botId", "contactPhoneNumber");

-- CreateIndex
CREATE UNIQUE INDEX "ConversationMessage_metaMessageId_key" ON "ConversationMessage"("metaMessageId");

-- CreateIndex
CREATE INDEX "ConversationMessage_tenantId_conversationId_createdAt_idx" ON "ConversationMessage"("tenantId", "conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "ConversationMessage_tenantId_direction_deliveryStatus_idx" ON "ConversationMessage"("tenantId", "direction", "deliveryStatus");

-- CreateIndex
CREATE UNIQUE INDEX "MessageProcessingJob_webhookEventId_key" ON "MessageProcessingJob"("webhookEventId");

-- CreateIndex
CREATE UNIQUE INDEX "MessageProcessingJob_metaMessageId_key" ON "MessageProcessingJob"("metaMessageId");

-- CreateIndex
CREATE INDEX "MessageProcessingJob_tenantId_status_createdAt_idx" ON "MessageProcessingJob"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "MessageProcessingJob_conversationId_idx" ON "MessageProcessingJob"("conversationId");

-- CreateIndex
CREATE INDEX "OutboundMessageAttempt_tenantId_messageId_attemptNumber_idx" ON "OutboundMessageAttempt"("tenantId", "messageId", "attemptNumber");

-- CreateIndex
CREATE INDEX "OutboundMessageAttempt_conversationId_createdAt_idx" ON "OutboundMessageAttempt"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "KnowledgeBase_tenantId_idx" ON "KnowledgeBase"("tenantId");

-- CreateIndex
CREATE INDEX "KnowledgeBase_tenantId_category_idx" ON "KnowledgeBase"("tenantId", "category");

-- CreateIndex
CREATE INDEX "KnowledgeSource_tenantId_knowledgeBaseId_idx" ON "KnowledgeSource"("tenantId", "knowledgeBaseId");

-- CreateIndex
CREATE INDEX "KnowledgeSource_tenantId_processingStatus_idx" ON "KnowledgeSource"("tenantId", "processingStatus");

-- CreateIndex
CREATE INDEX "KnowledgeChunk_tenantId_knowledgeBaseId_idx" ON "KnowledgeChunk"("tenantId", "knowledgeBaseId");

-- CreateIndex
CREATE INDEX "KnowledgeChunk_sourceId_idx" ON "KnowledgeChunk"("sourceId");

-- CreateIndex
CREATE INDEX "AIBotKnowledgeBase_tenantId_botId_idx" ON "AIBotKnowledgeBase"("tenantId", "botId");

-- CreateIndex
CREATE UNIQUE INDEX "AIBotKnowledgeBase_botId_knowledgeBaseId_key" ON "AIBotKnowledgeBase"("botId", "knowledgeBaseId");

-- CreateIndex
CREATE INDEX "Automation_tenantId_status_idx" ON "Automation"("tenantId", "status");

-- CreateIndex
CREATE INDEX "Automation_tenantId_priority_idx" ON "Automation"("tenantId", "priority");

-- CreateIndex
CREATE INDEX "Automation_whatsappPhoneNumberId_idx" ON "Automation"("whatsappPhoneNumberId");

-- CreateIndex
CREATE INDEX "AutomationVersion_tenantId_automationId_idx" ON "AutomationVersion"("tenantId", "automationId");

-- CreateIndex
CREATE UNIQUE INDEX "AutomationVersion_automationId_versionNumber_key" ON "AutomationVersion"("automationId", "versionNumber");

-- CreateIndex
CREATE INDEX "AutomationTrigger_tenantId_isActive_priority_idx" ON "AutomationTrigger"("tenantId", "isActive", "priority");

-- CreateIndex
CREATE INDEX "AutomationTrigger_automationId_idx" ON "AutomationTrigger"("automationId");

-- CreateIndex
CREATE INDEX "AutomationExecution_tenantId_automationId_createdAt_idx" ON "AutomationExecution"("tenantId", "automationId", "createdAt");

-- CreateIndex
CREATE INDEX "AutomationExecution_tenantId_status_idx" ON "AutomationExecution"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AutomationExecution_tenantId_automationId_triggerEventId_key" ON "AutomationExecution"("tenantId", "automationId", "triggerEventId");

-- CreateIndex
CREATE INDEX "AutomationNodeExecution_tenantId_executionId_stepOrder_idx" ON "AutomationNodeExecution"("tenantId", "executionId", "stepOrder");

-- CreateIndex
CREATE INDEX "AutomationNodeExecution_automationId_idx" ON "AutomationNodeExecution"("automationId");

-- CreateIndex
CREATE INDEX "AutomationSchedule_tenantId_status_nextRunAt_idx" ON "AutomationSchedule"("tenantId", "status", "nextRunAt");

-- CreateIndex
CREATE INDEX "AutomationSchedule_executionId_idx" ON "AutomationSchedule"("executionId");

-- CreateIndex
CREATE INDEX "Tag_tenantId_name_idx" ON "Tag"("tenantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Tag_tenantId_slug_key" ON "Tag"("tenantId", "slug");

-- CreateIndex
CREATE INDEX "ContactTag_tenantId_tagId_idx" ON "ContactTag"("tenantId", "tagId");

-- CreateIndex
CREATE INDEX "ContactTag_tenantId_contactId_idx" ON "ContactTag"("tenantId", "contactId");

-- CreateIndex
CREATE UNIQUE INDEX "ContactTag_tenantId_contactId_tagId_key" ON "ContactTag"("tenantId", "contactId", "tagId");

-- CreateIndex
CREATE INDEX "ContactCustomField_tenantId_displayOrder_idx" ON "ContactCustomField"("tenantId", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "ContactCustomField_tenantId_fieldKey_key" ON "ContactCustomField"("tenantId", "fieldKey");

-- CreateIndex
CREATE INDEX "ContactCustomFieldValue_tenantId_contactId_idx" ON "ContactCustomFieldValue"("tenantId", "contactId");

-- CreateIndex
CREATE INDEX "ContactCustomFieldValue_tenantId_fieldKey_idx" ON "ContactCustomFieldValue"("tenantId", "fieldKey");

-- CreateIndex
CREATE UNIQUE INDEX "ContactCustomFieldValue_tenantId_contactId_fieldId_key" ON "ContactCustomFieldValue"("tenantId", "contactId", "fieldId");

-- CreateIndex
CREATE INDEX "ContactSegment_tenantId_name_idx" ON "ContactSegment"("tenantId", "name");

-- CreateIndex
CREATE INDEX "ContactNote_tenantId_contactId_createdAt_idx" ON "ContactNote"("tenantId", "contactId", "createdAt");

-- CreateIndex
CREATE INDEX "ContactActivity_tenantId_contactId_createdAt_idx" ON "ContactActivity"("tenantId", "contactId", "createdAt");

-- CreateIndex
CREATE INDEX "ContactImportJob_tenantId_createdAt_idx" ON "ContactImportJob"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "ContactImportRow_tenantId_jobId_rowNumber_idx" ON "ContactImportRow"("tenantId", "jobId", "rowNumber");

-- CreateIndex
CREATE UNIQUE INDEX "ContactConsent_contactId_key" ON "ContactConsent"("contactId");

-- CreateIndex
CREATE INDEX "ContactConsent_tenantId_optInStatus_idx" ON "ContactConsent"("tenantId", "optInStatus");

-- CreateIndex
CREATE INDEX "ContactAssignment_tenantId_contactId_idx" ON "ContactAssignment"("tenantId", "contactId");

-- CreateIndex
CREATE INDEX "ContactAssignment_tenantId_assignedToUserId_idx" ON "ContactAssignment"("tenantId", "assignedToUserId");

-- CreateIndex
CREATE UNIQUE INDEX "TenantLeadStatusConfig_tenantId_key" ON "TenantLeadStatusConfig"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "TenantInvitation_tokenHash_key" ON "TenantInvitation"("tokenHash");

-- CreateIndex
CREATE INDEX "TenantInvitation_tenantId_status_idx" ON "TenantInvitation"("tenantId", "status");

-- CreateIndex
CREATE INDEX "TenantInvitation_tenantId_email_idx" ON "TenantInvitation"("tenantId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "ConversationAssignment_conversationId_key" ON "ConversationAssignment"("conversationId");

-- CreateIndex
CREATE INDEX "ConversationAssignment_tenantId_agentId_idx" ON "ConversationAssignment"("tenantId", "agentId");

-- CreateIndex
CREATE INDEX "ConversationAssignmentHistory_tenantId_conversationId_creat_idx" ON "ConversationAssignmentHistory"("tenantId", "conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "ConversationInternalNote_tenantId_conversationId_createdAt_idx" ON "ConversationInternalNote"("tenantId", "conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "ConversationHandover_tenantId_conversationId_createdAt_idx" ON "ConversationHandover"("tenantId", "conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "AgentPresence_tenantId_status_idx" ON "AgentPresence"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AgentPresence_tenantId_userId_key" ON "AgentPresence"("tenantId", "userId");

-- CreateIndex
CREATE INDEX "AgentNotification_tenantId_userId_read_createdAt_idx" ON "AgentNotification"("tenantId", "userId", "read", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AgentNotificationPreference_tenantId_userId_key" ON "AgentNotificationPreference"("tenantId", "userId");

-- CreateIndex
CREATE INDEX "BillingOrder_tenantId_idx" ON "BillingOrder"("tenantId");

-- CreateIndex
CREATE INDEX "BillingOrder_payozaRequestId_idx" ON "BillingOrder"("payozaRequestId");

-- CreateIndex
CREATE INDEX "TeamAuditLog_tenantId_createdAt_idx" ON "TeamAuditLog"("tenantId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformAdmin_email_key" ON "PlatformAdmin"("email");

-- CreateIndex
CREATE INDEX "PlatformAuditLog_createdAt_idx" ON "PlatformAuditLog"("createdAt");

-- AddForeignKey
ALTER TABLE "Tenant" ADD CONSTRAINT "Tenant_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantMember" ADD CONSTRAINT "TenantMember_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantMember" ADD CONSTRAINT "TenantMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserNotificationPreference" ADD CONSTRAINT "UserNotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityEvent" ADD CONSTRAINT "ActivityEvent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityEvent" ADD CONSTRAINT "ActivityEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsAppAccount" ADD CONSTRAINT "WhatsAppAccount_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsAppPhoneNumber" ADD CONSTRAINT "WhatsAppPhoneNumber_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsAppPhoneNumber" ADD CONSTRAINT "WhatsAppPhoneNumber_whatsappAccountId_fkey" FOREIGN KEY ("whatsappAccountId") REFERENCES "WhatsAppAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsAppCredential" ADD CONSTRAINT "WhatsAppCredential_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsAppCredential" ADD CONSTRAINT "WhatsAppCredential_whatsappAccountId_fkey" FOREIGN KEY ("whatsappAccountId") REFERENCES "WhatsAppAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsAppOnboardingSession" ADD CONSTRAINT "WhatsAppOnboardingSession_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsAppOnboardingSession" ADD CONSTRAINT "WhatsAppOnboardingSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebhookEvent" ADD CONSTRAINT "WebhookEvent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebhookEvent" ADD CONSTRAINT "WebhookEvent_whatsappAccountId_fkey" FOREIGN KEY ("whatsappAccountId") REFERENCES "WhatsAppAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIBot" ADD CONSTRAINT "AIBot_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIBotPhoneAssignment" ADD CONSTRAINT "AIBotPhoneAssignment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIBotPhoneAssignment" ADD CONSTRAINT "AIBotPhoneAssignment_botId_fkey" FOREIGN KEY ("botId") REFERENCES "AIBot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIBotPhoneAssignment" ADD CONSTRAINT "AIBotPhoneAssignment_whatsappPhoneNumberId_fkey" FOREIGN KEY ("whatsappPhoneNumberId") REFERENCES "WhatsAppPhoneNumber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIBotSettings" ADD CONSTRAINT "AIBotSettings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIBotSettings" ADD CONSTRAINT "AIBotSettings_botId_fkey" FOREIGN KEY ("botId") REFERENCES "AIBot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIBotUsage" ADD CONSTRAINT "AIBotUsage_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIBotUsage" ADD CONSTRAINT "AIBotUsage_botId_fkey" FOREIGN KEY ("botId") REFERENCES "AIBot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_botId_fkey" FOREIGN KEY ("botId") REFERENCES "AIBot"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_whatsappPhoneNumberId_fkey" FOREIGN KEY ("whatsappPhoneNumberId") REFERENCES "WhatsAppPhoneNumber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationMessage" ADD CONSTRAINT "ConversationMessage_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationMessage" ADD CONSTRAINT "ConversationMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageProcessingJob" ADD CONSTRAINT "MessageProcessingJob_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageProcessingJob" ADD CONSTRAINT "MessageProcessingJob_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageProcessingJob" ADD CONSTRAINT "MessageProcessingJob_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboundMessageAttempt" ADD CONSTRAINT "OutboundMessageAttempt_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboundMessageAttempt" ADD CONSTRAINT "OutboundMessageAttempt_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboundMessageAttempt" ADD CONSTRAINT "OutboundMessageAttempt_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "ConversationMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeBase" ADD CONSTRAINT "KnowledgeBase_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeSource" ADD CONSTRAINT "KnowledgeSource_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeSource" ADD CONSTRAINT "KnowledgeSource_knowledgeBaseId_fkey" FOREIGN KEY ("knowledgeBaseId") REFERENCES "KnowledgeBase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeChunk" ADD CONSTRAINT "KnowledgeChunk_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeChunk" ADD CONSTRAINT "KnowledgeChunk_knowledgeBaseId_fkey" FOREIGN KEY ("knowledgeBaseId") REFERENCES "KnowledgeBase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeChunk" ADD CONSTRAINT "KnowledgeChunk_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "KnowledgeSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIBotKnowledgeBase" ADD CONSTRAINT "AIBotKnowledgeBase_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIBotKnowledgeBase" ADD CONSTRAINT "AIBotKnowledgeBase_botId_fkey" FOREIGN KEY ("botId") REFERENCES "AIBot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIBotKnowledgeBase" ADD CONSTRAINT "AIBotKnowledgeBase_knowledgeBaseId_fkey" FOREIGN KEY ("knowledgeBaseId") REFERENCES "KnowledgeBase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Automation" ADD CONSTRAINT "Automation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Automation" ADD CONSTRAINT "Automation_whatsappPhoneNumberId_fkey" FOREIGN KEY ("whatsappPhoneNumberId") REFERENCES "WhatsAppPhoneNumber"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationVersion" ADD CONSTRAINT "AutomationVersion_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationVersion" ADD CONSTRAINT "AutomationVersion_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "Automation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationTrigger" ADD CONSTRAINT "AutomationTrigger_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationTrigger" ADD CONSTRAINT "AutomationTrigger_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "Automation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationTrigger" ADD CONSTRAINT "AutomationTrigger_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "AutomationVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationTrigger" ADD CONSTRAINT "AutomationTrigger_whatsappPhoneNumberId_fkey" FOREIGN KEY ("whatsappPhoneNumberId") REFERENCES "WhatsAppPhoneNumber"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationExecution" ADD CONSTRAINT "AutomationExecution_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationExecution" ADD CONSTRAINT "AutomationExecution_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "Automation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationExecution" ADD CONSTRAINT "AutomationExecution_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "AutomationVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationExecution" ADD CONSTRAINT "AutomationExecution_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationExecution" ADD CONSTRAINT "AutomationExecution_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationNodeExecution" ADD CONSTRAINT "AutomationNodeExecution_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationNodeExecution" ADD CONSTRAINT "AutomationNodeExecution_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "AutomationExecution"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationNodeExecution" ADD CONSTRAINT "AutomationNodeExecution_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "Automation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationSchedule" ADD CONSTRAINT "AutomationSchedule_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationSchedule" ADD CONSTRAINT "AutomationSchedule_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "Automation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationSchedule" ADD CONSTRAINT "AutomationSchedule_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "AutomationExecution"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tag" ADD CONSTRAINT "Tag_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactTag" ADD CONSTRAINT "ContactTag_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactTag" ADD CONSTRAINT "ContactTag_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactTag" ADD CONSTRAINT "ContactTag_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "Tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactCustomField" ADD CONSTRAINT "ContactCustomField_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactCustomFieldValue" ADD CONSTRAINT "ContactCustomFieldValue_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactCustomFieldValue" ADD CONSTRAINT "ContactCustomFieldValue_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactCustomFieldValue" ADD CONSTRAINT "ContactCustomFieldValue_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "ContactCustomField"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactSegment" ADD CONSTRAINT "ContactSegment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactNote" ADD CONSTRAINT "ContactNote_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactNote" ADD CONSTRAINT "ContactNote_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactActivity" ADD CONSTRAINT "ContactActivity_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactActivity" ADD CONSTRAINT "ContactActivity_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactImportJob" ADD CONSTRAINT "ContactImportJob_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactImportRow" ADD CONSTRAINT "ContactImportRow_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactImportRow" ADD CONSTRAINT "ContactImportRow_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "ContactImportJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactConsent" ADD CONSTRAINT "ContactConsent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactConsent" ADD CONSTRAINT "ContactConsent_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactAssignment" ADD CONSTRAINT "ContactAssignment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactAssignment" ADD CONSTRAINT "ContactAssignment_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantLeadStatusConfig" ADD CONSTRAINT "TenantLeadStatusConfig_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantInvitation" ADD CONSTRAINT "TenantInvitation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationAssignment" ADD CONSTRAINT "ConversationAssignment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationAssignment" ADD CONSTRAINT "ConversationAssignment_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationAssignmentHistory" ADD CONSTRAINT "ConversationAssignmentHistory_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationAssignmentHistory" ADD CONSTRAINT "ConversationAssignmentHistory_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationInternalNote" ADD CONSTRAINT "ConversationInternalNote_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationInternalNote" ADD CONSTRAINT "ConversationInternalNote_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationHandover" ADD CONSTRAINT "ConversationHandover_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationHandover" ADD CONSTRAINT "ConversationHandover_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentPresence" ADD CONSTRAINT "AgentPresence_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentNotification" ADD CONSTRAINT "AgentNotification_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentNotificationPreference" ADD CONSTRAINT "AgentNotificationPreference_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingOrder" ADD CONSTRAINT "BillingOrder_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamAuditLog" ADD CONSTRAINT "TeamAuditLog_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
