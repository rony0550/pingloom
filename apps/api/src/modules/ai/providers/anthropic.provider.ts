import {
  AIProviderError,
  sanitizeProviderErrorMessage,
  type AIGenerateParams,
  type AIGenerateResult,
  type AIProviderAdapter,
  type AIStreamChunk,
} from './ai-provider.interface.ts';

export class AnthropicProviderAdapter implements AIProviderAdapter {
  public readonly providerId = 'anthropic' as const;

  async generateResponse(params: AIGenerateParams): Promise<AIGenerateResult> {
    const startedAt = Date.now();
    const baseUrl = (params.baseUrl || 'https://api.anthropic.com/v1').replace(/\/+$/, '');
    const messages = [
      ...params.messages.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: params.userMessage },
    ];

    try {
      const response = await fetch(`${baseUrl}/messages`, {
        method: 'POST',
        headers: {
          'x-api-key': params.apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: params.modelId,
          system: params.systemPrompt,
          messages,
          temperature: Math.min(1, Math.max(0, params.temperature ?? 0.4)),
          max_tokens: params.maxOutputTokens ?? 1024,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        content?: Array<{ type?: string; text?: string }>;
        stop_reason?: string;
        usage?: { input_tokens?: number; output_tokens?: number };
        error?: { message?: string };
      };

      if (!response.ok) {
        const msg = sanitizeProviderErrorMessage(
          payload.error?.message || `Anthropic API returned HTTP ${response.status}`,
        );
        throw new AIProviderError('anthropic', `Anthropic provider error: ${msg}`, {
          code: response.status === 429 ? 'AI_RATE_LIMITED' : 'AI_PROVIDER_ERROR',
          statusCode: response.status >= 400 ? response.status : 502,
          retryable: response.status === 429 || response.status >= 500,
        });
      }

      const text = (payload.content ?? [])
        .filter((block) => block.type === 'text' && typeof block.text === 'string')
        .map((block) => block.text as string)
        .join('\n')
        .trim();

      if (!text) {
        throw new AIProviderError('anthropic', 'Anthropic returned an empty completion.', {
          code: 'AI_EMPTY_RESPONSE',
          statusCode: 502,
          retryable: true,
        });
      }

      return {
        text,
        provider: 'anthropic',
        modelId: params.modelId,
        inputTokens: payload.usage?.input_tokens ?? 0,
        outputTokens: payload.usage?.output_tokens ?? 0,
        latencyMs: Date.now() - startedAt,
        finishReason: payload.stop_reason ?? 'end_turn',
      };
    } catch (error) {
      if (error instanceof AIProviderError) throw error;
      const msg = sanitizeProviderErrorMessage(
        error instanceof Error ? error.message : 'Anthropic request failed',
      );
      throw new AIProviderError('anthropic', `Anthropic provider error: ${msg}`, {
        code: 'AI_PROVIDER_ERROR',
        statusCode: 502,
        retryable: true,
      });
    }
  }

  async streamResponse(
    params: AIGenerateParams,
    onChunk: (chunk: AIStreamChunk) => void,
  ): Promise<AIGenerateResult> {
    const result = await this.generateResponse(params);
    onChunk({ delta: result.text, done: false });
    onChunk({ delta: '', done: true });
    return result;
  }
}
