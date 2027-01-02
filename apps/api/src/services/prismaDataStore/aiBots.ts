import crypto from 'node:crypto';
import type {
  AIBot,
  AIBotPhoneAssignment,
  AIBotSettings,
  AIBotUsage,
  Prisma,
  WhatsAppPhoneNumber,
} from '@prisma/client';
import type {
  AIBotPhoneAssignmentRecord,
  AIBotSettingsRecord,
  AIBotStatus,
  AIBotSummary,
  AIBotUsageRecord,
  AIBotUsageSummary,
  AISupportedLanguage,
} from '../../../../../packages/shared/src/index.ts';
import type {
  CreateAIBotInput,
  RecordAIBotUsageInput,
  UpdateAIBotInput,
  UpdateAIBotSettingsInput,
} from '../datastore.interface.ts';
import { AppError, ConflictError, NotFoundError } from '../../utils/errors.ts';
import { WhatsAppModule } from './whatsapp.ts';

export class AIBotsModule extends WhatsAppModule {
  async listAIBots(tenantId: string, token?: string): Promise<AIBotSummary[]> {
    void token;
    const [bots, assignments] = await Promise.all([
      this.prisma.aIBot.findMany({ where: { tenantId }, orderBy: { updatedAt: 'desc' } }),
      this.prisma.aIBotPhoneAssignment.findMany({
        where: { tenantId },
        include: { phoneNumber: true },
      }),
    ]);

    const activeAssignmentByBot = new Map<
      string,
      AIBotPhoneAssignment & { phoneNumber: WhatsAppPhoneNumber }
    >();
    for (const assignment of assignments) {
      if (assignment.status !== 'active') continue;
      const existing = activeAssignmentByBot.get(assignment.botId);
      if (!existing || assignment.isPrimary) {
        activeAssignmentByBot.set(assignment.botId, assignment);
      }
    }

    return bots.map((bot) => {
      const assignment = activeAssignmentByBot.get(bot.id) ?? null;
      const phone = assignment?.phoneNumber ?? null;
      return this.mapAIBot(bot, assignment, phone);
    });
  }

  async getAIBotById(
    tenantId: string,
    botId: string,
    token?: string,
  ): Promise<AIBotSummary | null> {
    void token;
    const bot = await this.prisma.aIBot.findFirst({ where: { id: botId, tenantId } });
    if (!bot) return null;

    const assignments = await this.prisma.aIBotPhoneAssignment.findMany({
      where: { tenantId, botId },
      include: { phoneNumber: true },
    });
    const activeAssignment =
      assignments.find((a) => a.status === 'active' && a.isPrimary) ??
      assignments.find((a) => a.status === 'active') ??
      null;
    const phone = activeAssignment?.phoneNumber ?? null;

    return this.mapAIBot(bot, activeAssignment, phone);
  }

  async createAIBot(input: CreateAIBotInput, token: string): Promise<AIBotSummary> {
    void token;
    const botId = `bot_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;

    let verifiedPhone: WhatsAppPhoneNumber | null = null;
    if (input.whatsappPhoneNumberId) {
      verifiedPhone = await this.assertEligibleTenantPhone(
        input.tenantId,
        input.whatsappPhoneNumberId,
      );
    }

    const operations: Prisma.PrismaPromise<unknown>[] = [
      this.prisma.aIBot.create({
        data: {
          id: botId,
          tenantId: input.tenantId,
          name: input.name.slice(0, 120),
          description: input.description.slice(0, 500),
          status: 'draft',
          botType: input.botType,
          systemPrompt: input.systemPrompt.slice(0, 12000),
          language: input.language,
          personality: input.personality,
          provider: input.provider,
          modelId: input.modelId.slice(0, 128),
          temperature: Number(input.temperature),
          maxOutputTokens: Math.trunc(input.maxOutputTokens),
          fallbackMessage: input.fallbackMessage.slice(0, 1000),
          welcomeMessage: input.welcomeMessage.slice(0, 1000),
          responseEnabled: input.responseEnabled,
        },
      }),
      this.prisma.aIBotSettings.create({
        data: {
          id: botId,
          botId,
          tenantId: input.tenantId,
          responseLanguage: input.language,
          detectUserLanguage: false,
          useConversationHistory: true,
          conversationHistoryLimit: 10,
          responseDelaySeconds: 0,
          typingIndicatorEnabled: true,
          welcomeMessageEnabled: Boolean(input.welcomeMessage.trim()),
          fallbackEnabled: true,
          maximumResponseLength: 1200,
        },
      }),
    ];

    if (verifiedPhone) {
      operations.push(
        this.prisma.aIBotPhoneAssignment.create({
          data: {
            id: this.deterministicId('asg', botId, verifiedPhone.id),
            tenantId: input.tenantId,
            botId,
            whatsappPhoneNumberId: verifiedPhone.id,
            isPrimary: true,
            status: 'active',
          },
        }),
      );
    }

    await this.prisma.$transaction(operations);

    const created = await this.getAIBotById(input.tenantId, botId);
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
    void token;
    const existing = await this.getAIBotById(tenantId, botId);
    if (!existing) throw new NotFoundError('AI bot not found');

    const data: Prisma.AIBotUpdateInput = {};
    if (input.name !== undefined) data.name = input.name.slice(0, 120);
    if (input.description !== undefined) data.description = input.description.slice(0, 500);
    if (input.botType !== undefined) data.botType = input.botType;
    if (input.provider !== undefined) data.provider = input.provider;
    if (input.modelId !== undefined) data.modelId = input.modelId.slice(0, 128);
    if (input.systemPrompt !== undefined) data.systemPrompt = input.systemPrompt.slice(0, 12000);
    if (input.language !== undefined) data.language = input.language;
    if (input.personality !== undefined) data.personality = input.personality;
    if (input.temperature !== undefined) data.temperature = Number(input.temperature);
    if (input.maxOutputTokens !== undefined)
      data.maxOutputTokens = Math.trunc(input.maxOutputTokens);
    if (input.welcomeMessage !== undefined)
      data.welcomeMessage = input.welcomeMessage.slice(0, 1000);
    if (input.fallbackMessage !== undefined)
      data.fallbackMessage = input.fallbackMessage.slice(0, 1000);
    if (input.responseEnabled !== undefined) data.responseEnabled = input.responseEnabled;

    if (Object.keys(data).length > 0) {
      await this.prisma.aIBot.update({ where: { id: botId }, data });
    }

    const updated = await this.getAIBotById(tenantId, botId);
    if (!updated) throw new NotFoundError('AI bot not found');
    return updated;
  }

  async updateAIBotStatus(
    tenantId: string,
    botId: string,
    status: AIBotStatus,
    token: string,
  ): Promise<AIBotSummary> {
    void token;
    const existing = await this.getAIBotById(tenantId, botId);
    if (!existing) throw new NotFoundError('AI bot not found');

    await this.prisma.aIBot.update({ where: { id: botId }, data: { status } });

    const updated = await this.getAIBotById(tenantId, botId);
    if (!updated) throw new NotFoundError('AI bot not found');
    return updated;
  }

  async archiveAIBot(tenantId: string, botId: string, token: string): Promise<AIBotSummary> {
    void token;
    const existing = await this.getAIBotById(tenantId, botId);
    if (!existing) throw new NotFoundError('AI bot not found');

    const assignments = await this.listAIBotPhoneAssignments(tenantId, botId);

    const operations: Prisma.PrismaPromise<unknown>[] = [
      this.prisma.aIBot.update({
        where: { id: botId },
        data: { status: 'archived', responseEnabled: false },
      }),
    ];

    for (const assignment of assignments) {
      if (assignment.status === 'active') {
        operations.push(
          this.prisma.aIBotPhoneAssignment.update({
            where: { id: assignment.id },
            data: { status: 'inactive' },
          }),
        );
      }
    }

    await this.prisma.$transaction(operations);

    const updated = await this.getAIBotById(tenantId, botId);
    if (!updated) throw new NotFoundError('AI bot not found');
    return updated;
  }

  async deleteAIBot(tenantId: string, botId: string, token: string): Promise<AIBotSummary> {
    void token;
    const existing = await this.getAIBotById(tenantId, botId);
    if (!existing) throw new NotFoundError('AI bot not found');

    // Permanent delete. Related settings, phone assignments, usage records, and knowledge-base
    // links cascade away; conversations are preserved with their bot reference cleared.
    await this.prisma.aIBot.delete({ where: { id: botId } });

    return existing;
  }

  async duplicateAIBot(tenantId: string, botId: string, token: string): Promise<AIBotSummary> {
    const source = await this.getAIBotById(tenantId, botId);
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
    void token;
    const bot = await this.prisma.aIBot.findFirst({ where: { id: botId, tenantId } });
    if (!bot) throw new NotFoundError('AI bot not found');

    const existing = await this.prisma.aIBotSettings.findUnique({ where: { botId } });
    if (existing) return this.mapAIBotSettings(existing);

    const created = await this.prisma.aIBotSettings.create({
      data: {
        id: botId,
        botId,
        tenantId,
        responseLanguage: bot.language,
        detectUserLanguage: false,
        useConversationHistory: true,
        conversationHistoryLimit: 10,
        responseDelaySeconds: 0,
        typingIndicatorEnabled: true,
        welcomeMessageEnabled: Boolean(bot.welcomeMessage.trim()),
        fallbackEnabled: true,
        maximumResponseLength: 1200,
      },
    });

    return this.mapAIBotSettings(created);
  }

  async updateAIBotSettings(
    tenantId: string,
    botId: string,
    input: UpdateAIBotSettingsInput,
    token: string,
  ): Promise<AIBotSettingsRecord> {
    await this.getAIBotSettings(tenantId, botId, token);

    const data: Prisma.AIBotSettingsUpdateInput = {};
    if (input.responseLanguage !== undefined) data.responseLanguage = input.responseLanguage;
    if (input.detectUserLanguage !== undefined) data.detectUserLanguage = input.detectUserLanguage;
    if (input.useConversationHistory !== undefined)
      data.useConversationHistory = input.useConversationHistory;
    if (input.conversationHistoryLimit !== undefined)
      data.conversationHistoryLimit = Math.trunc(input.conversationHistoryLimit);
    if (input.responseDelaySeconds !== undefined)
      data.responseDelaySeconds = Math.trunc(input.responseDelaySeconds);
    if (input.typingIndicatorEnabled !== undefined)
      data.typingIndicatorEnabled = input.typingIndicatorEnabled;
    if (input.welcomeMessageEnabled !== undefined)
      data.welcomeMessageEnabled = input.welcomeMessageEnabled;
    if (input.fallbackEnabled !== undefined) data.fallbackEnabled = input.fallbackEnabled;
    if (input.maximumResponseLength !== undefined)
      data.maximumResponseLength = Math.trunc(input.maximumResponseLength);

    if (Object.keys(data).length > 0) {
      await this.prisma.aIBotSettings.update({ where: { botId }, data });
    }

    const updated = await this.prisma.aIBotSettings.findUnique({ where: { botId } });
    if (!updated) throw new NotFoundError('AI bot settings not found');
    return this.mapAIBotSettings(updated);
  }

  async listAIBotPhoneAssignments(
    tenantId: string,
    botId: string,
    token?: string,
  ): Promise<AIBotPhoneAssignmentRecord[]> {
    void token;
    const assignments = await this.prisma.aIBotPhoneAssignment.findMany({
      where: { tenantId, botId },
      include: { phoneNumber: true },
      orderBy: { updatedAt: 'desc' },
    });

    return assignments.map((assignment) =>
      this.mapAIBotAssignment(assignment, assignment.phoneNumber),
    );
  }

  async assignBotPhoneNumber(
    tenantId: string,
    botId: string,
    whatsappPhoneNumberId: string,
    isPrimary: boolean,
    token: string,
  ): Promise<AIBotPhoneAssignmentRecord> {
    void token;
    const bot = await this.getAIBotById(tenantId, botId);
    if (!bot) throw new NotFoundError('AI bot not found');
    if (bot.status === 'archived') {
      throw new ConflictError('Cannot assign a WhatsApp phone number to an archived bot.');
    }

    const phone = await this.assertEligibleTenantPhone(tenantId, whatsappPhoneNumberId);

    if (bot.status === 'active' && isPrimary) {
      await this.assertNoActivePrimaryPhoneConflict(tenantId, botId, [phone.id]);
    }

    const saved = await this.prisma.aIBotPhoneAssignment.upsert({
      where: { botId_whatsappPhoneNumberId: { botId, whatsappPhoneNumberId: phone.id } },
      update: { isPrimary, status: 'active' },
      create: {
        id: this.deterministicId('asg', botId, phone.id),
        tenantId,
        botId,
        whatsappPhoneNumberId: phone.id,
        isPrimary,
        status: 'active',
      },
      include: { phoneNumber: true },
    });

    return this.mapAIBotAssignment(saved, saved.phoneNumber);
  }

  async unassignBotPhoneNumber(
    tenantId: string,
    botId: string,
    whatsappPhoneNumberId: string,
    token: string,
  ): Promise<void> {
    void token;
    const bot = await this.getAIBotById(tenantId, botId);
    if (!bot) throw new NotFoundError('AI bot not found');

    const assignments = await this.listAIBotPhoneAssignments(tenantId, botId);
    const phones = await this.prisma.whatsAppPhoneNumber.findMany({ where: { tenantId } });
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

    const operations: Prisma.PrismaPromise<unknown>[] = [
      this.prisma.aIBotPhoneAssignment.update({
        where: { id: target.id },
        data: { status: 'inactive' },
      }),
    ];

    if (bot.status === 'active' && remainingActive.length === 0) {
      operations.push(
        this.prisma.aIBot.update({ where: { id: botId }, data: { status: 'paused' } }),
      );
    }

    await this.prisma.$transaction(operations);
  }

  async activateAIBot(tenantId: string, botId: string, token: string): Promise<AIBotSummary> {
    void token;
    const bot = await this.getAIBotById(tenantId, botId);
    if (!bot) throw new NotFoundError('AI bot not found');
    if (bot.status === 'archived') {
      throw new ConflictError('Archived bots cannot be activated.');
    }
    if (bot.systemPrompt.trim().length < 10) {
      throw new ConflictError('Bot must have a valid system prompt before activation.');
    }

    const assignments = await this.listAIBotPhoneAssignments(tenantId, botId);
    const activeAssignments = assignments.filter((a) => a.status === 'active');
    if (activeAssignments.length === 0) {
      throw new ConflictError(
        'Assign at least one connected WhatsApp Business phone number before activating this bot.',
        'BOT_PHONE_REQUIRED',
      );
    }

    for (const assignment of activeAssignments) {
      await this.assertEligibleTenantPhone(tenantId, assignment.whatsappPhoneNumberId);
    }

    const primaryPhoneIds = activeAssignments
      .filter((a) => a.isPrimary)
      .map((a) => a.whatsappPhoneNumberId);
    await this.assertNoActivePrimaryPhoneConflict(tenantId, botId, primaryPhoneIds);

    await this.prisma.aIBot.update({
      where: { id: botId },
      data: { status: 'active', responseEnabled: true },
    });

    const updated = await this.getAIBotById(tenantId, botId);
    if (!updated) throw new NotFoundError('AI bot not found');
    return updated;
  }

  async resolveActiveBotForPhoneNumber(
    tenantId: string,
    whatsappPhoneNumberId: string,
    token?: string,
  ): Promise<AIBotSummary | null> {
    void token;
    const phones = await this.prisma.whatsAppPhoneNumber.findMany({ where: { tenantId } });
    const matchedPhone = phones.find(
      (p) => p.id === whatsappPhoneNumberId || p.phoneNumberId === whatsappPhoneNumberId,
    );
    const targetIds = Array.from(
      new Set(
        [whatsappPhoneNumberId, matchedPhone?.id, matchedPhone?.phoneNumberId].filter(
          Boolean,
        ) as string[],
      ),
    );

    const [assignments, bots] = await Promise.all([
      this.prisma.aIBotPhoneAssignment.findMany({
        where: {
          tenantId,
          status: 'active',
          isPrimary: true,
          whatsappPhoneNumberId: { in: targetIds },
        },
      }),
      this.listAIBots(tenantId),
    ]);

    const activeBotsById = new Map(
      bots.filter((b) => b.status === 'active').map((b) => [b.id, b]),
    );
    const matchingAssignment = assignments.find((a) => activeBotsById.has(a.botId));
    if (!matchingAssignment) return null;
    return activeBotsById.get(matchingAssignment.botId) ?? null;
  }

  async recordAIBotUsage(
    input: RecordAIBotUsageInput,
    token?: string,
  ): Promise<AIBotUsageRecord> {
    void token;
    const created = await this.prisma.aIBotUsage.create({
      data: {
        id: `usg_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`,
        tenantId: input.tenantId,
        botId: input.botId,
        provider: input.provider,
        modelId: input.modelId.slice(0, 128),
        inputTokens: Math.max(0, Math.trunc(input.inputTokens)),
        outputTokens: Math.max(0, Math.trunc(input.outputTokens)),
        estimatedCost: Math.max(0, Number(input.estimatedCost)),
        status: input.status,
      },
    });

    return this.mapAIBotUsage(created);
  }

  async listAIBotUsage(
    tenantId: string,
    botId: string | undefined,
    limit: number,
    token?: string,
  ): Promise<AIBotUsageRecord[]> {
    void token;
    const records = await this.prisma.aIBotUsage.findMany({
      where: { tenantId, ...(botId ? { botId } : {}) },
      orderBy: { createdAt: 'desc' },
      take: Math.max(1, Math.trunc(limit)),
    });

    return records.map((usage) => this.mapAIBotUsage(usage));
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

  private mapAIBot(
    bot: AIBot,
    assignment?: AIBotPhoneAssignment | null,
    phone?: WhatsAppPhoneNumber | null,
  ): AIBotSummary {
    return {
      id: bot.id,
      tenantId: bot.tenantId,
      name: bot.name,
      description: bot.description,
      status: bot.status,
      botType: bot.botType,
      systemPrompt: bot.systemPrompt,
      language: bot.language as AISupportedLanguage,
      personality: bot.personality,
      provider: bot.provider,
      modelId: bot.modelId,
      temperature: bot.temperature,
      maxOutputTokens: bot.maxOutputTokens,
      fallbackMessage: bot.fallbackMessage,
      welcomeMessage: bot.welcomeMessage,
      responseEnabled: bot.responseEnabled,
      assignedPhoneNumberId: assignment?.whatsappPhoneNumberId ?? null,
      assignedDisplayPhoneNumber: phone?.displayPhoneNumber ?? null,
      createdAt: this.toIsoString(bot.createdAt),
      updatedAt: this.toIsoString(bot.updatedAt),
    };
  }

  private mapAIBotSettings(settings: AIBotSettings): AIBotSettingsRecord {
    return {
      id: settings.id,
      botId: settings.botId,
      tenantId: settings.tenantId,
      responseLanguage: settings.responseLanguage as AISupportedLanguage,
      detectUserLanguage: settings.detectUserLanguage,
      useConversationHistory: settings.useConversationHistory,
      conversationHistoryLimit: settings.conversationHistoryLimit,
      responseDelaySeconds: settings.responseDelaySeconds,
      typingIndicatorEnabled: settings.typingIndicatorEnabled,
      welcomeMessageEnabled: settings.welcomeMessageEnabled,
      fallbackEnabled: settings.fallbackEnabled,
      maximumResponseLength: settings.maximumResponseLength,
      createdAt: this.toIsoString(settings.createdAt),
      updatedAt: this.toIsoString(settings.updatedAt),
    };
  }

  private mapAIBotAssignment(
    assignment: AIBotPhoneAssignment,
    phone?: WhatsAppPhoneNumber | null,
  ): AIBotPhoneAssignmentRecord {
    return {
      id: assignment.id,
      tenantId: assignment.tenantId,
      botId: assignment.botId,
      whatsappPhoneNumberId: assignment.whatsappPhoneNumberId,
      displayPhoneNumber: phone?.displayPhoneNumber ?? null,
      verifiedName: phone?.verifiedName ?? null,
      phoneNumberStatus: phone?.status ?? null,
      isPrimary: assignment.isPrimary,
      status: assignment.status,
      createdAt: this.toIsoString(assignment.createdAt),
      updatedAt: this.toIsoString(assignment.updatedAt),
    };
  }

  private mapAIBotUsage(usage: AIBotUsage): AIBotUsageRecord {
    return {
      id: usage.id,
      tenantId: usage.tenantId,
      botId: usage.botId,
      provider: usage.provider,
      modelId: usage.modelId,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      estimatedCost: usage.estimatedCost,
      status: usage.status,
      createdAt: this.toIsoString(usage.createdAt),
    };
  }

  private async assertEligibleTenantPhone(
    tenantId: string,
    phoneIdentifier: string,
  ): Promise<WhatsAppPhoneNumber> {
    const phone = await this.prisma.whatsAppPhoneNumber.findFirst({
      where: { tenantId, OR: [{ id: phoneIdentifier }, { phoneNumberId: phoneIdentifier }] },
    });
    if (!phone) {
      throw new NotFoundError(
        'WhatsApp phone number does not exist in this workspace.',
        'WHATSAPP_PHONE_NOT_FOUND',
      );
    }

    const parentAccount = await this.prisma.whatsAppAccount.findFirst({
      where: { id: phone.whatsappAccountId, tenantId },
    });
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
  ): Promise<void> {
    if (phoneIds.length === 0) return;

    const activeBots = await this.prisma.aIBot.findMany({
      where: { tenantId, status: 'active', id: { not: botId } },
      select: { id: true },
    });
    const activeBotIds = activeBots.map((b) => b.id);
    if (activeBotIds.length === 0) return;

    const conflict = await this.prisma.aIBotPhoneAssignment.findFirst({
      where: {
        tenantId,
        botId: { in: activeBotIds },
        status: 'active',
        isPrimary: true,
        whatsappPhoneNumberId: { in: phoneIds },
      },
    });

    if (conflict) {
      throw new ConflictError(
        'Another active primary AI bot is already assigned to this WhatsApp phone number. Pause or unassign it first.',
        'BOT_PHONE_CONFLICT',
      );
    }
  }
}
