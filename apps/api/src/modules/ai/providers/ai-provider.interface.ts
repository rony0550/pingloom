import type { AIProviderId } from '../../../../../../packages/shared/src/index.ts';

export interface AIMessageTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AIGenerateParams {
  apiKey: string;
  baseUrl?: string;
  modelId: string;
  systemPrompt: string;
  messages: AIMessageTurn[];
  userMessage: string;
  temperature?: number;
  maxOutputTokens?: number;
}

export interface AIGenerateResult {
  text: string;
  provider: AIProviderId;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  finishReason: string | null;
}

export interface AIStreamChunk {
  delta: string;
  done: boolean;
}

export interface AIProviderAdapter {
  readonly providerId: AIProviderId;
  generateResponse(params: AIGenerateParams): Promise<AIGenerateResult>;
  streamResponse?(
    params: AIGenerateParams,
    onChunk: (chunk: AIStreamChunk) => void,
  ): Promise<AIGenerateResult>;
}

export class AIProviderError extends Error {
  public readonly provider: AIProviderId;
  public readonly code: string;
  public readonly statusCode: number;
  public readonly retryable: boolean;

  constructor(
    provider: AIProviderId,
    message: string,
    options: { code?: string; statusCode?: number; retryable?: boolean } = {},
  ) {
    super(message);
    this.name = 'AIProviderError';
    this.provider = provider;
    this.code = options.code || 'AI_PROVIDER_ERROR';
    this.statusCode = options.statusCode ?? 502;
    this.retryable = options.retryable ?? false;
  }
}

export function sanitizeProviderErrorMessage(raw: string): string {
  return raw
    .replace(/sk-[a-zA-Z0-9_\-]{10,}/g, '[REDACTED_KEY]')
    .replace(/AIza[0-9A-Za-z\-_]{10,}/g, '[REDACTED_KEY]')
    .slice(0, 300);
}
