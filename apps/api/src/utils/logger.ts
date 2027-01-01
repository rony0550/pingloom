const REDACTED_KEYS = new Set([
  'authorization',
  'token',
  'idtoken',
  'accesstoken',
  'access_token',
  'refreshtoken',
  'refresh_token',
  'secret',
  'appsecret',
  'client_secret',
  'clientsecret',
  'password',
  'pin',
  'twosteppin',
  'code',
  'authorizationcode',
  'verifytoken',
  'verify_token',
  'webhooksecret',
  'privatekey',
  'encryptionkey',
  'encryptedaccesstoken',
  'encrypted_access_token',
  'credential_encryption_key',
  'meta_app_secret',
  'meta_webhook_app_secret',
  'meta_webhook_verify_token',
  'firebase_private_key',
  'cookie',
  'state',
  'csrftoken',
  'x-hub-signature-256',
  'apikey',
  'api_key',
  'encryptedapikey',
  'gemini_api_key',
  'openai_api_key',
  'anthropic_api_key',
  'openrouter_api_key',
  'x-api-key',
  'content',
  'messagebody',
  'messagetext',
  'recipientphonenumber',
  'contactphonenumber',
  'phonenumber',
]);

function maskTokenStrings(input: string): string {
  // Mask Meta tokens, Bearer tokens, OpenAI/OpenRouter/Anthropic sk-... keys, and Gemini AIza... keys
  return input
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/\bEAA[A-Za-z0-9_-]{12,}/g, 'EAA[REDACTED]')
    .replace(/\bsk-[A-Za-z0-9_-]{12,}/g, 'sk-[REDACTED]')
    .replace(/\bAIza[A-Za-z0-9_-]{12,}/g, 'AIza[REDACTED]');
}

export function redactForLog(value: unknown): unknown {
  if (typeof value === 'string') {
    return maskTokenStrings(value);
  }
  if (Array.isArray(value)) {
    return value.map(redactForLog);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactForLog(v);
      }
    }
    return out;
  }
  return value;
}

export type LogLevel = 'info' | 'warn' | 'error';

export function logStructured(
  level: LogLevel,
  message: string,
  meta: Record<string, unknown> = {},
): void {
  if (process.env.NODE_ENV === 'test') return;

  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message: maskTokenStrings(message),
    ...(redactForLog(meta) as Record<string, unknown>),
  };

  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}
