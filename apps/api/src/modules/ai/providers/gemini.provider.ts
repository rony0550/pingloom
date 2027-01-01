import { GoogleGenAI } from '@google/genai';
import {
  AIProviderError,
  sanitizeProviderErrorMessage,
  type AIGenerateParams,
  type AIGenerateResult,
  type AIProviderAdapter,
  type AIStreamChunk,
} from './ai-provider.interface.ts';

type GeminiStep = {
  type: 'user_input' | 'model_output';
  content: Array<{ type: 'text'; text: string }>;
};

function buildInteractionInput(params: AIGenerateParams): string | GeminiStep[] {
  const cleanUserMessage = params.userMessage.trim();
  const validHistory = params.messages.filter((m) => m.content && m.content.trim().length > 0);
  if (validHistory.length === 0) {
    return cleanUserMessage;
  }

  const steps: GeminiStep[] = validHistory.map((m) => ({
    type: m.role === 'assistant' ? 'model_output' : 'user_input',
    content: [{ type: 'text', text: m.content.trim() }],
  }));
  steps.push({
    type: 'user_input',
    content: [{ type: 'text', text: cleanUserMessage }],
  });
  return steps;
}

function extractGeminiUsage(interaction: unknown): { inputTokens: number; outputTokens: number } {
  const record = (interaction ?? {}) as {
    usage?: {
      total_input_tokens?: number;
      total_output_tokens?: number;
      input_tokens?: number;
      output_tokens?: number;
    };
  };
  const inputTokens =
    Number(record.usage?.total_input_tokens ?? record.usage?.input_tokens ?? 0) || 0;
  const outputTokens =
    Number(record.usage?.total_output_tokens ?? record.usage?.output_tokens ?? 0) || 0;
  return { inputTokens, outputTokens };
}

function extractGeminiOutputText(interaction: unknown): string {
  const record = (interaction ?? {}) as {
    output_text?: string;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
    }>;
    outputs?: Array<{ type?: string; text?: string }>;
  };

  if (typeof record.output_text === 'string' && record.output_text.trim()) {
    return record.output_text.trim();
  }

  if (Array.isArray(record.steps)) {
    const stepTexts: string[] = [];
    for (const step of record.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block?.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
            stepTexts.push(block.text.trim());
          }
        }
      }
    }
    if (stepTexts.length > 0) {
      return stepTexts.join('\n').trim();
    }
  }

  if (Array.isArray(record.outputs)) {
    const textParts = record.outputs
      .filter((part) => typeof part?.text === 'string' && part.text.trim())
      .map((part) => (part.text as string).trim());
    if (textParts.length > 0) {
      return textParts.join('\n').trim();
    }
  }

  return '';
}

function isThinkingModel(modelId: string): boolean {
  return (
    modelId === 'gemini-helium' ||
    modelId.startsWith('gemini-4') ||
    modelId.startsWith('gemini-3')
  );
}

function omitsSamplingParams(modelId: string): boolean {
  return modelId === 'gemini-helium' || modelId.startsWith('gemini-4');
}

function mapGeminiError(error: unknown): AIProviderError {
  if (error instanceof AIProviderError) {
    return error;
  }

  const rawStatus =
    typeof (error as { status?: unknown })?.status === 'number'
      ? (error as { status: number }).status
      : undefined;
  const rawMessage = error instanceof Error ? error.message : String(error || 'Gemini request failed');
  const message = sanitizeProviderErrorMessage(rawMessage);
  const lower = message.toLowerCase();

  const statusCode =
    rawStatus ??
    (lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted')
      ? 429
      : lower.includes('api key') || lower.includes('api_key_invalid') || lower.includes('401')
        ? 401
        : lower.includes('permission_denied') || lower.includes('403')
          ? 403
          : lower.includes('404') || lower.includes('not_found')
            ? 404
            : lower.includes('503') || lower.includes('high demand') || lower.includes('unavailable')
              ? 503
              : lower.includes('400') || lower.includes('invalid_argument')
                ? 400
                : 502);

  const code =
    statusCode === 429
      ? 'AI_RATE_LIMITED'
      : statusCode === 401 || statusCode === 403
        ? 'AI_AUTH_ERROR'
        : statusCode === 404
          ? 'AI_MODEL_NOT_FOUND'
          : statusCode === 503
            ? 'AI_PROVIDER_UNAVAILABLE'
            : 'AI_PROVIDER_ERROR';

  return new AIProviderError('gemini', `Gemini provider error: ${message}`, {
    code,
    statusCode,
    retryable: statusCode === 429 || statusCode === 503 || statusCode === 502 || statusCode === 500,
  });
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export class GeminiProviderAdapter implements AIProviderAdapter {
  public readonly providerId = 'gemini' as const;

  private createClient(apiKey: string, baseUrl?: string): GoogleGenAI {
    const httpOptions: { headers: Record<string, string>; baseUrl?: string } = {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    };
    if (baseUrl && baseUrl.trim()) {
      httpOptions.baseUrl = baseUrl.trim();
    }
    return new GoogleGenAI({
      apiKey,
      httpOptions,
    });
  }

  private buildGenerationConfig(params: AIGenerateParams): Record<string, unknown> {
    const config: Record<string, unknown> = {};
    const thinking = isThinkingModel(params.modelId);

    if (params.maxOutputTokens) {
      // max_output_tokens includes thinking tokens; ensure thinking models have enough budget to emit text.
      config.max_output_tokens = thinking
        ? Math.max(512, params.maxOutputTokens)
        : params.maxOutputTokens;
    }

    if (params.modelId === 'gemini-helium') {
      config.thinking_level = params.maxOutputTokens && params.maxOutputTokens <= 512 ? 'minimal' : 'low';
    } else if (params.modelId.startsWith('gemini-4')) {
      config.thinking_level = 'low';
    } else if (params.modelId === 'gemini-3.5-flash-lite') {
      config.thinking_level = 'minimal';
    }

    // Gemini Helium and Gemini 4 models omit deprecated temperature/top_p overrides
    if (!omitsSamplingParams(params.modelId) && typeof params.temperature === 'number') {
      config.temperature = Math.min(2, Math.max(0, params.temperature));
    }

    return config;
  }

  async generateResponse(params: AIGenerateParams): Promise<AIGenerateResult> {
    const startedAt = Date.now();
    const maxAttempts = 3;
    let lastError: AIProviderError | null = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const ai = this.createClient(params.apiKey, params.baseUrl);
        const payload: Record<string, unknown> = {
          model: params.modelId,
          input: buildInteractionInput(params),
          generation_config: this.buildGenerationConfig(params),
          store: false,
        };
        if (params.systemPrompt && params.systemPrompt.trim().length > 0) {
          payload.system_instruction = params.systemPrompt.trim();
        }

        const interaction = await (ai.interactions as unknown as {
          create: (req: Record<string, unknown>) => Promise<unknown>;
        }).create(payload);

        const text = extractGeminiOutputText(interaction);
        if (!text) {
          throw new AIProviderError('gemini', 'Gemini returned an empty response.', {
            code: 'AI_EMPTY_RESPONSE',
            statusCode: 502,
            retryable: true,
          });
        }

        const usage = extractGeminiUsage(interaction);
        return {
          text,
          provider: 'gemini',
          modelId: params.modelId,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          latencyMs: Date.now() - startedAt,
          finishReason: 'stop',
        };
      } catch (error) {
        const mapped = mapGeminiError(error);
        lastError = mapped;
        if (!mapped.retryable || attempt === maxAttempts) {
          throw mapped;
        }
        await sleep(350 * attempt);
      }
    }

    throw (
      lastError ??
      new AIProviderError('gemini', 'Gemini request failed', {
        code: 'AI_PROVIDER_ERROR',
        statusCode: 502,
        retryable: true,
      })
    );
  }

  async streamResponse(
    params: AIGenerateParams,
    onChunk: (chunk: AIStreamChunk) => void,
  ): Promise<AIGenerateResult> {
    const startedAt = Date.now();
    try {
      const ai = this.createClient(params.apiKey, params.baseUrl);
      const payload: Record<string, unknown> = {
        model: params.modelId,
        input: buildInteractionInput(params),
        generation_config: this.buildGenerationConfig(params),
        store: false,
        stream: true,
      };
      if (params.systemPrompt && params.systemPrompt.trim().length > 0) {
        payload.system_instruction = params.systemPrompt.trim();
      }

      const stream = await (ai.interactions as unknown as {
        create: (req: Record<string, unknown>) => Promise<AsyncIterable<Record<string, unknown>>>;
      }).create(payload);

      let fullText = '';
      let inputTokens = 0;
      let outputTokens = 0;

      for await (const event of stream) {
        const deltaObj = event?.delta as { type?: string; text?: string } | undefined;
        if (
          (event?.event_type === 'step.delta' || !event?.event_type) &&
          deltaObj?.type === 'text' &&
          typeof deltaObj.text === 'string' &&
          deltaObj.text.length > 0
        ) {
          fullText += deltaObj.text;
          onChunk({ delta: deltaObj.text, done: false });
        }
        const eventInteraction = event?.interaction;
        if (eventInteraction) {
          const usage = extractGeminiUsage(eventInteraction);
          if (usage.inputTokens > 0) inputTokens = usage.inputTokens;
          if (usage.outputTokens > 0) outputTokens = usage.outputTokens;
          if (!fullText.trim()) {
            const fallbackText = extractGeminiOutputText(eventInteraction);
            if (fallbackText) {
              fullText = fallbackText;
              onChunk({ delta: fallbackText, done: false });
            }
          }
        }
      }

      onChunk({ delta: '', done: true });

      const cleanText = fullText.trim();
      if (!cleanText) {
        throw new AIProviderError('gemini', 'Gemini stream returned an empty response.', {
          code: 'AI_EMPTY_RESPONSE',
          statusCode: 502,
          retryable: true,
        });
      }

      return {
        text: cleanText,
        provider: 'gemini',
        modelId: params.modelId,
        inputTokens,
        outputTokens,
        latencyMs: Date.now() - startedAt,
        finishReason: 'stop',
      };
    } catch (error) {
      throw mapGeminiError(error);
    }
  }
}
