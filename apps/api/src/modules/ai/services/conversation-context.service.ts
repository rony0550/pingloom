import type {
  AIProviderId,
  ConversationMessageRecord,
  ConversationRecord,
} from '../../../../../../packages/shared/src/index.ts';
import type { DataStore } from '../../../services/datastore.interface.ts';
import type { AIMessageTurn } from '../providers/ai-provider.interface.ts';

export class ConversationContextService {
  private readonly store: DataStore;

  constructor(store: DataStore) {
    this.store = store;
  }

  async getOrCreateConversation(
    params: {
      tenantId: string;
      botId: string;
      whatsappPhoneNumberId: string;
      contactPhoneNumber: string;
    },
    token: string,
  ): Promise<ConversationRecord> {
    return this.store.getOrCreateConversation(params, token);
  }

  async appendTurn(
    params: {
      tenantId: string;
      conversationId: string;
      direction: 'inbound' | 'outbound' | 'system';
      content: string;
      provider?: AIProviderId | null;
      modelId?: string | null;
      inputTokens?: number | null;
      outputTokens?: number | null;
    },
    token: string,
  ): Promise<ConversationMessageRecord> {
    return this.store.appendConversationMessage(
      {
        tenantId: params.tenantId,
        conversationId: params.conversationId,
        direction: params.direction,
        messageType: params.direction === 'system' ? 'system_notice' : 'text',
        content: params.content,
        provider: params.provider ?? null,
        modelId: params.modelId ?? null,
        inputTokens: params.inputTokens ?? null,
        outputTokens: params.outputTokens ?? null,
      },
      token,
    );
  }

  async getHistoryTurns(
    tenantId: string,
    conversationId: string,
    limit: number,
    token: string,
  ): Promise<AIMessageTurn[]> {
    const records = await this.store.listConversationMessages(tenantId, conversationId, limit, token);
    return records
      .filter((m) => m.direction === 'inbound' || m.direction === 'outbound')
      .map((m) => ({
        role: m.direction === 'outbound' ? 'assistant' : 'user',
        content: m.content,
      }));
  }
}
