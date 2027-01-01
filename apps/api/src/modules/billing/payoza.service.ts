import crypto from 'node:crypto';
import type {
  PayozaCheckoutRequestInfo,
  PayozaSettlementInfo,
} from '../../../../../packages/shared/src/index.ts';
import type { AppEnv } from '../../config/env.ts';
import { AppError, ValidationError } from '../../utils/errors.ts';

export interface CreatePayozaCheckoutRequestInput {
  customerEmail: string;
  amountUsd: string;
  serviceName: string;
  orderId: string;
}

export interface CreatePayozaCheckoutRequestResult {
  success: boolean;
  request: PayozaCheckoutRequestInfo;
}

export interface VerifyPayozaOtpResult {
  success: boolean;
  verified: boolean;
  settled: boolean;
  settlement?: PayozaSettlementInfo;
  request: PayozaCheckoutRequestInfo;
  error?: string;
}

export interface GetPayozaCheckoutRequestResult {
  success: boolean;
  request: PayozaCheckoutRequestInfo;
}

export interface IPayozaService {
  readonly baseUrl: string;
  readonly websiteId: string;
  isWebhookConfigured(): boolean;
  createCheckoutRequest(
    input: CreatePayozaCheckoutRequestInput,
  ): Promise<CreatePayozaCheckoutRequestResult>;
  verifyOtp(requestId: string, otp: string): Promise<VerifyPayozaOtpResult>;
  getCheckoutRequest(requestId: string): Promise<GetPayozaCheckoutRequestResult>;
  verifyWebhookSignature(rawBody: Buffer, signatureHeader?: string): boolean;
}

export class PayozaApiError extends AppError {
  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(statusCode, code, message, details);
    this.name = 'PayozaApiError';
  }
}

function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = (rawUrl || 'https://payoza.onrender.com').trim().replace(/\/+$/, '');
  return trimmed || 'https://payoza.onrender.com';
}

function validateAmountUsd(amountUsd: string): string {
  const numeric = Number(amountUsd);
  if (!Number.isFinite(numeric) || numeric < 0.5 || numeric > 10000) {
    throw new ValidationError('Payoza payment amount must be between $0.50 and $10,000.00 USD');
  }
  return numeric.toFixed(2);
}

function parseJsonSafe(rawText: string): Record<string, unknown> {
  if (!rawText.trim()) return {};
  try {
    const parsed = JSON.parse(rawText) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function extractRequestInfo(raw: unknown, fallbackRequestId?: string): PayozaCheckoutRequestInfo {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    requestId:
      typeof obj.requestId === 'string' && obj.requestId.trim()
        ? obj.requestId.trim()
        : (fallbackRequestId ?? ''),
    status:
      typeof obj.status === 'string' && obj.status.trim() ? obj.status.trim() : 'awaiting_otp',
    amountMinor: typeof obj.amountMinor === 'number' ? obj.amountMinor : undefined,
    currency: typeof obj.currency === 'string' ? obj.currency : 'USD',
    expiresAtUtc: typeof obj.expiresAtUtc === 'string' ? obj.expiresAtUtc : null,
    otpExpiresAtUtc: typeof obj.otpExpiresAtUtc === 'string' ? obj.otpExpiresAtUtc : null,
    paymentId: typeof obj.paymentId === 'string' ? obj.paymentId : null,
    transactionId: typeof obj.transactionId === 'string' ? obj.transactionId : null,
    receiptNumber: typeof obj.receiptNumber === 'string' ? obj.receiptNumber : null,
  };
}

export class PayozaService implements IPayozaService {
  readonly baseUrl: string;
  readonly websiteId: string;
  private readonly webhookSecret: string;

  constructor(
    envConfig: Pick<AppEnv, 'PAYOZA_BASE_URL' | 'PAYOZA_WEBSITE_ID' | 'PAYOZA_WEBHOOK_SECRET'>,
  ) {
    this.baseUrl = normalizeBaseUrl(envConfig.PAYOZA_BASE_URL || 'https://payoza.onrender.com');
    this.websiteId = (envConfig.PAYOZA_WEBSITE_ID || 'site_buil_studio').trim();
    this.webhookSecret = (envConfig.PAYOZA_WEBHOOK_SECRET || '').trim();
  }

  isWebhookConfigured(): boolean {
    return this.webhookSecret.length >= 8;
  }

  async createCheckoutRequest(
    input: CreatePayozaCheckoutRequestInput,
  ): Promise<CreatePayozaCheckoutRequestResult> {
    const amountUsd = validateAmountUsd(input.amountUsd);
    const url = `${this.baseUrl}/api/v1/checkout/requests`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          websiteId: this.websiteId,
          customerEmail: input.customerEmail.trim().toLowerCase(),
          amountUsd,
          serviceName: input.serviceName.trim(),
          orderId: input.orderId.trim(),
        }),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (error) {
      throw new PayozaApiError(
        502,
        'PAYOZA_UNREACHABLE',
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Payoza server took too long to respond. Please try again.'
          : 'Unable to reach Payoza checkout service. Please try again shortly.',
      );
    }

    const body = parseJsonSafe(await response.text().catch(() => ''));
    if (!response.ok || body.success === false) {
      const errorMsg =
        typeof body.error === 'string' && body.error.trim()
          ? body.error.trim()
          : typeof body.message === 'string' && body.message.trim()
            ? body.message.trim()
            : `Payoza could not create the payment request (HTTP ${response.status}).`;
      const statusCode = response.status >= 400 && response.status < 500 ? response.status : 502;
      throw new PayozaApiError(statusCode, 'PAYOZA_CHECKOUT_ERROR', errorMsg);
    }

    const request = extractRequestInfo(body.request);
    if (!request.requestId) {
      throw new PayozaApiError(
        502,
        'PAYOZA_INVALID_RESPONSE',
        'Payoza did not return a valid payment request ID.',
      );
    }

    return {
      success: true,
      request,
    };
  }

  async verifyOtp(requestId: string, otp: string): Promise<VerifyPayozaOtpResult> {
    const cleanRequestId = requestId.trim();
    const url = `${this.baseUrl}/api/v1/checkout/requests/${encodeURIComponent(cleanRequestId)}/verify-otp`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ otp: otp.trim() }),
        signal: AbortSignal.timeout(25_000),
      });
    } catch (error) {
      throw new PayozaApiError(
        502,
        'PAYOZA_UNREACHABLE',
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Payoza verification timed out. Click Check Status to confirm whether your wallet was charged.'
          : 'Unable to reach Payoza verification service. Click Check Status before retrying.',
      );
    }

    const body = parseJsonSafe(await response.text().catch(() => ''));
    if (!response.ok) {
      const errorMsg =
        typeof body.error === 'string' && body.error.trim()
          ? body.error.trim()
          : typeof body.message === 'string' && body.message.trim()
            ? body.message.trim()
            : 'Invalid or expired OTP. Please request a fresh OTP in Payoza.';
      const statusCode = response.status >= 400 && response.status < 500 ? response.status : 502;
      throw new PayozaApiError(
        statusCode,
        'PAYOZA_OTP_ERROR',
        errorMsg,
        body.request ? { request: extractRequestInfo(body.request, cleanRequestId) } : undefined,
      );
    }

    const rawSettlement =
      body.settlement && typeof body.settlement === 'object'
        ? (body.settlement as Record<string, unknown>)
        : null;

    const settlement: PayozaSettlementInfo | undefined = rawSettlement
      ? {
          attempted: Boolean(rawSettlement.attempted),
          settled: Boolean(rawSettlement.settled),
          paymentId:
            typeof rawSettlement.paymentId === 'string' ? rawSettlement.paymentId : null,
          transactionId:
            typeof rawSettlement.transactionId === 'string' ? rawSettlement.transactionId : null,
          receiptNumber:
            typeof rawSettlement.receiptNumber === 'string' ? rawSettlement.receiptNumber : null,
          webhookStatus:
            typeof rawSettlement.webhookStatus === 'string' ? rawSettlement.webhookStatus : null,
          error: typeof rawSettlement.error === 'string' ? rawSettlement.error : null,
        }
      : undefined;

    return {
      success: Boolean(body.success),
      verified: Boolean(body.verified),
      settled: Boolean(body.settled ?? settlement?.settled),
      settlement,
      request: extractRequestInfo(body.request, cleanRequestId),
      error: typeof body.error === 'string' ? body.error : undefined,
    };
  }

  async getCheckoutRequest(requestId: string): Promise<GetPayozaCheckoutRequestResult> {
    const cleanRequestId = requestId.trim();
    const url = `${this.baseUrl}/api/v1/checkout/requests/${encodeURIComponent(cleanRequestId)}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      throw new PayozaApiError(
        502,
        'PAYOZA_UNREACHABLE',
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Payoza status check timed out. Please try again.'
          : 'Unable to reach Payoza status service.',
      );
    }

    const body = parseJsonSafe(await response.text().catch(() => ''));
    if (!response.ok || body.success === false) {
      const errorMsg =
        typeof body.error === 'string' && body.error.trim()
          ? body.error.trim()
          : `Unable to fetch Payoza payment status (HTTP ${response.status}).`;
      const statusCode = response.status >= 400 && response.status < 500 ? response.status : 502;
      throw new PayozaApiError(statusCode, 'PAYOZA_STATUS_ERROR', errorMsg);
    }

    return {
      success: true,
      request: extractRequestInfo(body.request, cleanRequestId),
    };
  }

  verifyWebhookSignature(rawBody: Buffer, signatureHeader?: string): boolean {
    if (!this.isWebhookConfigured()) {
      return false;
    }
    const providedRaw = (signatureHeader || '').trim();
    if (!providedRaw) {
      return false;
    }

    const providedHex = providedRaw.replace(/^sha256=/i, '').trim().toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(providedHex)) {
      return false;
    }

    const expectedHex = crypto
      .createHmac('sha256', this.webhookSecret)
      .update(rawBody)
      .digest('hex')
      .toLowerCase();

    const providedBuf = Buffer.from(providedHex, 'hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (providedBuf.length !== expectedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(providedBuf, expectedBuf);
  }
}
