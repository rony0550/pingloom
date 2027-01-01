import {
  AI_PROVIDER_IDS,
  type AIModelDescriptor,
  type AIProviderId,
  type AIProviderPublicSummary,
} from '../../../../../../packages/shared/src/index.ts';
import type { AIProviderService } from './ai-provider.service.ts';

const PROVIDER_DISPLAY_NAMES: Record<AIProviderId, string> = {
  gemini: 'Google Gemini',
  openai: 'OpenAI',
  anthropic: 'Anthropic Claude',
  openrouter: 'OpenRouter',
};

const MODEL_CATALOG: Array<Omit<AIModelDescriptor, 'status'>> = [
  {
    id: 'gemini-helium',
    provider: 'gemini',
    modelId: 'gemini-helium',
    displayName: 'Gemini Helium (Flash)',
    description: 'Fast, low-latency Gemini flagship model ideal for WhatsApp support, chat, and workflows.',
    capabilities: ['chat', 'reasoning', 'low-latency', 'multilingual', 'whatsapp'],
    contextWindow: 1000000,
    maxOutputTokens: 8192,
    supportsStreaming: true,
    supportsTools: true,
    supportsVision: true,
    supportsTemperature: false,
    minTemperature: 0,
    maxTemperature: 2,
    defaultTemperature: 0.4,
  },
  {
    id: 'gemini-4-hydrogen',
    provider: 'gemini',
    modelId: 'gemini-4-hydrogen',
    displayName: 'Gemini 4 Hydrogen',
    description: 'Balanced Gemini 4 assistant model for customer support and reasoning.',
    capabilities: ['chat', 'reasoning', 'multilingual', 'whatsapp'],
    contextWindow: 1000000,
    maxOutputTokens: 8192,
    supportsStreaming: true,
    supportsTools: true,
    supportsVision: true,
    supportsTemperature: false,
    minTemperature: 0,
    maxTemperature: 2,
    defaultTemperature: 0.4,
  },
  {
    id: 'gemini-3.5-flash-lite',
    provider: 'gemini',
    modelId: 'gemini-3.5-flash-lite',
    displayName: 'Gemini 3.5 Flash Lite',
    description: 'Low-latency Gemini model suited for high-volume FAQ and triage bots.',
    capabilities: ['chat', 'low-latency', 'multilingual'],
    contextWindow: 1000000,
    maxOutputTokens: 8192,
    supportsStreaming: true,
    supportsTools: true,
    supportsVision: true,
    supportsTemperature: true,
    minTemperature: 0,
    maxTemperature: 2,
    defaultTemperature: 0.3,
  },
  {
    id: 'gpt-4o-mini',
    provider: 'openai',
    modelId: 'gpt-4o-mini',
    displayName: 'GPT-4o mini',
    description: 'Cost-efficient OpenAI model for responsive support and lead qualification.',
    capabilities: ['chat', 'structured-output', 'multilingual'],
    contextWindow: 128000,
    maxOutputTokens: 4096,
    supportsStreaming: true,
    supportsTools: true,
    supportsVision: true,
    supportsTemperature: true,
    minTemperature: 0,
    maxTemperature: 2,
    defaultTemperature: 0.4,
  },
  {
    id: 'gpt-4.1-mini',
    provider: 'openai',
    modelId: 'gpt-4.1-mini',
    displayName: 'GPT-4.1 mini',
    description: 'Balanced instruction-following OpenAI model for structured workflows.',
    capabilities: ['chat', 'instruction-following', 'tools'],
    contextWindow: 1000000,
    maxOutputTokens: 8192,
    supportsStreaming: true,
    supportsTools: true,
    supportsVision: true,
    supportsTemperature: true,
    minTemperature: 0,
    maxTemperature: 2,
    defaultTemperature: 0.4,
  },
  {
    id: 'gpt-4o',
    provider: 'openai',
    modelId: 'gpt-4o',
    displayName: 'GPT-4o',
    description: 'Flagship OpenAI model for complex multi-turn sales and consultative replies.',
    capabilities: ['chat', 'reasoning', 'vision', 'tools'],
    contextWindow: 128000,
    maxOutputTokens: 4096,
    supportsStreaming: true,
    supportsTools: true,
    supportsVision: true,
    supportsTemperature: true,
    minTemperature: 0,
    maxTemperature: 2,
    defaultTemperature: 0.4,
  },
  {
    id: 'claude-3-5-haiku-latest',
    provider: 'anthropic',
    modelId: 'claude-3-5-haiku-latest',
    displayName: 'Claude 3.5 Haiku',
    description: 'Fast, concise Anthropic model designed for natural customer messaging.',
    capabilities: ['chat', 'low-latency', 'multilingual'],
    contextWindow: 200000,
    maxOutputTokens: 4096,
    supportsStreaming: true,
    supportsTools: true,
    supportsVision: true,
    supportsTemperature: true,
    minTemperature: 0,
    maxTemperature: 1,
    defaultTemperature: 0.4,
  },
  {
    id: 'claude-3-7-sonnet-latest',
    provider: 'anthropic',
    modelId: 'claude-3-7-sonnet-latest',
    displayName: 'Claude 3.7 Sonnet',
    description: 'High-accuracy Anthropic model for nuanced policy and support conversations.',
    capabilities: ['chat', 'reasoning', 'nuance'],
    contextWindow: 200000,
    maxOutputTokens: 8192,
    supportsStreaming: true,
    supportsTools: true,
    supportsVision: true,
    supportsTemperature: true,
    minTemperature: 0,
    maxTemperature: 1,
    defaultTemperature: 0.4,
  },
  {
    id: 'openai/gpt-4o-mini',
    provider: 'openrouter',
    modelId: 'openai/gpt-4o-mini',
    displayName: 'OpenRouter · GPT-4o mini',
    description: 'Routed GPT-4o mini via OpenRouter with unified billing.',
    capabilities: ['chat', 'routed'],
    contextWindow: 128000,
    maxOutputTokens: 4096,
    supportsStreaming: true,
    supportsTools: true,
    supportsVision: false,
    supportsTemperature: true,
    minTemperature: 0,
    maxTemperature: 2,
    defaultTemperature: 0.4,
  },
  {
    id: 'anthropic/claude-3.5-sonnet',
    provider: 'openrouter',
    modelId: 'anthropic/claude-3.5-sonnet',
    displayName: 'OpenRouter · Claude 3.5 Sonnet',
    description: 'Routed Claude 3.5 Sonnet via OpenRouter.',
    capabilities: ['chat', 'reasoning', 'routed'],
    contextWindow: 200000,
    maxOutputTokens: 4096,
    supportsStreaming: true,
    supportsTools: true,
    supportsVision: true,
    supportsTemperature: true,
    minTemperature: 0,
    maxTemperature: 1,
    defaultTemperature: 0.4,
  },
  {
    id: 'google/gemini-2.5-flash',
    provider: 'openrouter',
    modelId: 'google/gemini-2.5-flash',
    displayName: 'OpenRouter · Gemini 2.5 Flash',
    description: 'Routed Gemini 2.5 Flash via OpenRouter.',
    capabilities: ['chat', 'low-latency', 'routed'],
    contextWindow: 1000000,
    maxOutputTokens: 8192,
    supportsStreaming: true,
    supportsTools: true,
    supportsVision: true,
    supportsTemperature: true,
    minTemperature: 0,
    maxTemperature: 2,
    defaultTemperature: 0.4,
  },
];

export class ModelRegistryService {
  private readonly providerService: AIProviderService;

  constructor(providerService: AIProviderService) {
    this.providerService = providerService;
  }

  getProviders(): AIProviderPublicSummary[] {
    return AI_PROVIDER_IDS.map((id) => {
      const cfg = this.providerService.getProviderConfigurationStatus(id);
      const modelCount = MODEL_CATALOG.filter((m) => m.provider === id).length;
      return {
        id,
        name: PROVIDER_DISPLAY_NAMES[id],
        configured: cfg.configured,
        status: cfg.status,
        defaultModelId: cfg.configured ? cfg.defaultModelId : null,
        supportsStreaming: true,
        baseUrlConfigured: cfg.baseUrlConfigured,
        modelCount: cfg.configured ? modelCount : 0,
        missingConfigReason: cfg.missingConfigReason,
      };
    });
  }

  getAvailableModels(providerFilter?: AIProviderId): AIModelDescriptor[] {
    return MODEL_CATALOG.filter((model) => {
      if (providerFilter && model.provider !== providerFilter) return false;
      const status = this.providerService.getProviderConfigurationStatus(model.provider);
      return status.configured && status.status === 'configured';
    }).map((model) => ({
      ...model,
      status: 'available' as const,
    }));
  }

  getModelById(modelId: string, provider?: AIProviderId): AIModelDescriptor | null {
    const entry = MODEL_CATALOG.find(
      (m) => m.modelId === modelId && (!provider || m.provider === provider),
    );
    if (!entry) return null;
    const status = this.providerService.getProviderConfigurationStatus(entry.provider);
    return {
      ...entry,
      status: status.configured && status.status === 'configured' ? 'available' : 'unavailable',
    };
  }

  isKnownModelForProvider(provider: AIProviderId, modelId: string): boolean {
    return MODEL_CATALOG.some((m) => m.provider === provider && m.modelId === modelId);
  }
}
