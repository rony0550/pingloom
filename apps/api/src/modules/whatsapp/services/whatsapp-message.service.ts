import type {
  ContactRecord,
  ConversationMessageRecord,
  ConversationMessageType,
  ConversationRecord,
  MessageProcessingJobRecord,
} from '../../../../../../packages/shared/src/index.ts';
import type { AppEnv } from '../../../config/env.ts';
import type { DataStore } from '../../../services/datastore.interface.ts';
import { AppError, ConflictError, NotFoundError } from '../../../utils/errors.ts';
import { logStructured } from '../../../utils/logger.ts';
import { AIProviderError } from '../../ai/providers/ai-provider.interface.ts';
import type {
  AIResponseService,
  KnowledgeBaseContextProvider,
} from '../../ai/services/ai-response.service.ts';
import {
  WhatsAppCloudApiError,
  type IWhatsAppCloudApiClient,
} from '../clients/whatsapp-cloud-api.client.ts';
import { WhatsAppContactService } from './whatsapp-contact.service.ts';
import { WhatsAppConversationService } from './whatsapp-conversation.service.ts';
import { WhatsAppPolicyService } from './whatsapp-policy.service.ts';
import { WhatsAppTenantResolverService } from './whatsapp-tenant-resolver.service.ts';

export interface InboundWhatsAppMessagePayload {
  tenantId: string;
  whatsappAccountId: string;
  wabaId: string | null;
  phoneNumberId: string;
  webhookEventId: string;
  metaMessageId: string;
  fromPhoneNumber: string;
  waId: string | null;
  profileName: string | null;
  messageType: ConversationMessageType;
  content: string;
  rawMetadata: Record<string, unknown> | null;
  receivedAtIso: string;
}

export interface ProcessInboundResult {
  handled: boolean;
  replied: boolean;
  skippedReason?: string;
  job?: MessageProcessingJobRecord;
  conversationId?: string;
  inboundMessage?: ConversationMessageRecord;
  outboundMessage?: ConversationMessageRecord;
  usedFallback?: boolean;
}

export type ManualSendInput =
  | {
      type: 'text';
      content: string;
    }
  | {
      type: 'template';
      templateName: string;
      languageCode: string;
      bodyParameters?: string[];
    };

export class WhatsAppMessageService {
  private readonly store: DataStore;
  private readonly envConfig: AppEnv;
  private readonly cloudApiClient: IWhatsAppCloudApiClient;
  private readonly aiResponseService: AIResponseService;
  private readonly tenantResolver: WhatsAppTenantResolverService;
  private readonly contactService: WhatsAppContactService;
  private readonly conversationService: WhatsAppConversationService;
  private readonly policyService: WhatsAppPolicyService;
  private readonly knowledgeContextProvider?: KnowledgeBaseContextProvider;
  private readonly conversationAiWindowMap = new Map<string, number[]>();

  constructor(options: {
    store: DataStore;
    envConfig: AppEnv;
    cloudApiClient: IWhatsAppCloudApiClient;
    aiResponseService: AIResponseService;
    knowledgeContextProvider?: KnowledgeBaseContextProvider;
  }) {
    this.store = options.store;
    this.envConfig = options.envConfig;
    this.cloudApiClient = options.cloudApiClient;
    this.aiResponseService = options.aiResponseService;
    this.knowledgeContextProvider = options.knowledgeContextProvider;
    this.tenantResolver = new WhatsAppTenantResolverService(options.store, options.envConfig);
    this.contactService = new WhatsAppContactService(options.store);
    this.policyService = new WhatsAppPolicyService();
    this.conversationService = new WhatsAppConversationService(options.store, this.policyService);
  }

  private checkPerConversationAiRateLimit(tenantId: string, conversationId: string): boolean {
    const key = `${tenantId}:${conversationId}`;
    const now = Date.now();
    const oneMinuteAgo = now - 60_000;
    const recent = (this.conversationAiWindowMap.get(key) ?? []).filter((ts) => ts > oneMinuteAgo);
    if (recent.length >= this.envConfig.CONVERSATION_AI_RATE_LIMIT_MAX_PER_MINUTE) {
      this.conversationAiWindowMap.set(key, recent);
      return false;
    }
    recent.push(now);
    this.conversationAiWindowMap.set(key, recent);
    return true;
  }

  async processInboundMessage(
    payload: InboundWhatsAppMessagePayload,
    options: { attemptNumber?: number; maxAttempts?: number; token?: string } = {},
  ): Promise<ProcessInboundResult> {
    const attemptNumber = options.attemptNumber ?? 1;
    const maxAttempts = options.maxAttempts ?? 1;
    const isFinalAttempt = attemptNumber >= maxAttempts;

    const { job, duplicate } = await this.store.createOrGetMessageProcessingJob(
      {
        tenantId: payload.tenantId,
        whatsappAccountId: payload.whatsappAccountId,
        whatsappPhoneNumberId: payload.phoneNumberId,
        webhookEventId: payload.webhookEventId,
        metaMessageId: payload.metaMessageId,
      },
      options.token,
    );

    if (
      duplicate &&
      (job.status === 'SENT' ||
        job.status === 'DELIVERED' ||
        job.status === 'READ' ||
        job.status === 'SKIPPED')
    ) {
      return {
        handled: false,
        replied: false,
        skippedReason: 'WEBHOOK_DUPLICATE',
        job,
      };
    }

    let currentJob = await this.store.updateMessageProcessingJob(
      payload.tenantId,
      job.id,
      {
        status: 'PROCESSING',
        attempts: Math.max(job.attempts + 1, attemptNumber),
        startedAt: job.startedAt ?? new Date().toISOString(),
        errorCode: null,
        errorMessage: null,
      },
      options.token,
    );

    try {
      const context = await this.tenantResolver.resolveInboundContext({
        wabaId: payload.wabaId,
        phoneNumberId: payload.phoneNumberId,
        token: options.token,
      });

      if (!context) {
        currentJob = await this.store.updateMessageProcessingJob(
          payload.tenantId,
          currentJob.id,
          {
            status: 'FAILED',
            errorCode: 'TENANT_NOT_RESOLVED',
            errorMessage: 'No connected tenant phone number matches this webhook event.',
            completedAt: new Date().toISOString(),
          },
          options.token,
        );
        return {
          handled: false,
          replied: false,
          skippedReason: 'TENANT_NOT_RESOLVED',
          job: currentJob,
        };
      }

      const contact: ContactRecord = await this.contactService.upsertFromWebhook(
        {
          tenantId: context.tenantId,
          phoneNumber: payload.fromPhoneNumber,
          waId: payload.waId,
          profileName: payload.profileName,
          lastSeenAt: payload.receivedAtIso,
        },
        options.token,
      );

      const conversation: ConversationRecord =
        await this.conversationService.findOrCreateInboundConversation(
          {
            tenantId: context.tenantId,
            whatsappPhoneNumberId: context.phoneNumber.id,
            contactPhoneNumber: contact.phoneNumber,
            contactId: contact.id,
            botId: context.activeBot?.id ?? null,
            receivedAtIso: payload.receivedAtIso,
          },
          options.token,
        );

      const priorMessages = await this.store.listConversationMessages(
        context.tenantId,
        conversation.id,
        1,
        options.token,
      );
      const isNewContact =
        contact.createdAt === contact.updatedAt && priorMessages.length === 0;

      let inboundMessage = await this.store.findConversationMessageByMetaId(
        context.tenantId,
        payload.metaMessageId,
        options.token,
      );

      if (!inboundMessage) {
        const serviceWindowExpiresAt = this.policyService.computeServiceWindowExpiry(
          payload.receivedAtIso,
        );
        inboundMessage = await this.store.appendConversationMessage(
          {
            tenantId: context.tenantId,
            conversationId: conversation.id,
            direction: 'inbound',
            messageType: payload.messageType,
            content: payload.content,
            metaMessageId: payload.metaMessageId,
            rawMetadata: payload.rawMetadata,
            deliveryStatus: null,
            provider: null,
            modelId: null,
            inputTokens: null,
            outputTokens: null,
            incrementUnread: true,
            lastInboundMessageAt: payload.receivedAtIso,
            serviceWindowExpiresAt,
          },
          options.token,
        );

        try {
          if (isNewContact) {
            await this.store.recordContactActivity(
              context.tenantId,
              {
                contactId: contact.id,
                actorId: 'meta_whatsapp',
                actorType: 'webhook',
                actorName: contact.displayName || contact.phoneNumber,
                activityType: 'created',
                summary: `Contact created from inbound WhatsApp message`,
                metadata: { phoneNumber: contact.phoneNumber, source: 'whatsapp' },
              },
              options.token,
            );
          }

          await this.store.recordContactActivity(
            context.tenantId,
            {
              contactId: contact.id,
              actorId: 'meta_whatsapp',
              actorType: 'webhook',
              actorName: contact.displayName || contact.phoneNumber,
              activityType: 'whatsapp_message',
              summary: `Inbound ${payload.messageType}: ${payload.content.slice(0, 90)}${payload.content.length > 90 ? '...' : ''}`,
              metadata: {
                conversationId: conversation.id,
                metaMessageId: payload.metaMessageId,
                messageType: payload.messageType,
              },
            },
            options.token,
          );
        } catch {
          // Non-fatal CRM activity logging
        }
      }

      currentJob = await this.store.updateMessageProcessingJob(
        context.tenantId,
        currentJob.id,
        {
          conversationId: conversation.id,
          contactId: contact.id,
        },
        options.token,
      );

      // Guard 1: Contact opt-out or blocked state
      const contactCheck = this.policyService.checkContactMessagingAllowed(contact);
      if (!contactCheck.allowed) {
        currentJob = await this.store.updateMessageProcessingJob(
          context.tenantId,
          currentJob.id,
          {
            status: 'SKIPPED',
            errorCode: contactCheck.reasonCode ?? 'CONTACT_BLOCKED',
            errorMessage: contactCheck.reasonMessage ?? null,
            completedAt: new Date().toISOString(),
          },
          options.token,
        );
        return {
          handled: true,
          replied: false,
          skippedReason: contactCheck.reasonCode,
          job: currentJob,
          conversationId: conversation.id,
          inboundMessage,
        };
      }

      // Guard 2: Human takeover or AI paused on conversation
      if (conversation.handlingMode !== 'AI_ACTIVE') {
        const reason = `HANDLING_MODE_${conversation.handlingMode}`;
        currentJob = await this.store.updateMessageProcessingJob(
          context.tenantId,
          currentJob.id,
          {
            status: 'SKIPPED',
            errorCode: reason,
            errorMessage: `Auto-reply skipped because conversation mode is ${conversation.handlingMode}.`,
            completedAt: new Date().toISOString(),
          },
          options.token,
        );
        return {
          handled: true,
          replied: false,
          skippedReason: reason,
          job: currentJob,
          conversationId: conversation.id,
          inboundMessage,
        };
      }

      // Guard 3: Missing or paused bot
      if (!context.activeBot || !context.botSettings) {
        const reason =
          context.botResolutionReason === 'NO_ACTIVE_BOT_FOR_PHONE' &&
          this.envConfig.NO_ACTIVE_BOT_POLICY === 'disabled'
            ? 'BOT_NOT_ACTIVE'
            : context.botResolutionReason;

        currentJob = await this.store.updateMessageProcessingJob(
          context.tenantId,
          currentJob.id,
          {
            status: 'SKIPPED',
            errorCode: 'BOT_NOT_ACTIVE',
            errorMessage: `Auto-reply skipped (${reason}).`,
            completedAt: new Date().toISOString(),
          },
          options.token,
        );
        return {
          handled: true,
          replied: false,
          skippedReason: reason,
          job: currentJob,
          conversationId: conversation.id,
          inboundMessage,
        };
      }

      // Guard 4: Unsupported inbound media types for text LLM generation
      const aiSupportedTypes: ConversationMessageType[] = ['text', 'interactive', 'button'];
      if (!aiSupportedTypes.includes(payload.messageType)) {
        currentJob = await this.store.updateMessageProcessingJob(
          context.tenantId,
          currentJob.id,
          {
            status: 'SKIPPED',
            errorCode: 'UNSUPPORTED_MEDIA_AUTO_REPLY',
            errorMessage: `Persisted ${payload.messageType} message without automated AI text reply.`,
            completedAt: new Date().toISOString(),
          },
          options.token,
        );
        return {
          handled: true,
          replied: false,
          skippedReason: 'UNSUPPORTED_MEDIA_AUTO_REPLY',
          job: currentJob,
          conversationId: conversation.id,
          inboundMessage,
        };
      }

      // Guard 5: Per-conversation AI flood rate limit
      if (!this.checkPerConversationAiRateLimit(context.tenantId, conversation.id)) {
        currentJob = await this.store.updateMessageProcessingJob(
          context.tenantId,
          currentJob.id,
          {
            status: 'SKIPPED',
            errorCode: 'AI_RATE_LIMIT',
            errorMessage: 'Per-conversation AI reply rate limit reached.',
            completedAt: new Date().toISOString(),
          },
          options.token,
        );
        return {
          handled: true,
          replied: false,
          skippedReason: 'AI_RATE_LIMIT',
          job: currentJob,
          conversationId: conversation.id,
          inboundMessage,
        };
      }

      // Guard 6: Prevent duplicate outbound reply to the same inbound Meta message ID
      const recentMessages = await this.store.listConversationMessages(
        context.tenantId,
        conversation.id,
        20,
        options.token,
      );
      const alreadyReplied = recentMessages.find(
        (m) =>
          m.direction === 'outbound' &&
          m.rawMetadata?.inReplyToMetaMessageId === payload.metaMessageId &&
          m.deliveryStatus !== 'FAILED',
      );
      if (alreadyReplied) {
        currentJob = await this.store.updateMessageProcessingJob(
          context.tenantId,
          currentJob.id,
          {
            status: alreadyReplied.deliveryStatus === 'READ' ? 'READ' : 'SENT',
            completedAt: new Date().toISOString(),
          },
          options.token,
        );
        return {
          handled: true,
          replied: false,
          skippedReason: 'WEBHOOK_DUPLICATE',
          job: currentJob,
          conversationId: conversation.id,
          inboundMessage,
          outboundMessage: alreadyReplied,
        };
      }

      // Optional read receipt when typing indicator setting is enabled
      if (context.botSettings.typingIndicatorEnabled && this.cloudApiClient.markMessageAsRead) {
        await this.cloudApiClient
          .markMessageAsRead({
            phoneNumberId: context.phoneNumber.phoneNumberId,
            accessToken: context.accessToken,
            messageId: payload.metaMessageId,
          })
          .catch(() => {});
      }

      currentJob = await this.store.updateMessageProcessingJob(
        context.tenantId,
        currentJob.id,
        { status: 'AI_GENERATING' },
        options.token,
      );

      const tenantWorkspace = await this.store.getTenantById(context.tenantId, options.token);

      let replyText = '';
      let aiProvider: ConversationMessageRecord['provider'] = context.activeBot.provider;
      let aiModelId: string | null = context.activeBot.modelId;
      let inputTokens = 0;
      let outputTokens = 0;
      let usedFallback = false;

      try {
        const aiResult = await this.aiResponseService.generateWhatsAppReply({
          tenantId: context.tenantId,
          workspaceName: tenantWorkspace?.businessName || tenantWorkspace?.name,
          bot: context.activeBot,
          settings: context.botSettings,
          conversationId: conversation.id,
          inboundMessage: payload.content,
          excludeMessageId: inboundMessage.id,
          knowledgeContextProvider: this.knowledgeContextProvider,
          token: options.token,
        });
        replyText = aiResult.reply;
        aiProvider = aiResult.provider;
        aiModelId = aiResult.modelId;
        inputTokens = aiResult.inputTokens;
        outputTokens = aiResult.outputTokens;
      } catch (aiError) {
        const isRetryableAiError =
          aiError instanceof AIProviderError ? aiError.retryable : false;
        const aiErrorCode =
          aiError instanceof AIProviderError
            ? aiError.code
            : aiError instanceof AppError
              ? aiError.code
              : 'AI_PROVIDER_ERROR';
        const aiErrorMessage =
          aiError instanceof Error ? aiError.message.slice(0, 300) : 'AI reply generation failed';

        if (!isFinalAttempt && isRetryableAiError) {
          await this.store.updateMessageProcessingJob(
            context.tenantId,
            currentJob.id,
            {
              status: 'PROCESSING',
              errorCode: aiErrorCode,
              errorMessage: aiErrorMessage,
            },
            options.token,
          );
          throw aiError;
        }

        if (
          context.botSettings.fallbackEnabled &&
          context.activeBot.fallbackMessage.trim().length > 0
        ) {
          replyText = context.activeBot.fallbackMessage.trim();
          aiProvider = context.activeBot.provider;
          aiModelId = context.activeBot.modelId;
          usedFallback = true;
          logStructured('warn', 'Using bot fallback message after AI generation error', {
            tenantId: context.tenantId,
            conversationId: conversation.id,
            botId: context.activeBot.id,
            errorCode: aiErrorCode,
          });
        } else {
          currentJob = await this.store.updateMessageProcessingJob(
            context.tenantId,
            currentJob.id,
            {
              status: 'FAILED',
              errorCode: aiErrorCode,
              errorMessage: aiErrorMessage,
              completedAt: new Date().toISOString(),
            },
            options.token,
          );
          return {
            handled: true,
            replied: false,
            skippedReason: aiErrorCode,
            job: currentJob,
            conversationId: conversation.id,
            inboundMessage,
          };
        }
      }

      if (
        context.botSettings.responseDelaySeconds > 0 &&
        this.envConfig.NODE_ENV !== 'test'
      ) {
        const delayMs = Math.min(context.botSettings.responseDelaySeconds * 1000, 15000);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }

      currentJob = await this.store.updateMessageProcessingJob(
        context.tenantId,
        currentJob.id,
        { status: 'SENDING' },
        options.token,
      );

      let outboundMessage = await this.store.appendConversationMessage(
        {
          tenantId: context.tenantId,
          conversationId: conversation.id,
          direction: 'outbound',
          messageType: 'text',
          content: replyText,
          metaMessageId: null,
          rawMetadata: {
            inReplyToMetaMessageId: payload.metaMessageId,
            usedFallback,
            automated: true,
          },
          deliveryStatus: 'PENDING',
          provider: aiProvider,
          modelId: aiModelId,
          inputTokens,
          outputTokens,
        },
        options.token,
      );

      await this.store.recordOutboundMessageAttempt(
        {
          tenantId: context.tenantId,
          conversationId: conversation.id,
          messageId: outboundMessage.id,
          attemptNumber,
          status: 'PENDING',
        },
        options.token,
      );

      try {
        const sendResult = await this.cloudApiClient.sendTextMessage({
          phoneNumberId: context.phoneNumber.phoneNumberId,
          accessToken: context.accessToken,
          to: contact.phoneNumber,
          body: replyText,
          replyToMessageId: payload.metaMessageId,
        });

        const sentAtIso = new Date().toISOString();
        const finalized = await this.store.finalizeOutboundMessageDispatch(
          {
            tenantId: context.tenantId,
            messageId: outboundMessage.id,
            status: 'SENT',
            metaMessageId: sendResult.metaMessageId,
            timestampIso: sentAtIso,
          },
          options.token,
        );
        if (finalized) {
          outboundMessage = finalized;
        }

        await this.store.recordOutboundMessageAttempt(
          {
            tenantId: context.tenantId,
            conversationId: conversation.id,
            messageId: outboundMessage.id,
            attemptNumber,
            status: 'SENT',
            metaMessageId: sendResult.metaMessageId,
          },
          options.token,
        );

        currentJob = await this.store.updateMessageProcessingJob(
          context.tenantId,
          currentJob.id,
          {
            status: 'SENT',
            errorCode: null,
            errorMessage: null,
            completedAt: sentAtIso,
          },
          options.token,
        );

        return {
          handled: true,
          replied: true,
          job: currentJob,
          conversationId: conversation.id,
          inboundMessage,
          outboundMessage,
          usedFallback,
        };
      } catch (sendError) {
        const errorCode =
          sendError instanceof WhatsAppCloudApiError
            ? sendError.code
            : 'META_MESSAGE_REJECTED';
        const errorMessage =
          sendError instanceof Error ? sendError.message.slice(0, 300) : 'WhatsApp send failed';
        const retryable =
          sendError instanceof WhatsAppCloudApiError ? sendError.retryable : false;

        const failedIso = new Date().toISOString();
        const finalized = await this.store.finalizeOutboundMessageDispatch(
          {
            tenantId: context.tenantId,
            messageId: outboundMessage.id,
            status: 'FAILED',
            timestampIso: failedIso,
            failureCode: errorCode,
          },
          options.token,
        );
        if (finalized) {
          outboundMessage = finalized;
        }

        await this.store.recordOutboundMessageAttempt(
          {
            tenantId: context.tenantId,
            conversationId: conversation.id,
            messageId: outboundMessage.id,
            attemptNumber,
            status: 'FAILED',
            errorCode,
            errorMessage,
          },
          options.token,
        );

        currentJob = await this.store.updateMessageProcessingJob(
          context.tenantId,
          currentJob.id,
          {
            status: !isFinalAttempt && retryable ? 'SENDING' : 'FAILED',
            errorCode,
            errorMessage,
            completedAt: !isFinalAttempt && retryable ? null : failedIso,
          },
          options.token,
        );

        if (!isFinalAttempt && retryable) {
          throw sendError;
        }

        return {
          handled: true,
          replied: false,
          skippedReason: errorCode,
          job: currentJob,
          conversationId: conversation.id,
          inboundMessage,
          outboundMessage,
        };
      }
    } catch (unexpectedError) {
      logStructured('error', 'Inbound WhatsApp message processing failed', {
        tenantId: payload.tenantId,
        metaMessageId: payload.metaMessageId,
        errorMessage:
          unexpectedError instanceof Error
            ? unexpectedError.message.slice(0, 240)
            : String(unexpectedError),
      });
      throw unexpectedError;
    }
  }

  async sendManualMessage(params: {
    tenantId: string;
    actorUid: string;
    conversationId: string;
    input: ManualSendInput;
    token: string;
  }): Promise<{ conversation: ConversationRecord; message: ConversationMessageRecord }> {
    const conversation = await this.store.getConversationById(
      params.tenantId,
      params.conversationId,
      params.token,
    );
    if (!conversation || conversation.tenantId !== params.tenantId) {
      throw new NotFoundError('Conversation not found in this workspace');
    }

    const contact = conversation.contactId
      ? await this.store.getContactById(params.tenantId, conversation.contactId, params.token)
      : null;

    this.policyService.assertOutboundSendAllowed({
      conversation,
      contact,
      messageType: params.input.type,
    });

    const phones = await this.store.listTenantWhatsAppPhoneNumbers(params.tenantId, params.token);
    const phone = phones.find((p) => p.id === conversation.whatsappPhoneNumberId);
    if (!phone) {
      throw new ConflictError(
        'The WhatsApp Business phone number for this conversation is no longer connected.',
      );
    }

    const accessToken = await this.tenantResolver.resolveAccountAccessToken(
      params.tenantId,
      phone.whatsappAccountId,
      params.token,
    );

    const messageContent =
      params.input.type === 'text'
        ? params.input.content.trim()
        : `Template: ${params.input.templateName} (${params.input.languageCode})${
            params.input.bodyParameters?.length
              ? ` — ${params.input.bodyParameters.join(', ')}`
              : ''
          }`;

    let outboundMessage = await this.store.appendConversationMessage(
      {
        tenantId: params.tenantId,
        conversationId: conversation.id,
        direction: 'outbound',
        messageType: params.input.type === 'template' ? 'template' : 'text',
        content: messageContent,
        metaMessageId: null,
        rawMetadata:
          params.input.type === 'template'
            ? {
                manual: true,
                actorUid: params.actorUid,
                templateName: params.input.templateName,
                languageCode: params.input.languageCode,
                bodyParameters: params.input.bodyParameters ?? [],
              }
            : {
                manual: true,
                actorUid: params.actorUid,
              },
        deliveryStatus: 'PENDING',
        provider: null,
        modelId: null,
        inputTokens: null,
        outputTokens: null,
      },
      params.token,
    );

    await this.store.recordOutboundMessageAttempt(
      {
        tenantId: params.tenantId,
        conversationId: conversation.id,
        messageId: outboundMessage.id,
        attemptNumber: 1,
        status: 'PENDING',
      },
      params.token,
    );

    try {
      const sendResult =
        params.input.type === 'text'
          ? await this.cloudApiClient.sendTextMessage({
              phoneNumberId: phone.phoneNumberId,
              accessToken,
              to: conversation.contactPhoneNumber,
              body: params.input.content.trim(),
            })
          : await this.cloudApiClient.sendTemplateMessage({
              phoneNumberId: phone.phoneNumberId,
              accessToken,
              to: conversation.contactPhoneNumber,
              templateName: params.input.templateName,
              languageCode: params.input.languageCode,
              bodyParameters: params.input.bodyParameters,
            });

      const sentAtIso = new Date().toISOString();
      const finalized = await this.store.finalizeOutboundMessageDispatch(
        {
          tenantId: params.tenantId,
          messageId: outboundMessage.id,
          status: 'SENT',
          metaMessageId: sendResult.metaMessageId,
          timestampIso: sentAtIso,
        },
        params.token,
      );
      if (finalized) {
        outboundMessage = finalized;
      }

      await this.store.recordOutboundMessageAttempt(
        {
          tenantId: params.tenantId,
          conversationId: conversation.id,
          messageId: outboundMessage.id,
          attemptNumber: 1,
          status: 'SENT',
          metaMessageId: sendResult.metaMessageId,
        },
        params.token,
      );

      // Clear unread badge and pause AI bot when a human agent manually replies
      const shouldSwitchToHuman = conversation.handlingMode === 'AI_ACTIVE';
      const updatedConversation = await this.store.updateConversation(
        params.tenantId,
        conversation.id,
        {
          unreadCount: 0,
          ...(shouldSwitchToHuman ? { handlingMode: 'HUMAN_HANDLING' } : {}),
        },
        params.token,
      );

      if (shouldSwitchToHuman) {
        await this.store.createConversationHandover(
          params.tenantId,
          {
            conversationId: conversation.id,
            action: 'ai_paused',
            actorId: params.actorUid,
            actorName: params.actorUid,
            reason: 'Automatic pause on manual agent reply',
          },
          params.token,
        ).catch(() => {});
      }

      return {
        conversation: updatedConversation,
        message: outboundMessage,
      };
    } catch (sendError) {
      const errorCode =
        sendError instanceof WhatsAppCloudApiError ? sendError.code : 'META_MESSAGE_REJECTED';
      const errorMessage =
        sendError instanceof Error ? sendError.message.slice(0, 300) : 'WhatsApp send failed';

      await this.store.finalizeOutboundMessageDispatch(
        {
          tenantId: params.tenantId,
          messageId: outboundMessage.id,
          status: 'FAILED',
          timestampIso: new Date().toISOString(),
          failureCode: errorCode,
        },
        params.token,
      );

      await this.store.recordOutboundMessageAttempt(
        {
          tenantId: params.tenantId,
          conversationId: conversation.id,
          messageId: outboundMessage.id,
          attemptNumber: 1,
          status: 'FAILED',
          errorCode,
          errorMessage,
        },
        params.token,
      );

      throw sendError;
    }
  }
}
