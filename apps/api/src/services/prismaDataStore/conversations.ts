import type {
  Conversation,
  ConversationMessage,
  MessageProcessingJob,
  OutboundMessageAttempt,
  Prisma,
} from '@prisma/client';
import type {
  ConversationHandlingMode,
  ConversationMessageRecord,
  ConversationRecord,
  ConversationStatus,
  DeliveryStatus,
  MessageProcessingJobRecord,
  MessageProcessingJobStatus,
  MessagingUsageSummary,
  OutboundMessageAttemptRecord,
  PaginatedResult,
} from '../../../../../packages/shared/src/index.ts';
import type { AppendConversationMessageInput } from '../datastore.interface.ts';
import { NotFoundError } from '../../utils/errors.ts';
import { AIBotsModule } from './aiBots.ts';

function isoOf(value: Date | null | undefined): string {
  return value instanceof Date ? value.toISOString() : '';
}

function nullableIsoOf(value: Date | null | undefined): string | null {
  return value instanceof Date ? value.toISOString() : null;
}

function mapConversationRow(conv: Conversation): ConversationRecord {
  return {
    id: conv.id,
    tenantId: conv.tenantId,
    botId: conv.botId,
    whatsappPhoneNumberId: conv.whatsappPhoneNumberId,
    contactId: conv.contactId,
    contactPhoneNumber: conv.contactPhoneNumber,
    status: conv.status,
    handlingMode: conv.handlingMode,
    assignedAgentId: conv.assignedAgentId ?? null,
    assignedAgentName: conv.assignedAgentName ?? null,
    unreadCount: conv.unreadCount,
    lastInboundMessageAt: nullableIsoOf(conv.lastInboundMessageAt),
    serviceWindowExpiresAt: nullableIsoOf(conv.serviceWindowExpiresAt),
    lastMessagePreview: conv.lastMessagePreview ?? null,
    lastMessageAt: isoOf(conv.lastMessageAt),
    createdAt: isoOf(conv.createdAt),
    updatedAt: isoOf(conv.updatedAt),
  };
}

function mapConversationMessageRow(msg: ConversationMessage): ConversationMessageRecord {
  return {
    id: msg.id,
    tenantId: msg.tenantId,
    conversationId: msg.conversationId,
    direction: msg.direction,
    messageType: msg.messageType,
    content: msg.content,
    metaMessageId: msg.metaMessageId ?? null,
    rawMetadata: (msg.rawMetadata as Record<string, unknown> | null) ?? null,
    deliveryStatus: msg.deliveryStatus ?? null,
    sentAt: nullableIsoOf(msg.sentAt),
    deliveredAt: nullableIsoOf(msg.deliveredAt),
    readAt: nullableIsoOf(msg.readAt),
    failedAt: nullableIsoOf(msg.failedAt),
    failureCode: msg.failureCode ?? null,
    provider: msg.provider ?? null,
    modelId: msg.modelId ?? null,
    inputTokens: msg.inputTokens ?? null,
    outputTokens: msg.outputTokens ?? null,
    createdAt: isoOf(msg.createdAt),
  };
}

function mapMessageProcessingJobRow(job: MessageProcessingJob): MessageProcessingJobRecord {
  return {
    id: job.id,
    tenantId: job.tenantId,
    whatsappAccountId: job.whatsappAccountId,
    whatsappPhoneNumberId: job.whatsappPhoneNumberId,
    webhookEventId: job.webhookEventId,
    metaMessageId: job.metaMessageId,
    conversationId: job.conversationId ?? null,
    contactId: job.contactId ?? null,
    status: job.status,
    attempts: job.attempts,
    errorCode: job.errorCode ?? null,
    errorMessage: job.errorMessage ?? null,
    startedAt: nullableIsoOf(job.startedAt),
    completedAt: nullableIsoOf(job.completedAt),
    createdAt: isoOf(job.createdAt),
    updatedAt: isoOf(job.updatedAt),
  };
}

const OUTBOUND_ATTEMPT_STATUS: Record<
  'PENDING' | 'SENT' | 'FAILED',
  'pending' | 'sent' | 'failed'
> = {
  PENDING: 'pending',
  SENT: 'sent',
  FAILED: 'failed',
};

function mapOutboundAttemptRow(attempt: OutboundMessageAttempt): OutboundMessageAttemptRecord {
  return {
    id: attempt.id,
    tenantId: attempt.tenantId,
    conversationId: attempt.conversationId,
    messageId: attempt.messageId,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status.toUpperCase() as 'PENDING' | 'SENT' | 'FAILED',
    metaMessageId: attempt.metaMessageId ?? null,
    errorCode: attempt.errorCode ?? null,
    errorMessage: attempt.errorMessage ?? null,
    createdAt: isoOf(attempt.createdAt),
  };
}

/**
 * Conversation, message, delivery and asynchronous message-processing
 * persistence backed by Prisma.
 *
 * Ported from the Firestore REST implementation; the legacy `token` parameter
 * is kept only for interface compatibility and is intentionally unused.
 */
export class ConversationsModule extends AIBotsModule {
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
    void token;
    const contactPhoneNumber = params.contactPhoneNumber.slice(0, 64);

    const existing = await this.prisma.conversation.findFirst({
      where: {
        tenantId: params.tenantId,
        whatsappPhoneNumberId: params.whatsappPhoneNumberId,
        contactPhoneNumber,
      },
    });
    if (existing) return mapConversationRow(existing);

    const created = await this.prisma.conversation.create({
      data: {
        id: this.randomId('cnv'),
        tenantId: params.tenantId,
        botId: params.botId,
        whatsappPhoneNumberId: params.whatsappPhoneNumberId,
        contactId: params.contactId ?? null,
        contactPhoneNumber,
        status: 'open',
        handlingMode: 'AI_ACTIVE',
        unreadCount: 0,
      },
    });

    return mapConversationRow(created);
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
    void token;
    const contactPhoneNumber = params.contactPhoneNumber.slice(0, 64);
    const now = new Date();

    const existingOpen = await this.prisma.conversation.findFirst({
      where: {
        tenantId: params.tenantId,
        whatsappPhoneNumberId: params.whatsappPhoneNumberId,
        contactPhoneNumber,
        status: 'open',
      },
    });

    if (existingOpen) {
      const data: Prisma.ConversationUncheckedUpdateInput = {};
      if (params.contactId != null) data.contactId = params.contactId;
      if (params.botId != null) data.botId = params.botId;
      if (params.isInboundCustomerMessage) {
        data.lastInboundMessageAt =
          this.parseDate(params.lastInboundMessageAt) ?? now;
        const serviceWindow = this.parseDate(params.serviceWindowExpiresAt);
        if (serviceWindow) data.serviceWindowExpiresAt = serviceWindow;
      }

      if (Object.keys(data).length > 0) {
        const updated = await this.prisma.conversation.update({
          where: { id: existingOpen.id },
          data,
        });
        return mapConversationRow(updated);
      }
      return mapConversationRow(existingOpen);
    }

    const created = await this.prisma.conversation.create({
      data: {
        id: this.randomId('wa_cnv'),
        tenantId: params.tenantId,
        botId: params.botId,
        whatsappPhoneNumberId: params.whatsappPhoneNumberId,
        contactId: params.contactId,
        contactPhoneNumber,
        status: 'open',
        handlingMode: 'AI_ACTIVE',
        unreadCount: 0,
        lastInboundMessageAt: params.isInboundCustomerMessage
          ? this.parseDate(params.lastInboundMessageAt) ?? now
          : null,
        serviceWindowExpiresAt: params.isInboundCustomerMessage
          ? this.parseDate(params.serviceWindowExpiresAt)
          : null,
      },
    });

    return mapConversationRow(created);
  }

  async appendConversationMessage(
    params: AppendConversationMessageInput,
    token?: string,
  ): Promise<ConversationMessageRecord> {
    void token;
    const now = new Date();
    const cleanContent = params.content.slice(0, 12000);
    const preview = cleanContent.slice(0, 160);

    const messageData: Prisma.ConversationMessageUncheckedCreateInput = {
      id: this.randomId('msg'),
      tenantId: params.tenantId,
      conversationId: params.conversationId,
      direction: params.direction,
      messageType: params.messageType,
      content: cleanContent,
      metaMessageId: params.metaMessageId ?? null,
      rawMetadata: params.rawMetadata
        ? (params.rawMetadata as Prisma.InputJsonValue)
        : undefined,
      deliveryStatus: params.deliveryStatus ?? null,
      sentAt: this.parseDate(params.sentAt),
      failedAt: params.deliveryStatus === 'FAILED' ? now : null,
      failureCode: params.failureCode ?? null,
      provider: params.provider ?? null,
      modelId: params.modelId,
      inputTokens:
        params.inputTokens !== null ? Math.max(0, Math.trunc(params.inputTokens)) : null,
      outputTokens:
        params.outputTokens !== null ? Math.max(0, Math.trunc(params.outputTokens)) : null,
    };

    const conversation = await this.prisma.conversation.findFirst({
      where: { id: params.conversationId, tenantId: params.tenantId },
    });

    if (!conversation) {
      const message = await this.prisma.conversationMessage.create({ data: messageData });
      return mapConversationMessageRow(message);
    }

    const conversationData: Prisma.ConversationUncheckedUpdateInput = {
      status: conversation.status === 'archived' ? 'archived' : 'open',
      lastMessagePreview: preview,
      lastMessageAt: now,
    };
    if (params.incrementUnread) {
      conversationData.unreadCount = conversation.unreadCount + 1;
    }
    const inboundAt = this.parseDate(params.lastInboundMessageAt);
    if (inboundAt) conversationData.lastInboundMessageAt = inboundAt;
    const serviceWindow = this.parseDate(params.serviceWindowExpiresAt);
    if (serviceWindow) conversationData.serviceWindowExpiresAt = serviceWindow;

    const [message] = await this.prisma.$transaction([
      this.prisma.conversationMessage.create({ data: messageData }),
      this.prisma.conversation.update({ where: { id: conversation.id }, data: conversationData }),
    ]);

    return mapConversationMessageRow(message);
  }

  async listConversationMessages(
    tenantId: string,
    conversationId: string,
    limit: number,
    token?: string,
  ): Promise<ConversationMessageRecord[]> {
    void token;
    const take = Math.max(1, Math.trunc(limit));
    const messages = await this.prisma.conversationMessage.findMany({
      where: { tenantId, conversationId },
      orderBy: { createdAt: 'desc' },
      take,
    });
    return messages.reverse().map(mapConversationMessageRow);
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
    void token;

    const [conversations, bots, phones, contacts] = await Promise.all([
      this.prisma.conversation.findMany({ where: { tenantId } }),
      this.prisma.aIBot.findMany({ where: { tenantId }, select: { id: true, name: true } }),
      this.prisma.whatsAppPhoneNumber.findMany({
        where: { tenantId },
        select: { id: true, phoneNumberId: true, displayPhoneNumber: true },
      }),
      this.prisma.contact.findMany({
        where: { tenantId },
        select: { id: true, displayName: true, profileName: true },
      }),
    ]);

    const botNameById = new Map(bots.map((bot) => [bot.id, bot.name]));
    const phoneDisplayById = new Map<string, string>();
    for (const phone of phones) {
      phoneDisplayById.set(phone.id, phone.displayPhoneNumber);
      phoneDisplayById.set(phone.phoneNumberId, phone.displayPhoneNumber);
    }
    const contactById = new Map(contacts.map((contact) => [contact.id, contact]));

    const searchLower = query.search?.trim().toLowerCase() ?? '';

    const filtered = conversations
      .map((conv) => {
        const contact = conv.contactId ? contactById.get(conv.contactId) : undefined;
        const record: ConversationRecord = {
          ...mapConversationRow(conv),
          botName: conv.botId ? botNameById.get(conv.botId) ?? null : null,
          displayPhoneNumber: phoneDisplayById.get(conv.whatsappPhoneNumberId) ?? null,
          contactName: contact?.displayName || contact?.profileName || null,
        };
        return record;
      })
      .filter((conv) => {
        if (query.status && query.status !== 'all' && conv.status !== query.status) return false;
        if (
          query.handlingMode &&
          query.handlingMode !== 'all' &&
          conv.handlingMode !== query.handlingMode
        ) {
          return false;
        }
        if (query.assignedAgentId && conv.assignedAgentId !== query.assignedAgentId) return false;
        if (query.unassignedOnly && conv.assignedAgentId) return false;
        if (query.unreadOnly && conv.unreadCount <= 0) return false;
        if (searchLower) {
          const hay = `${conv.contactPhoneNumber} ${conv.contactName ?? ''} ${
            conv.lastMessagePreview ?? ''
          }`.toLowerCase();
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
    void token;
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, tenantId },
    });
    if (!conversation) return null;
    return this.convEnrich(conversation);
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
    token: string,
  ): Promise<ConversationRecord> {
    void token;
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, tenantId },
    });
    if (!conversation) {
      throw new NotFoundError('Conversation not found in this workspace');
    }

    const data: Prisma.ConversationUncheckedUpdateInput = {};
    if (input.status !== undefined) data.status = input.status;
    if (input.handlingMode !== undefined) data.handlingMode = input.handlingMode;
    if (input.unreadCount !== undefined) {
      data.unreadCount = Math.max(0, Math.trunc(input.unreadCount));
    }
    if (input.botId !== undefined) data.botId = input.botId;
    if (input.assignedAgentId !== undefined) data.assignedAgentId = input.assignedAgentId;
    if (input.assignedAgentName !== undefined) data.assignedAgentName = input.assignedAgentName;

    if (Object.keys(data).length > 0) {
      const updated = await this.prisma.conversation.update({
        where: { id: conversationId },
        data,
      });
      return this.convEnrich(updated);
    }
    return this.convEnrich(conversation);
  }

  async findConversationMessageByMetaId(
    tenantId: string,
    metaMessageId: string,
    token?: string,
  ): Promise<ConversationMessageRecord | null> {
    void token;
    const message = await this.prisma.conversationMessage.findFirst({
      where: { tenantId, metaMessageId },
    });
    return message ? mapConversationMessageRow(message) : null;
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

    const rank: Record<DeliveryStatus, number> = {
      PENDING: 1,
      SENT: 2,
      DELIVERED: 3,
      READ: 4,
      FAILED: 0,
    };

    const currentStatus: DeliveryStatus = existing.deliveryStatus ?? 'PENDING';
    let nextStatus: DeliveryStatus = currentStatus;

    if (params.status === 'FAILED') {
      // Never regress a message that is already DELIVERED or READ.
      if (currentStatus === 'DELIVERED' || currentStatus === 'READ') return existing;
      nextStatus = 'FAILED';
    } else if (rank[params.status] > rank[currentStatus]) {
      nextStatus = params.status;
    }

    const data: Prisma.ConversationMessageUncheckedUpdateInput = {
      deliveryStatus: nextStatus,
    };
    if (params.status === 'SENT' && !existing.sentAt) {
      data.sentAt = this.parseDate(params.timestampIso);
    }
    if (params.status === 'DELIVERED' && !existing.deliveredAt) {
      data.deliveredAt = this.parseDate(params.timestampIso);
    }
    if (params.status === 'READ' && !existing.readAt) {
      data.readAt = this.parseDate(params.timestampIso);
    }
    if (params.status === 'FAILED') {
      if (!existing.failedAt) data.failedAt = this.parseDate(params.timestampIso);
      if (params.failureCode) data.failureCode = params.failureCode;
    }

    const updated = await this.prisma.conversationMessage.update({
      where: { id: existing.id },
      data,
    });
    return mapConversationMessageRow(updated);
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
    void token;
    const existing = await this.prisma.conversationMessage.findFirst({
      where: { id: params.messageId, tenantId: params.tenantId },
    });
    if (!existing) return null;

    const data: Prisma.ConversationMessageUncheckedUpdateInput = {
      deliveryStatus: params.status,
    };
    if (params.metaMessageId) data.metaMessageId = params.metaMessageId;
    if (params.status === 'SENT' && !existing.sentAt) {
      data.sentAt = this.parseDate(params.timestampIso);
    }
    if (params.status === 'FAILED') {
      data.failedAt = this.parseDate(params.timestampIso);
      data.failureCode = params.failureCode ?? null;
    }

    const updated = await this.prisma.conversationMessage.update({
      where: { id: params.messageId },
      data,
    });
    return mapConversationMessageRow(updated);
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
    void token;
    const metaMessageId = input.metaMessageId.slice(0, 200);
    const webhookEventId = input.webhookEventId.slice(0, 200);

    const existing = await this.prisma.messageProcessingJob.findFirst({
      where: { tenantId: input.tenantId, metaMessageId },
    });
    if (existing) {
      return { job: mapMessageProcessingJobRow(existing), duplicate: true };
    }

    try {
      const created = await this.prisma.messageProcessingJob.create({
        data: {
          id: this.deterministicId('job', input.tenantId, metaMessageId),
          tenantId: input.tenantId,
          whatsappAccountId: input.whatsappAccountId,
          whatsappPhoneNumberId: input.whatsappPhoneNumberId,
          webhookEventId,
          metaMessageId,
          status: 'RECEIVED',
          attempts: 0,
        },
      });
      return { job: mapMessageProcessingJobRow(created), duplicate: false };
    } catch (error) {
      if ((error as { code?: string } | null)?.code === 'P2002') {
        const raced = await this.prisma.messageProcessingJob.findFirst({
          where: { tenantId: input.tenantId, metaMessageId },
        });
        if (raced) {
          return { job: mapMessageProcessingJobRow(raced), duplicate: true };
        }
      }
      throw error;
    }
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
    void token;
    const existing = await this.prisma.messageProcessingJob.findFirst({
      where: { id: jobId, tenantId },
    });
    if (!existing) throw new NotFoundError('Message processing job not found');

    const data: Prisma.MessageProcessingJobUncheckedUpdateInput = {};
    if (patch.status !== undefined) data.status = patch.status;
    if (patch.conversationId !== undefined) data.conversationId = patch.conversationId;
    if (patch.contactId !== undefined) data.contactId = patch.contactId;
    if (patch.attempts !== undefined) data.attempts = patch.attempts;
    if (patch.errorCode !== undefined) data.errorCode = patch.errorCode;
    if (patch.errorMessage !== undefined) {
      data.errorMessage = patch.errorMessage ? patch.errorMessage.slice(0, 400) : null;
    }
    if (patch.startedAt !== undefined) data.startedAt = this.parseDate(patch.startedAt);
    if (patch.completedAt !== undefined) data.completedAt = this.parseDate(patch.completedAt);

    const updated = await this.prisma.messageProcessingJob.update({
      where: { id: jobId },
      data,
    });
    return mapMessageProcessingJobRow(updated);
  }

  async listMessageProcessingJobs(
    tenantId: string,
    limit: number,
    token?: string,
  ): Promise<MessageProcessingJobRecord[]> {
    void token;
    const jobs = await this.prisma.messageProcessingJob.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: Math.max(1, Math.trunc(limit)),
    });
    return jobs.map(mapMessageProcessingJobRow);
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
    void token;
    const created = await this.prisma.outboundMessageAttempt.create({
      data: {
        id: this.randomId('att'),
        tenantId: input.tenantId,
        conversationId: input.conversationId,
        messageId: input.messageId,
        attemptNumber: Math.max(1, Math.trunc(input.attemptNumber)),
        status: OUTBOUND_ATTEMPT_STATUS[input.status],
        metaMessageId: input.metaMessageId ?? null,
        errorCode: input.errorCode ?? null,
        errorMessage: input.errorMessage ? input.errorMessage.slice(0, 400) : null,
      },
    });
    return mapOutboundAttemptRow(created);
  }

  async listOutboundMessageAttempts(
    tenantId: string,
    messageId: string,
    token?: string,
  ): Promise<OutboundMessageAttemptRecord[]> {
    void token;
    const attempts = await this.prisma.outboundMessageAttempt.findMany({
      where: { tenantId, messageId },
      orderBy: { attemptNumber: 'asc' },
    });
    return attempts.map(mapOutboundAttemptRow);
  }

  async getMessagingUsageSummary(
    tenantId: string,
    token: string,
  ): Promise<MessagingUsageSummary> {
    void token;
    const [messages, conversations] = await Promise.all([
      this.prisma.conversationMessage.findMany({ where: { tenantId } }),
      this.prisma.conversation.findMany({ where: { tenantId } }),
    ]);

    const nowMs = Date.now();
    const outbound = messages.filter((m) => m.direction === 'outbound');
    const inbound = messages.filter((m) => m.direction === 'inbound');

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
      openConversations: conversations.filter((c) => c.status === 'open').length,
      activeWindowConversations: conversations.filter(
        (c) => c.serviceWindowExpiresAt !== null && c.serviceWindowExpiresAt.getTime() > nowMs,
      ).length,
    };
  }

  private async convEnrich(conversation: Conversation): Promise<ConversationRecord> {
    const [bot, phone, contact] = await Promise.all([
      conversation.botId
        ? this.prisma.aIBot.findFirst({
            where: { id: conversation.botId, tenantId: conversation.tenantId },
            select: { name: true },
          })
        : null,
      this.prisma.whatsAppPhoneNumber.findFirst({
        where: {
          tenantId: conversation.tenantId,
          OR: [
            { id: conversation.whatsappPhoneNumberId },
            { phoneNumberId: conversation.whatsappPhoneNumberId },
          ],
        },
        select: { displayPhoneNumber: true },
      }),
      conversation.contactId
        ? this.prisma.contact.findFirst({
            where: { id: conversation.contactId, tenantId: conversation.tenantId },
            select: { displayName: true, profileName: true },
          })
        : null,
    ]);

    return {
      ...mapConversationRow(conversation),
      botName: bot?.name ?? null,
      displayPhoneNumber: phone?.displayPhoneNumber ?? null,
      contactName: contact?.displayName || contact?.profileName || null,
    };
  }
}
