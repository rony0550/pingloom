import {
  AIProviderError,
  sanitizeProviderErrorMessage,
  type AIGenerateParams,
  type AIGenerateResult,
  type AIProviderAdapter,
  type AIStreamChunk,
} from './ai-provider.interface.ts';

export class OpenAIProviderAdapter implements AIProviderAdapter {
  public readonly providerId = 'openai' as const;

  async generateResponse(params: AIGenerateParams): Promise<AIGenerateResult> {
    const startedAt = Date.now();
    const baseUrl = (params.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const messages = [
      { role: 'system', content: params.systemPrompt },
      ...params.messages.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: params.userMessage },
    ];

    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: params.modelId,
          messages,
          temperature: params.temperature ?? 0.4,
          max_tokens: params.maxOutputTokens ?? 1024,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
        error?: { message?: string };
      };

      if (!response.ok) {
        const msg = sanitizeProviderErrorMessage(
          payload.error?.message || `OpenAI API returned HTTP ${response.status}`,
        );
        throw new AIProviderError('openai', `OpenAI provider error: ${msg}`, {
          code: response.status === 429 ? 'AI_RATE_LIMITED' : 'AI_PROVIDER_ERROR',
          statusCode: response.status >= 400 ? response.status : 502,
          retryable: response.status === 429 || response.status >= 500,
        });
      }

      const text = payload.choices?.[0]?.message?.content?.trim() || '';
      if (!text) {
        throw new AIProviderError('openai', 'OpenAI returned an empty completion.', {
          code: 'AI_EMPTY_RESPONSE',
          statusCode: 502,
          retryable: true,
        });
      }

      return {
        text,
        provider: 'openai',
        modelId: params.modelId,
        inputTokens: payload.usage?.prompt_tokens ?? 0,
        outputTokens: payload.usage?.completion_tokens ?? 0,
        latencyMs: Date.now() - startedAt,
        finishReason: payload.choices?.[0]?.finish_reason ?? 'stop',
      };
    } catch (error) {
      if (error instanceof AIProviderError) throw error;
      const msg = sanitizeProviderErrorMessage(
        error instanceof Error ? error.message : 'OpenAI request failed',
      );
      throw new AIProviderError('openai', `OpenAI provider error: ${msg}`, {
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
