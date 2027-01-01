import { isEncryptionKeyConfigured } from '../utils/crypto.ts';
import type { AppEnv } from './env.ts';

export interface MetaValidationResult {
  configured: boolean;
  onboardingReady: boolean;
  webhookReady: boolean;
  encryptionReady: boolean;
  graphApiVersion: string;
  missingKeys: string[];
  missingKeysCount: number;
  embeddedSignupPhaseEnabled: boolean;
}

const REQUIRED_META_ENV_KEYS = [
  'META_APP_ID',
  'META_APP_SECRET',
  'META_CONFIG_ID',
  'META_GRAPH_API_VERSION',
  'META_WEBHOOK_VERIFY_TOKEN',
  'META_WEBHOOK_APP_SECRET',
  'META_REDIRECT_URI',
] as const;

const ONBOARDING_META_KEYS = [
  'META_APP_ID',
  'META_APP_SECRET',
  'META_CONFIG_ID',
  'META_GRAPH_API_VERSION',
] as const;

const WEBHOOK_META_KEYS = [
  'META_WEBHOOK_VERIFY_TOKEN',
  'META_WEBHOOK_APP_SECRET',
] as const;

export function validateMetaConfiguration(envConfig: AppEnv): MetaValidationResult {
  const missingKeys = REQUIRED_META_ENV_KEYS.filter((key) => {
    const value = envConfig[key];
    return typeof value !== 'string' || value.trim().length === 0;
  });

  const missingOnboardingKeys = ONBOARDING_META_KEYS.filter((key) => {
    const value = envConfig[key];
    return typeof value !== 'string' || value.trim().length === 0;
  });

  const missingWebhookKeys = WEBHOOK_META_KEYS.filter((key) => {
    const value = envConfig[key];
    return typeof value !== 'string' || value.trim().length === 0;
  });

  const encryptionReady = isEncryptionKeyConfigured(envConfig.CREDENTIAL_ENCRYPTION_KEY);
  const effectiveMissingKeys = encryptionReady
    ? [...missingKeys]
    : [...missingKeys, 'CREDENTIAL_ENCRYPTION_KEY'];

  return {
    configured: missingKeys.length === 0 && encryptionReady,
    onboardingReady: missingOnboardingKeys.length === 0 && encryptionReady,
    webhookReady: missingWebhookKeys.length === 0,
    encryptionReady,
    graphApiVersion: envConfig.META_GRAPH_API_VERSION || 'v21.0',
    missingKeys: effectiveMissingKeys,
    missingKeysCount: effectiveMissingKeys.length,
    embeddedSignupPhaseEnabled: true,
  };
}
