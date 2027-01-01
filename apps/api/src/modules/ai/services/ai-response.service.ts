import type {
  AIBotSettingsRecord,
  AIBotSummary,
  PlaygroundTestResult,
} from '../../../../../../packages/shared/src/index.ts';
import type { AppEnv } from '../../../config/env.ts';
import type { DataStore } from '../../../services/datastore.interface.ts';
import { AppError, ConflictError, NotFoundError } from '../../../utils/errors.ts';
import { AIProviderError, type AIMessageTurn } from '../providers/ai-provider.interface.ts';
import type { AIProviderService } from './ai-provider.service.ts';
import { ConversationContextService } from './conversation-context.service.ts';
import type { ModelRegistryService } from './model-registry.service.ts';

/**
 * Reserved Phase 5 interface for sending verified bot replies over WhatsApp Cloud API.
 * In Phase 4, outbound WhatsApp sending is intentionally disabled (`sentToWhatsApp: false`).
 */
export interface OutboundWhatsAppAdapter {
  sendTextMessage(params: {
    tenantId: string;
    whatsappAccountId: string;
    phoneNumberId: string;
    recipientPhoneNumber: string;
    text: string;
  }): Promise<{ messageId: string }>;
}

/**
 * Phase 6+ Extensibility Hook: Knowledge Base / RAG providers can inject verified snippets
 * into WhatsApp reply prompts without modifying the core messaging engine.
 */
export interface KnowledgeBaseContextProvider {
  getRelevantContext(params: {
    tenantId: string;
    botId: string;
    query: string;
  }): Promise<string[]>;
}

export class AIResponseService {
  private readonly store: DataStore;
  private readonly providerService: AIProviderService;
  private readonly modelRegistry: ModelRegistryService;
  private readonly conversationContext: ConversationContextService;
  private readonly envConfig: AppEnv;

  constructor(
    store: DataStore,
    providerService: AIProviderService,
    modelRegistry: ModelRegistryService,
    envConfig: AppEnv,
  ) {
    this.store = store;
    this.providerService = providerService;
    this.modelRegistry = modelRegistry;
    this.conversationContext = new ConversationContextService(store);
    this.envConfig = envConfig;
  }

  buildPromptContext(
    bot: AIBotSummary,
    settings: AIBotSettingsRecord,
    workspaceName?: string,
    knowledgeSnippets: string[] = [],
  ): string {
    const languageDirective = settings.detectUserLanguage
      ? `Detect the customer's language automatically when clear; otherwise reply in ${settings.responseLanguage || bot.language}.`
      : `Always reply in ${settings.responseLanguage || bot.language}.`;

    const sections = [
      bot.systemPrompt.trim(),
      '',
      '--- Operational Directives ---',
      workspaceName ? `Business Workspace: ${workspaceName}` : null,
      `Bot Role: ${bot.botType.replace(/_/g, ' ')}`,
      `Communication Tone: ${bot.personality}`,
      `Language Rule: ${languageDirective}`,
      `Response Length Limit: Keep replies concise, helpful, and under ${settings.maximumResponseLength} characters for WhatsApp readability.`,
      settings.fallbackEnabled && bot.fallbackMessage
        ? `Fallback Guidance: When you do not know an answer from verified instructions, never fabricate facts; politely respond using or adapting: "${bot.fallbackMessage}"`
        : 'Uncertainty Guidance: When you do not know an answer, clearly state that you do not have that information and never invent facts.',
      knowledgeSnippets.length > 0
        ? `\n--- Verified Business Knowledge ---\n${knowledgeSnippets.join('\n\n')}`
        : null,
    ].filter(Boolean);

    return sections.join('\n');
  }

  private async enforceDailyTokenQuota(tenantId: string, token?: string): Promise<void> {
    const usage = await this.store.listAIBotUsage(tenantId, undefined, 500, token);
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const todayTokens = usage
      .filter((u) => u.createdAt.startsWith(todayPrefix))
      .reduce((acc, u) => acc + u.inputTokens + u.outputTokens, 0);

    if (todayTokens >= this.envConfig.AI_DAILY_TOKEN_LIMIT_PER_TENANT) {
      throw new AppError(
        429,
        'AI_DAILY_QUOTA_EXCEEDED',
        'Daily tenant AI token quota exceeded. Please try again tomorrow or increase AI_DAILY_TOKEN_LIMIT_PER_TENANT.',
      );
    }
  }

  private truncateForWhatsApp(text: string, maxChars: number): string {
    const clean = text.trim();
    if (clean.length <= maxChars) return clean;
    return `${clean.slice(0, Math.max(20, maxChars - 3)).trimEnd()}...`;
  }

  async runPlaygroundTest(params: {
    tenantId: string;
    workspaceName?: string;
    botId: string;
    message: string;
    history: AIMessageTurn[];
    token: string;
  }): Promise<PlaygroundTestResult> {
    const bot = await this.store.getAIBotById(params.tenantId, params.botId, params.token);
    if (!bot) {
      throw new NotFoundError('AI bot not found');
    }
    if (bot.status === 'archived') {
      throw new ConflictError('Archived bots cannot be tested.');
    }

    const modelDescriptor = this.modelRegistry.getModelById(bot.modelId, bot.provider);
    if (!modelDescriptor || modelDescriptor.status !== 'available') {
      throw new AppError(
        503,
        'AI_MODEL_UNAVAILABLE',
        `Configured model "${bot.modelId}" on provider "${bot.provider}" is currently unavailable or not configured.`,
      );
    }

    const credentials = this.providerService.resolveCredentials(bot.provider);
    const adapter = this.providerService.getAdapter(bot.provider);
    const settings = await this.store.getAIBotSettings(params.tenantId, bot.id, params.token);

    await this.enforceDailyTokenQuota(params.tenantId, params.token);

    const historyLimit = settings.useConversationHistory ? settings.conversationHistoryLimit : 0;
    const boundedHistory =
      historyLimit > 0 ? params.history.slice(-historyLimit) : [];
    const compiledSystemPrompt = this.buildPromptContext(bot, settings, params.workspaceName);

    try {
      const result = await adapter.generateResponse({
        apiKey: credentials.apiKey,
        baseUrl: credentials.baseUrl,
        modelId: bot.modelId,
        systemPrompt: compiledSystemPrompt,
        messages: boundedHistory,
        userMessage: params.message.trim(),
        temperature: modelDescriptor.supportsTemperature ? bot.temperature : undefined,
        maxOutputTokens: Math.min(bot.maxOutputTokens, modelDescriptor.maxOutputTokens ?? bot.maxOutputTokens),
      });

      const finalReply = this.truncateForWhatsApp(result.text, settings.maximumResponseLength);
      const estimatedCost = this.providerService.estimateCostUsd(
        bot.provider,
        bot.modelId,
        result.inputTokens,
        result.outputTokens,
      );

      await this.store.recordAIBotUsage(
        {
          tenantId: params.tenantId,
          botId: bot.id,
          provider: bot.provider,
          modelId: bot.modelId,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          estimatedCost,
          status: 'success',
        },
        params.token,
      );

      return {
        botId: bot.id,
        reply: finalReply,
        provider: bot.provider,
        modelId: bot.modelId,
        latencyMs: result.latencyMs,
        usage: {
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          totalTokens: result.inputTokens + result.outputTokens,
          estimatedCost,
        },
        testMode: true,
        sentToWhatsApp: false,
      };
    } catch (error) {
      await this.store
        .recordAIBotUsage(
          {
            tenantId: params.tenantId,
            botId: bot.id,
            provider: bot.provider,
            modelId: bot.modelId,
            inputTokens: 0,
            outputTokens: 0,
            estimatedCost: 0,
            status: 'error',
          },
          params.token,
        )
        .catch(() => {
          // Never mask the original AI provider failure if usage recording fails
        });
      throw error;
    }
  }

  /**
   * Phase 4 Foundation Pipeline:
   * Resolves active primary bot for a connected tenant WhatsApp phone number, loads tenant
   * conversation context, executes configured AI provider, persists usage & conversation turns,
   * and returns the prepared reply without auto-sending via WhatsApp Cloud API (Phase 5).
   */
  async prepareInboundWhatsAppResponse(params: {
    tenantId: string;
    whatsappPhoneNumberId: string;
    contactPhoneNumber: string;
    inboundMessage: string;
    token: string;
  }): Promise<{
    handled: boolean;
    reason?: string;
    botId?: string;
    conversationId?: string;
    reply?: string;
    sentToWhatsApp: false;
  }> {
    const bot = await this.store.resolveActiveBotForPhoneNumber(
      params.tenantId,
      params.whatsappPhoneNumberId,
      params.token,
    );

    if (!bot) {
      return {
        handled: false,
        reason: 'NO_ACTIVE_BOT_FOR_PHONE',
        sentToWhatsApp: false,
      };
    }

    if (!bot.responseEnabled || bot.status !== 'active') {
      return {
        handled: false,
        reason: 'BOT_PAUSED_OR_RESPONSES_DISABLED',
        botId: bot.id,
        sentToWhatsApp: false,
      };
    }

    const settings = await this.store.getAIBotSettings(params.tenantId, bot.id, params.token);
    const conversation = await this.conversationContext.getOrCreateConversation(
      {
        tenantId: params.tenantId,
        botId: bot.id,
        whatsappPhoneNumberId: params.whatsappPhoneNumberId,
        contactPhoneNumber: params.contactPhoneNumber,
      },
      params.token,
    );

    const priorTurns = settings.useConversationHistory
      ? await this.conversationContext.getHistoryTurns(
          params.tenantId,
          conversation.id,
          settings.conversationHistoryLimit,
          params.token,
        )
      : [];

    await this.conversationContext.appendTurn(
      {
        tenantId: params.tenantId,
        conversationId: conversation.id,
        direction: 'inbound',
        content: params.inboundMessage,
      },
      params.token,
    );

    const result = await this.runPlaygroundTest({
      tenantId: params.tenantId,
      botId: bot.id,
      message: params.inboundMessage,
      history: priorTurns,
      token: params.token,
    });

    await this.conversationContext.appendTurn(
      {
        tenantId: params.tenantId,
        conversationId: conversation.id,
        direction: 'outbound',
        content: result.reply,
        provider: result.provider,
        modelId: result.modelId,
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
      },
      params.token,
    );

    return {
      handled: true,
      botId: bot.id,
      conversationId: conversation.id,
      reply: result.reply,
      sentToWhatsApp: false,
    };
  }

  /**
   * Phase 5 Live WhatsApp Auto-Reply Generator:
   * - Respects AI_GENERATION_TIMEOUT_MS
   * - Loads prior conversation turns excluding the already-persisted current inbound message
   * - Invokes optional KnowledgeBaseContextProvider hook for Phase 6+ readiness
   * - Records AI usage under the resolved tenant & bot
   */
  async generateWhatsAppReply(params: {
    tenantId: string;
    workspaceName?: string;
    bot: AIBotSummary;
    settings: AIBotSettingsRecord;
    conversationId: string;
    inboundMessage: string;
    excludeMessageId?: string;
    knowledgeContextProvider?: KnowledgeBaseContextProvider;
    token?: string;
  }): Promise<{
    reply: string;
    provider: AIBotSummary['provider'];
    modelId: string;
    inputTokens: number;
    outputTokens: number;
    latencyMs: number;
  }> {
    const modelDescriptor = this.modelRegistry.getModelById(params.bot.modelId, params.bot.provider);
    if (!modelDescriptor || modelDescriptor.status !== 'available') {
      throw new AppError(
        503,
        'AI_MODEL_UNAVAILABLE',
        `Configured model "${params.bot.modelId}" on provider "${params.bot.provider}" is currently unavailable or not configured.`,
      );
    }

    const credentials = this.providerService.resolveCredentials(params.bot.provider);
    const adapter = this.providerService.getAdapter(params.bot.provider);
    await this.enforceDailyTokenQuota(params.tenantId, params.token);

    let priorTurns: AIMessageTurn[] = [];
    if (params.settings.useConversationHistory && params.settings.conversationHistoryLimit > 0) {
      const records = await this.store.listConversationMessages(
        params.tenantId,
        params.conversationId,
        params.settings.conversationHistoryLimit + 2,
        params.token,
      );
      priorTurns = records
        .filter(
          (m) =>
            m.id !== params.excludeMessageId &&
            (m.direction === 'inbound' || m.direction === 'outbound') &&
            m.messageType !== 'system_notice',
        )
        .slice(-params.settings.conversationHistoryLimit)
        .map((m) => ({
          role: m.direction === 'outbound' ? 'assistant' : 'user',
          content: m.content,
        }));
    }

    const knowledgeSnippets = params.knowledgeContextProvider
      ? await params.knowledgeContextProvider
          .getRelevantContext({
            tenantId: params.tenantId,
            botId: params.bot.id,
            query: params.inboundMessage,
          })
          .catch(() => [])
      : [];

    const compiledSystemPrompt = this.buildPromptContext(
      params.bot,
      params.settings,
      params.workspaceName,
      knowledgeSnippets,
    );

    const timeoutMs = this.envConfig.AI_GENERATION_TIMEOUT_MS || 25000;
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

    try {
      const generatePromise = adapter.generateResponse({
        apiKey: credentials.apiKey,
        baseUrl: credentials.baseUrl,
        modelId: params.bot.modelId,
        systemPrompt: compiledSystemPrompt,
        messages: priorTurns,
        userMessage: params.inboundMessage.trim(),
        temperature: modelDescriptor.supportsTemperature ? params.bot.temperature : undefined,
        maxOutputTokens: Math.min(
          params.bot.maxOutputTokens,
          modelDescriptor.maxOutputTokens ?? params.bot.maxOutputTokens,
        ),
      });

      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timeoutHandle = setTimeout(() => {
          reject(
            new AIProviderError(
              params.bot.provider,
              `AI generation timed out after ${timeoutMs}ms`,
              { code: 'AI_TIMEOUT', statusCode: 504, retryable: true },
            ),
          );
        }, timeoutMs);
      });

      const result = await Promise.race([generatePromise, timeoutPromise]);
      const finalReply = this.truncateForWhatsApp(
        result.text,
        params.settings.maximumResponseLength,
      );
      const estimatedCost = this.providerService.estimateCostUsd(
        params.bot.provider,
        params.bot.modelId,
        result.inputTokens,
        result.outputTokens,
      );

      await this.store.recordAIBotUsage(
        {
          tenantId: params.tenantId,
          botId: params.bot.id,
          provider: params.bot.provider,
          modelId: params.bot.modelId,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          estimatedCost,
          status: 'success',
        },
        params.token,
      );

      return {
        reply: finalReply,
        provider: params.bot.provider,
        modelId: params.bot.modelId,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        latencyMs: result.latencyMs,
      };
    } catch (error) {
      await this.store
        .recordAIBotUsage(
          {
            tenantId: params.tenantId,
            botId: params.bot.id,
            provider: params.bot.provider,
            modelId: params.bot.modelId,
            inputTokens: 0,
            outputTokens: 0,
            estimatedCost: 0,
            status: 'error',
          },
          params.token,
        )
        .catch(() => {});
      throw error;
    } finally {
      if (timeoutHandle !== undefined) {
        clearTimeout(timeoutHandle);
      }
    }
  }
}
