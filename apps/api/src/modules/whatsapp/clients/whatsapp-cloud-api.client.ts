import type { MessagingErrorCode } from '../../../../../../packages/shared/src/index.ts';
import type { AppEnv } from '../../../config/env.ts';
import { AppError } from '../../../utils/errors.ts';

export interface SendWhatsAppTextParams {
  phoneNumberId: string;
  accessToken: string;
  to: string;
  body: string;
  previewUrl?: boolean;
  replyToMessageId?: string;
}

export interface SendWhatsAppTemplateParams {
  phoneNumberId: string;
  accessToken: string;
  to: string;
  templateName: string;
  languageCode: string;
  bodyParameters?: string[];
}

export interface SendWhatsAppInteractiveParams {
  phoneNumberId: string;
  accessToken: string;
  to: string;
  interactive: Record<string, unknown>;
}

export interface WhatsAppSendResult {
  metaMessageId: string;
  waId?: string | null;
}

export interface IWhatsAppCloudApiClient {
  sendTextMessage(params: SendWhatsAppTextParams): Promise<WhatsAppSendResult>;
  sendTemplateMessage(params: SendWhatsAppTemplateParams): Promise<WhatsAppSendResult>;
  sendInteractiveMessage(params: SendWhatsAppInteractiveParams): Promise<WhatsAppSendResult>;
  markMessageAsRead?(params: {
    phoneNumberId: string;
    accessToken: string;
    messageId: string;
  }): Promise<void>;
}

export class WhatsAppCloudApiError extends AppError {
  public readonly metaErrorCode?: number;
  public readonly metaErrorSubcode?: number;
  public readonly retryable: boolean;

  constructor(
    statusCode: number,
    code: MessagingErrorCode,
    message: string,
    options: { metaErrorCode?: number; metaErrorSubcode?: number; retryable?: boolean } = {},
  ) {
    super(statusCode, code, message);
    this.name = 'WhatsAppCloudApiError';
    this.metaErrorCode = options.metaErrorCode;
    this.metaErrorSubcode = options.metaErrorSubcode;
    this.retryable = options.retryable ?? false;
  }
}

interface MetaGraphErrorShape {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    fbtrace_id?: string;
  };
}

interface MetaSendResponseShape {
  messaging_product?: string;
  contacts?: Array<{ input?: string; wa_id?: string }>;
  messages?: Array<{ id?: string; message_status?: string }>;
}

export function normalizeRecipientPhone(phone: string): string {
  return phone.replace(/[^\d]/g, '');
}

export function mapMetaSendError(
  httpStatus: number,
  payload: MetaGraphErrorShape | null,
): WhatsAppCloudApiError {
  const metaCode = payload?.error?.code;
  const metaSubcode = payload?.error?.error_subcode;
  const rawMessage = payload?.error?.message || `Meta Graph API returned HTTP ${httpStatus}`;
  const safeMessage = rawMessage.slice(0, 300);

  if (httpStatus === 401 || metaCode === 190) {
    return new WhatsAppCloudApiError(401, 'META_AUTH_ERROR', safeMessage, {
      metaErrorCode: metaCode,
      metaErrorSubcode: metaSubcode,
      retryable: false,
    });
  }

  if (httpStatus === 403 || metaCode === 10 || metaCode === 200 || metaCode === 3) {
    return new WhatsAppCloudApiError(403, 'META_PERMISSION_ERROR', safeMessage, {
      metaErrorCode: metaCode,
      metaErrorSubcode: metaSubcode,
      retryable: false,
    });
  }

  if (httpStatus === 429 || metaCode === 130429 || metaCode === 4 || metaCode === 80007 || metaCode === 131056) {
    return new WhatsAppCloudApiError(429, 'META_RATE_LIMIT', safeMessage, {
      metaErrorCode: metaCode,
      metaErrorSubcode: metaSubcode,
      retryable: true,
    });
  }

  if (metaCode === 131047) {
    return new WhatsAppCloudApiError(
      409,
      'META_TEMPLATE_REQUIRED',
      'More than 24 hours have passed since the customer last replied. Use an approved WhatsApp template message.',
      {
        metaErrorCode: metaCode,
        metaErrorSubcode: metaSubcode,
        retryable: false,
      },
    );
  }

  if (metaCode === 131026 || metaCode === 131030 || metaCode === 100) {
    return new WhatsAppCloudApiError(400, 'META_INVALID_RECIPIENT', safeMessage, {
      metaErrorCode: metaCode,
      metaErrorSubcode: metaSubcode,
      retryable: false,
    });
  }

  return new WhatsAppCloudApiError(
    httpStatus >= 500 ? 502 : 400,
    'META_MESSAGE_REJECTED',
    safeMessage,
    {
      metaErrorCode: metaCode,
      metaErrorSubcode: metaSubcode,
      retryable: httpStatus >= 500,
    },
  );
}

export class WhatsAppCloudApiClient implements IWhatsAppCloudApiClient {
  private readonly graphVersion: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(envConfig: AppEnv, fetchImpl: typeof fetch = fetch) {
    this.graphVersion = envConfig.META_GRAPH_API_VERSION || 'v21.0';
    this.timeoutMs = envConfig.WHATSAPP_SEND_TIMEOUT_MS || 15000;
    this.fetchImpl = fetchImpl;
  }

  private async dispatchMessage(
    phoneNumberId: string,
    accessToken: string,
    payload: Record<string, unknown>,
  ): Promise<WhatsAppSendResult> {
    if (!phoneNumberId.trim()) {
      throw new WhatsAppCloudApiError(400, 'META_INVALID_RECIPIENT', 'Missing Meta phone_number_id');
    }
    if (!accessToken.trim()) {
      throw new WhatsAppCloudApiError(401, 'META_AUTH_ERROR', 'Missing decrypted WhatsApp access token');
    }

    const url = `https://graph.facebook.com/${this.graphVersion}/${encodeURIComponent(phoneNumberId)}/messages`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const parsed = (await response.json().catch(() => null)) as
        | (MetaSendResponseShape & MetaGraphErrorShape)
        | null;

      if (!response.ok) {
        throw mapMetaSendError(response.status, parsed);
      }

      const metaMessageId = parsed?.messages?.[0]?.id;
      if (!metaMessageId) {
        throw new WhatsAppCloudApiError(
          502,
          'META_MESSAGE_REJECTED',
          'Meta Graph API did not return a WhatsApp message ID.',
          { retryable: true },
        );
      }

      return {
        metaMessageId,
        waId: parsed?.contacts?.[0]?.wa_id ?? null,
      };
    } catch (error) {
      if (error instanceof WhatsAppCloudApiError) {
        throw error;
      }
      if (error instanceof Error && error.name === 'AbortError') {
        throw new WhatsAppCloudApiError(
          504,
          'META_MESSAGE_REJECTED',
          `WhatsApp Cloud API request timed out after ${this.timeoutMs}ms`,
          { retryable: true },
        );
      }
      throw new WhatsAppCloudApiError(
        502,
        'META_MESSAGE_REJECTED',
        error instanceof Error ? error.message.slice(0, 240) : 'WhatsApp Cloud API network error',
        { retryable: true },
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async sendTextMessage(params: SendWhatsAppTextParams): Promise<WhatsAppSendResult> {
    const recipient = normalizeRecipientPhone(params.to);
    if (!recipient) {
      throw new WhatsAppCloudApiError(400, 'META_INVALID_RECIPIENT', 'Invalid recipient WhatsApp number');
    }

    const payload: Record<string, unknown> = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: recipient,
      type: 'text',
      text: {
        preview_url: params.previewUrl ?? false,
        body: params.body,
      },
    };

    if (params.replyToMessageId) {
      payload.context = { message_id: params.replyToMessageId };
    }

    return this.dispatchMessage(params.phoneNumberId, params.accessToken, payload);
  }

  async sendTemplateMessage(params: SendWhatsAppTemplateParams): Promise<WhatsAppSendResult> {
    const recipient = normalizeRecipientPhone(params.to);
    if (!recipient) {
      throw new WhatsAppCloudApiError(400, 'META_INVALID_RECIPIENT', 'Invalid recipient WhatsApp number');
    }

    const components: Array<Record<string, unknown>> = [];
    if (params.bodyParameters && params.bodyParameters.length > 0) {
      components.push({
        type: 'body',
        parameters: params.bodyParameters.map((text) => ({
          type: 'text',
          text,
        })),
      });
    }

    const payload: Record<string, unknown> = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: recipient,
      type: 'template',
      template: {
        name: params.templateName,
        language: {
          code: params.languageCode || 'en_US',
        },
        ...(components.length > 0 ? { components } : {}),
      },
    };

    return this.dispatchMessage(params.phoneNumberId, params.accessToken, payload);
  }

  async sendInteractiveMessage(params: SendWhatsAppInteractiveParams): Promise<WhatsAppSendResult> {
    const recipient = normalizeRecipientPhone(params.to);
    if (!recipient) {
      throw new WhatsAppCloudApiError(400, 'META_INVALID_RECIPIENT', 'Invalid recipient WhatsApp number');
    }

    return this.dispatchMessage(params.phoneNumberId, params.accessToken, {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: recipient,
      type: 'interactive',
      interactive: params.interactive,
    });
  }

  async markMessageAsRead(params: {
    phoneNumberId: string;
    accessToken: string;
    messageId: string;
  }): Promise<void> {
    const url = `https://graph.facebook.com/${this.graphVersion}/${encodeURIComponent(params.phoneNumberId)}/messages`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(this.timeoutMs, 8000));

    try {
      await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          status: 'read',
          message_id: params.messageId,
        }),
        signal: controller.signal,
      });
    } catch {
      // Read receipts are best-effort; never fail inbound message handling
    } finally {
      clearTimeout(timer);
    }
  }
}
