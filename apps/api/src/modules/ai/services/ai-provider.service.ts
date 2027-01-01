import type { AIProviderId, AIProviderStatus } from '../../../../../../packages/shared/src/index.ts';
import type { AppEnv } from '../../../config/env.ts';
import {
  decryptCredential,
  encryptCredential,
  isEncryptionKeyConfigured,
} from '../../../utils/crypto.ts';
import { AppError } from '../../../utils/errors.ts';
import type { AIProviderAdapter } from './../providers/ai-provider.interface.ts';
import { AnthropicProviderAdapter } from './../providers/anthropic.provider.ts';
import { GeminiProviderAdapter } from './../providers/gemini.provider.ts';
import { OpenAIProviderAdapter } from './../providers/openai.provider.ts';
import { OpenRouterProviderAdapter } from './../providers/openrouter.provider.ts';

export interface StoredAIProviderConfig {
  provider: AIProviderId;
  encryptedApiKey: string;
  encryptionIv: string;
  encryptionAuthTag: string;
  baseUrl: string | null;
  defaultModel: string | null;
  status: AIProviderStatus;
  updatedAt: string;
}

export interface ResolvedProviderCredentials {
  provider: AIProviderId;
  apiKey: string;
  baseUrl?: string;
  source: 'vault' | 'env';
}

const DEFAULT_MODEL_BY_PROVIDER: Record<AIProviderId, string> = {
  gemini: 'gemini-helium',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-haiku-latest',
  openrouter: 'openai/gpt-4o-mini',
};

const ENV_KEY_MAP: Record<AIProviderId, keyof AppEnv> = {
  gemini: 'GEMINI_API_KEY',
  openai: 'OPENAI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
};

const ENV_BASE_URL_MAP: Record<AIProviderId, keyof AppEnv> = {
  gemini: 'GEMINI_BASE_URL',
  openai: 'OPENAI_BASE_URL',
  anthropic: 'ANTHROPIC_BASE_URL',
  openrouter: 'OPENROUTER_BASE_URL',
};

function isUsableSecret(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length < 8) return false;
  if (trimmed.startsWith('MY_') || trimmed.includes('your_') || trimmed.includes('replace_with')) {
    return false;
  }
  return true;
}

export class AIProviderService {
  private readonly envConfig: AppEnv;
  private readonly adapters: Record<AIProviderId, AIProviderAdapter>;
  private readonly vaultConfigs = new Map<AIProviderId, StoredAIProviderConfig>();

  constructor(
    envConfig: AppEnv,
    adapters?: Partial<Record<AIProviderId, AIProviderAdapter>>,
  ) {
    this.envConfig = envConfig;
    this.adapters = {
      gemini: adapters?.gemini ?? new GeminiProviderAdapter(),
      openai: adapters?.openai ?? new OpenAIProviderAdapter(),
      anthropic: adapters?.anthropic ?? new AnthropicProviderAdapter(),
      openrouter: adapters?.openrouter ?? new OpenRouterProviderAdapter(),
    };
  }

  getAdapter(provider: AIProviderId): AIProviderAdapter {
    const adapter = this.adapters[provider];
    if (!adapter) {
      throw new AppError(400, 'AI_PROVIDER_UNSUPPORTED', `Unsupported AI provider: ${provider}`);
    }
    return adapter;
  }

  setVaultProviderConfig(input: {
    provider: AIProviderId;
    apiKey: string;
    baseUrl?: string | null;
    defaultModel?: string | null;
    status?: AIProviderStatus;
  }): void {
    if (!isEncryptionKeyConfigured(this.envConfig.CREDENTIAL_ENCRYPTION_KEY)) {
      throw new AppError(
        503,
        'ENCRYPTION_NOT_CONFIGURED',
        'CREDENTIAL_ENCRYPTION_KEY must be configured to store encrypted AI provider keys.',
      );
    }
    const encrypted = encryptCredential(
      input.apiKey.trim(),
      this.envConfig.CREDENTIAL_ENCRYPTION_KEY,
    );
    this.vaultConfigs.set(input.provider, {
      provider: input.provider,
      encryptedApiKey: encrypted.ciphertext,
      encryptionIv: encrypted.iv,
      encryptionAuthTag: encrypted.authTag,
      baseUrl: input.baseUrl?.trim() || null,
      defaultModel: input.defaultModel?.trim() || DEFAULT_MODEL_BY_PROVIDER[input.provider],
      status: input.status ?? 'configured',
      updatedAt: new Date().toISOString(),
    });
  }

  disableProvider(provider: AIProviderId): void {
    const existing = this.vaultConfigs.get(provider);
    if (existing) {
      this.vaultConfigs.set(provider, {
        ...existing,
        status: 'disabled',
        updatedAt: new Date().toISOString(),
      });
    } else {
      this.vaultConfigs.set(provider, {
        provider,
        encryptedApiKey: '',
        encryptionIv: '',
        encryptionAuthTag: '',
        baseUrl: null,
        defaultModel: DEFAULT_MODEL_BY_PROVIDER[provider],
        status: 'disabled',
        updatedAt: new Date().toISOString(),
      });
    }
  }

  getProviderConfigurationStatus(provider: AIProviderId): {
    configured: boolean;
    status: AIProviderStatus;
    defaultModelId: string | null;
    baseUrlConfigured: boolean;
    missingConfigReason: string | null;
  } {
    const vault = this.vaultConfigs.get(provider);
    if (vault?.status === 'disabled') {
      return {
        configured: false,
        status: 'disabled',
        defaultModelId: vault.defaultModel,
        baseUrlConfigured: Boolean(vault.baseUrl),
        missingConfigReason: `${provider} provider is disabled by platform administrator.`,
      };
    }

    if (vault && vault.encryptedApiKey && isEncryptionKeyConfigured(this.envConfig.CREDENTIAL_ENCRYPTION_KEY)) {
      return {
        configured: vault.status === 'configured',
        status: vault.status,
        defaultModelId: vault.defaultModel || DEFAULT_MODEL_BY_PROVIDER[provider],
        baseUrlConfigured: Boolean(vault.baseUrl),
        missingConfigReason: null,
      };
    }

    const envKey = this.envConfig[ENV_KEY_MAP[provider]];
    const envBaseUrl = this.envConfig[ENV_BASE_URL_MAP[provider]];
    if (isUsableSecret(envKey)) {
      return {
        configured: true,
        status: 'configured',
        defaultModelId: DEFAULT_MODEL_BY_PROVIDER[provider],
        baseUrlConfigured: typeof envBaseUrl === 'string' && envBaseUrl.trim().length > 0,
        missingConfigReason: null,
      };
    }

    return {
      configured: false,
      status: 'unconfigured',
      defaultModelId: null,
      baseUrlConfigured: typeof envBaseUrl === 'string' && envBaseUrl.trim().length > 0,
      missingConfigReason: `Set ${String(ENV_KEY_MAP[provider])} on the backend server to enable ${provider}.`,
    };
  }

  resolveCredentials(provider: AIProviderId): ResolvedProviderCredentials {
    const vault = this.vaultConfigs.get(provider);
    if (vault?.status === 'disabled') {
      throw new AppError(
        503,
        'AI_PROVIDER_DISABLED',
        `AI provider "${provider}" is currently disabled.`,
      );
    }

    if (
      vault &&
      vault.encryptedApiKey &&
      isEncryptionKeyConfigured(this.envConfig.CREDENTIAL_ENCRYPTION_KEY)
    ) {
      const decrypted = decryptCredential(
        {
          ciphertext: vault.encryptedApiKey,
          iv: vault.encryptionIv,
          authTag: vault.encryptionAuthTag,
          algorithm: 'aes-256-gcm',
        },
        this.envConfig.CREDENTIAL_ENCRYPTION_KEY,
      );
      if (isUsableSecret(decrypted)) {
        return {
          provider,
          apiKey: decrypted,
          baseUrl: vault.baseUrl || undefined,
          source: 'vault',
        };
      }
    }

    const envKey = this.envConfig[ENV_KEY_MAP[provider]];
    const envBaseUrl = this.envConfig[ENV_BASE_URL_MAP[provider]];
    if (isUsableSecret(envKey)) {
      return {
        provider,
        apiKey: envKey.trim(),
        baseUrl: typeof envBaseUrl === 'string' && envBaseUrl.trim() ? envBaseUrl.trim() : undefined,
        source: 'env',
      };
    }

    throw new AppError(
      503,
      'AI_PROVIDER_NOT_CONFIGURED',
      `AI provider "${provider}" is not configured. Configure ${String(ENV_KEY_MAP[provider])} in server environment variables.`,
    );
  }

  estimateCostUsd(
    provider: AIProviderId,
    modelId: string,
    inputTokens: number,
    outputTokens: number,
  ): number {
    const pricingPerMillion: Record<string, { input: number; output: number }> = {
      'gemini-helium': { input: 0.1, output: 0.4 },
      'gemini-4-hydrogen': { input: 0.15, output: 0.6 },
      'gemini-3.5-flash-lite': { input: 0.075, output: 0.3 },
      'gpt-4o-mini': { input: 0.15, output: 0.6 },
      'gpt-4.1-mini': { input: 0.4, output: 1.6 },
      'gpt-4o': { input: 2.5, output: 10.0 },
      'claude-3-5-haiku-latest': { input: 0.8, output: 4.0 },
      'claude-3-7-sonnet-latest': { input: 3.0, output: 15.0 },
      'openai/gpt-4o-mini': { input: 0.15, output: 0.6 },
      'anthropic/claude-3.5-sonnet': { input: 3.0, output: 15.0 },
      'google/gemini-2.5-flash': { input: 0.15, output: 0.6 },
    };

    const rate = pricingPerMillion[modelId] ??
      (provider === 'anthropic' ? { input: 1.0, output: 5.0 } : { input: 0.2, output: 0.8 });
    const cost =
      (Math.max(0, inputTokens) * rate.input + Math.max(0, outputTokens) * rate.output) / 1_000_000;
    return Number(cost.toFixed(6));
  }
}
