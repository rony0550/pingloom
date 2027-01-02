import crypto from 'node:crypto';
import type {
  MetaPublicEmbeddedSignupConfig,
  WhatsAppConnectionStatus,
  WhatsAppPhoneRegistrationStatus,
} from '../../../../packages/shared/src/index.ts';
import type { AppEnv } from '../config/env.ts';
import { validateMetaConfiguration, type MetaValidationResult } from '../config/meta.ts';
import { AppError } from '../utils/errors.ts';

export interface MetaTokenExchangeResult {
  accessToken: string;
  tokenType: string;
  expiresInSeconds?: number;
}

export interface MetaPhoneAsset {
  phoneNumberId: string;
  displayPhoneNumber: string;
  verifiedName: string;
  qualityRating: string | null;
  codeVerificationStatus: string | null;
  status: 'pending' | 'verified' | 'disconnected';
  registrationStatus: WhatsAppPhoneRegistrationStatus;
  pinRequired: boolean;
}

export interface MetaWabaAssetsResult {
  wabaId: string;
  displayName: string;
  businessPortfolioId: string | null;
  accountReviewStatus: string | null;
  businessVerificationStatus: string | null;
  phoneNumbers: MetaPhoneAsset[];
  subscribedToApp: boolean;
}

export interface MetaConnectionValidationResult {
  valid: boolean;
  status: WhatsAppConnectionStatus;
  displayName?: string;
  businessPortfolioId?: string | null;
  phoneNumbers?: MetaPhoneAsset[];
  errorMessage?: string;
}

export interface MetaApiService {
  getConfigurationStatus(): MetaValidationResult;
  getPublicEmbeddedSignupConfig(): MetaPublicEmbeddedSignupConfig;
  exchangeAuthorizationCode(params: {
    code: string;
    redirectUri?: string;
  }): Promise<MetaTokenExchangeResult>;
  fetchWabaAndAssets(params: {
    wabaId: string;
    phoneNumberId?: string;
    accessToken: string;
  }): Promise<MetaWabaAssetsResult>;
  resolveWabaIdForPhoneNumber(phoneNumberId: string, accessToken: string): Promise<string>;
  subscribeAppToWaba(wabaId: string, accessToken: string): Promise<boolean>;
  registerPhoneNumber(
    phoneNumberId: string,
    accessToken: string,
    pin: string,
  ): Promise<{ success: boolean }>;
  validateWabaConnection(
    wabaId: string,
    accessToken: string,
  ): Promise<MetaConnectionValidationResult>;
  fetchBusinessProfilePictureUrl(
    phoneNumberId: string,
    accessToken: string,
  ): Promise<string | null>;
  verifyWebhookChallenge(params: {
    mode?: string;
    verifyToken?: string;
    challenge?: string;
  }): string;
  verifyWebhookSignature(rawBody: Buffer, signatureHeader?: string): boolean;
}

interface GraphErrorPayload {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
  };
}

function mapPhoneStatus(
  codeVerificationStatus?: string,
  rawStatus?: string,
): {
  status: 'pending' | 'verified' | 'disconnected';
  registrationStatus: WhatsAppPhoneRegistrationStatus;
  pinRequired: boolean;
} {
  const codeStatus = (codeVerificationStatus || '').toUpperCase();
  const phoneStatus = (rawStatus || '').toUpperCase();

  if (phoneStatus === 'DISCONNECTED' || phoneStatus === 'DELETED') {
    return { status: 'disconnected', registrationStatus: 'unregistered', pinRequired: false };
  }
  if (phoneStatus === 'CONNECTED' && codeStatus === 'VERIFIED') {
    return { status: 'verified', registrationStatus: 'registered', pinRequired: false };
  }
  if (codeStatus === 'VERIFIED' && (!phoneStatus || phoneStatus === 'PENDING')) {
    return { status: 'verified', registrationStatus: 'pin_required', pinRequired: true };
  }
  if (codeStatus === 'EXPIRED' || codeStatus === 'NOT_VERIFIED') {
    return { status: 'pending', registrationStatus: 'pin_required', pinRequired: true };
  }
  return { status: 'pending', registrationStatus: 'pending', pinRequired: true };
}

function parseGraphError(text: string): GraphErrorPayload['error'] | null {
  try {
    const json = JSON.parse(text) as GraphErrorPayload;
    return json.error ?? null;
  } catch {
    return null;
  }
}

function safeJsonParse<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export class MetaWhatsAppService implements MetaApiService {
  private readonly envConfig: AppEnv;

  constructor(envConfig: AppEnv) {
    this.envConfig = envConfig;
  }

  private get graphBaseUrl(): string {
    const version = this.envConfig.META_GRAPH_API_VERSION || 'v21.0';
    return `https://graph.facebook.com/${version}`;
  }

  getConfigurationStatus(): MetaValidationResult {
    return validateMetaConfiguration(this.envConfig);
  }

  getPublicEmbeddedSignupConfig(): MetaPublicEmbeddedSignupConfig {
    const status = this.getConfigurationStatus();
    const version = status.graphApiVersion;
    return {
      configured: status.configured,
      onboardingReady: status.onboardingReady,
      webhookReady: status.webhookReady,
      encryptionReady: status.encryptionReady,
      appId: this.envConfig.META_APP_ID ? this.envConfig.META_APP_ID.trim() : null,
      configId: this.envConfig.META_CONFIG_ID ? this.envConfig.META_CONFIG_ID.trim() : null,
      graphApiVersion: version,
      redirectUri: this.envConfig.META_REDIRECT_URI ? this.envConfig.META_REDIRECT_URI.trim() : null,
      sdkUrl: 'https://connect.facebook.net/en_US/sdk.js',
      sessionInfoVersion: '3',
      embeddedSignupVersion: 'v4',
      missingKeys: status.missingKeys,
      missingKeysCount: status.missingKeysCount,
    };
  }

  async exchangeAuthorizationCode(params: {
    code: string;
    redirectUri?: string;
  }): Promise<MetaTokenExchangeResult> {
    const status = this.getConfigurationStatus();
    if (!status.onboardingReady) {
      throw new AppError(
        503,
        'META_NOT_CONFIGURED',
        'Meta WhatsApp Embedded Signup is not yet configured on the server.',
      );
    }

    const search = new URLSearchParams({
      client_id: this.envConfig.META_APP_ID.trim(),
      client_secret: this.envConfig.META_APP_SECRET.trim(),
      code: params.code,
    });

    const effectiveRedirectUri = params.redirectUri || this.envConfig.META_REDIRECT_URI?.trim();
    if (effectiveRedirectUri) {
      search.set('redirect_uri', effectiveRedirectUri);
    }

    const response = await fetch(`${this.graphBaseUrl}/oauth/access_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: search.toString(),
    });

    const bodyText = await response.text();
    if (!response.ok) {
      const graphErr = parseGraphError(bodyText);
      if (graphErr?.code === 100 && graphErr?.error_subcode === 36008) {
        throw new AppError(
          400,
          'META_CODE_INVALID_OR_EXPIRED',
          'Meta authorization code is invalid, expired, or has already been used.',
        );
      }
      if (graphErr?.code === 190) {
        throw new AppError(
          401,
          'META_AUTHORIZATION_REVOKED',
          'Meta authorization was revoked or expired before token exchange.',
        );
      }
      throw new AppError(
        502,
        'META_TOKEN_EXCHANGE_FAILED',
        graphErr?.message || `Meta authorization code exchange failed (${response.status}).`,
      );
    }

    const parsed = JSON.parse(bodyText) as {
      access_token?: string;
      token_type?: string;
      expires_in?: number;
    };

    if (!parsed.access_token) {
      throw new AppError(
        502,
        'META_TOKEN_MISSING',
        'Meta Graph API did not return an access token.',
      );
    }

    return {
      accessToken: parsed.access_token,
      tokenType: parsed.token_type || 'bearer',
      expiresInSeconds: typeof parsed.expires_in === 'number' ? parsed.expires_in : undefined,
    };
  }

  async fetchWabaAndAssets(params: {
    wabaId: string;
    phoneNumberId?: string;
    accessToken: string;
  }): Promise<MetaWabaAssetsResult> {
    const wabaUrl = `${this.graphBaseUrl}/${encodeURIComponent(params.wabaId)}?fields=id,name,currency,timezone_id,owner_business_info,account_review_status,business_verification_status,subscribed_apps`;
    const wabaRes = await fetch(wabaUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${params.accessToken}` },
    });

    const wabaText = await wabaRes.text();
    if (!wabaRes.ok) {
      const graphErr = parseGraphError(wabaText);
      if (wabaRes.status === 401 || graphErr?.code === 190) {
        throw new AppError(
          401,
          'META_TOKEN_INVALID',
          'Access token is not valid for the requested WhatsApp Business Account.',
        );
      }
      if (wabaRes.status === 403 || graphErr?.code === 10 || graphErr?.code === 200) {
        throw new AppError(
          403,
          'META_ASSET_NOT_AUTHORIZED',
          'The WhatsApp Business Account was not authorized for this Meta App.',
        );
      }
      throw new AppError(
        502,
        'META_WABA_FETCH_FAILED',
        graphErr?.message || `Failed to verify WABA details with Meta (${wabaRes.status}).`,
      );
    }

    const wabaData = JSON.parse(wabaText) as {
      id?: string;
      name?: string;
      owner_business_info?: { id?: string; name?: string };
      account_review_status?: string;
      business_verification_status?: string;
      subscribed_apps?: { data?: Array<{ whatsapp_business_api_data?: { id?: string }; id?: string }> };
    };

    if (!wabaData.id || wabaData.id !== params.wabaId) {
      throw new AppError(
        403,
        'META_WABA_MISMATCH',
        'Verified WABA ID returned by Meta does not match the onboarding session.',
      );
    }

    const phonesUrl = `${this.graphBaseUrl}/${encodeURIComponent(params.wabaId)}/phone_numbers?fields=id,display_phone_number,verified_name,quality_rating,code_verification_status,status`;
    const phonesRes = await fetch(phonesUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${params.accessToken}` },
    });

    const phonesText = await phonesRes.text();
    if (!phonesRes.ok) {
      const graphErr = parseGraphError(phonesText);
      throw new AppError(
        502,
        'META_PHONES_FETCH_FAILED',
        graphErr?.message || `Failed to fetch WABA phone numbers (${phonesRes.status}).`,
      );
    }

    const phonesJson = JSON.parse(phonesText) as {
      data?: Array<{
        id: string;
        display_phone_number?: string;
        verified_name?: string;
        quality_rating?: string;
        code_verification_status?: string;
        status?: string;
      }>;
    };

    const phoneNumbers: MetaPhoneAsset[] = (phonesJson.data ?? []).map((p) => {
      const mapped = mapPhoneStatus(p.code_verification_status, p.status);
      return {
        phoneNumberId: p.id,
        displayPhoneNumber: p.display_phone_number || 'Pending number',
        verifiedName: p.verified_name || wabaData.name || 'WhatsApp Business',
        qualityRating: p.quality_rating ?? null,
        codeVerificationStatus: p.code_verification_status ?? null,
        status: mapped.status,
        registrationStatus: mapped.registrationStatus,
        pinRequired: mapped.pinRequired,
      };
    });

    // If Embedded Signup reported a specific phoneNumberId that wasn't in the first page, query directly
    if (
      params.phoneNumberId &&
      !phoneNumbers.some((p) => p.phoneNumberId === params.phoneNumberId)
    ) {
      const singlePhoneRes = await fetch(
        `${this.graphBaseUrl}/${encodeURIComponent(params.phoneNumberId)}?fields=id,display_phone_number,verified_name,quality_rating,code_verification_status,status`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${params.accessToken}` },
        },
      );
      if (singlePhoneRes.ok) {
        const single = (await singlePhoneRes.json()) as {
          id?: string;
          display_phone_number?: string;
          verified_name?: string;
          quality_rating?: string;
          code_verification_status?: string;
          status?: string;
        };
        if (single.id) {
          const mapped = mapPhoneStatus(single.code_verification_status, single.status);
          phoneNumbers.push({
            phoneNumberId: single.id,
            displayPhoneNumber: single.display_phone_number || 'Pending number',
            verifiedName: single.verified_name || wabaData.name || 'WhatsApp Business',
            qualityRating: single.quality_rating ?? null,
            codeVerificationStatus: single.code_verification_status ?? null,
            status: mapped.status,
            registrationStatus: mapped.registrationStatus,
            pinRequired: mapped.pinRequired,
          });
        }
      }
    }

    const appId = this.envConfig.META_APP_ID.trim();
    const subscribedApps = wabaData.subscribed_apps?.data ?? [];
    const subscribedToApp = subscribedApps.some(
      (entry) =>
        entry.whatsapp_business_api_data?.id === appId || entry.id === appId,
    );

    return {
      wabaId: wabaData.id,
      displayName: wabaData.name || wabaData.owner_business_info?.name || `WABA ${wabaData.id}`,
      businessPortfolioId: wabaData.owner_business_info?.id ?? null,
      accountReviewStatus: wabaData.account_review_status ?? null,
      businessVerificationStatus: wabaData.business_verification_status ?? null,
      phoneNumbers,
      subscribedToApp,
    };
  }

  async resolveWabaIdForPhoneNumber(
    phoneNumberId: string,
    accessToken: string,
  ): Promise<string> {
    const candidateWabaIds = new Set<string>();

    // The Graph API has no field that maps a Phone Number ID back to its WABA,
    // so discover candidate WABAs from the token itself.
    const appId = this.envConfig.META_APP_ID?.trim();
    const appSecret = this.envConfig.META_APP_SECRET?.trim();
    if (appId && appSecret) {
      const debugUrl = `${this.graphBaseUrl}/debug_token?input_token=${encodeURIComponent(
        accessToken,
      )}&access_token=${encodeURIComponent(`${appId}|${appSecret}`)}`;
      const debugRes = await fetch(debugUrl, { method: 'GET' });
      const debugJson = safeJsonParse<{
        data?: { granular_scopes?: Array<{ scope?: string; target_ids?: string[] }> };
        error?: { code?: number; message?: string };
      }>(await debugRes.text());

      if (debugRes.status === 401 || debugJson?.error?.code === 190) {
        throw new AppError(
          401,
          'META_TOKEN_INVALID',
          'The provided access token is invalid, expired, or was revoked.',
        );
      }

      for (const scope of debugJson?.data?.granular_scopes ?? []) {
        if (scope.scope !== 'whatsapp_business_management') continue;
        for (const id of scope.target_ids ?? []) {
          if (id) candidateWabaIds.add(id);
        }
      }
    }

    // Fall back to scanning the business portfolios the token can access.
    if (candidateWabaIds.size === 0) {
      const businesses = await this.fetchGraphCollection<{ id: string }>(
        '/me/businesses?fields=id&limit=50',
        accessToken,
      );
      for (const business of businesses) {
        const owned = await this.fetchGraphCollection<{ id: string }>(
          `/${encodeURIComponent(
            business.id,
          )}/owned_whatsapp_business_accounts?fields=id&limit=50`,
          accessToken,
        );
        for (const waba of owned) {
          if (waba.id) candidateWabaIds.add(waba.id);
        }
      }

      const clientWabas = await this.fetchGraphCollection<{ id: string }>(
        '/me/client_whatsapp_business_accounts?fields=id&limit=50',
        accessToken,
      );
      for (const waba of clientWabas) {
        if (waba.id) candidateWabaIds.add(waba.id);
      }
    }

    // Match the provided Phone Number ID against the candidate WABAs.
    for (const wabaId of candidateWabaIds) {
      const phones = await this.fetchGraphCollection<{ id: string }>(
        `/${encodeURIComponent(wabaId)}/phone_numbers?fields=id&limit=200`,
        accessToken,
      );
      if (phones.some((phone) => phone.id === phoneNumberId)) {
        return wabaId;
      }
    }

    throw new AppError(
      404,
      'META_WABA_NOT_FOUND',
      'Could not auto-detect the WhatsApp Business Account for this Phone Number ID. ' +
        'Please enter the WABA ID manually (Business Manager > Accounts > WhatsApp Business Accounts).',
    );
  }

  private async fetchGraphCollection<T>(path: string, accessToken: string): Promise<T[]> {
    const res = await fetch(`${this.graphBaseUrl}${path}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const json = safeJsonParse<{ data?: T[]; error?: { code?: number; message?: string } }>(
      await res.text(),
    );

    if (!res.ok) {
      if (res.status === 401 || json?.error?.code === 190) {
        throw new AppError(
          401,
          'META_TOKEN_INVALID',
          'The provided access token is invalid, expired, or lacks permission for this WhatsApp Business Account.',
        );
      }
      return [];
    }

    return json?.data ?? [];
  }

  async subscribeAppToWaba(wabaId: string, accessToken: string): Promise<boolean> {
    const res = await fetch(`${this.graphBaseUrl}/${encodeURIComponent(wabaId)}/subscribed_apps`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      const body = await res.text();
      const graphErr = parseGraphError(body);
      throw new AppError(
        502,
        'META_WEBHOOK_SUBSCRIBE_FAILED',
        graphErr?.message || `Failed to subscribe app to WABA webhooks (${res.status}).`,
      );
    }
    const json = (await res.json()) as { success?: boolean };
    return Boolean(json.success);
  }

  async registerPhoneNumber(
    phoneNumberId: string,
    accessToken: string,
    pin: string,
  ): Promise<{ success: boolean }> {
    const res = await fetch(`${this.graphBaseUrl}/${encodeURIComponent(phoneNumberId)}/register`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        pin,
      }),
    });

    const body = await res.text();
    if (!res.ok) {
      const graphErr = parseGraphError(body);
      if (graphErr?.code === 190 || res.status === 401) {
        throw new AppError(
          401,
          'META_TOKEN_EXPIRED',
          'WhatsApp credential expired or revoked. Reconnect WhatsApp to re-authorize.',
        );
      }
      throw new AppError(
        400,
        'META_PHONE_REGISTRATION_FAILED',
        graphErr?.message || `Phone registration failed (${res.status}).`,
      );
    }

    const parsed = JSON.parse(body) as { success?: boolean };
    return { success: Boolean(parsed.success) };
  }

  async validateWabaConnection(
    wabaId: string,
    accessToken: string,
  ): Promise<MetaConnectionValidationResult> {
    try {
      const assets = await this.fetchWabaAndAssets({ wabaId, accessToken });
      const hasPinRequired = assets.phoneNumbers.some((p) => p.pinRequired);
      const status: WhatsAppConnectionStatus = hasPinRequired ? 'action_required' : 'connected';
      return {
        valid: true,
        status,
        displayName: assets.displayName,
        businessPortfolioId: assets.businessPortfolioId,
        phoneNumbers: assets.phoneNumbers,
      };
    } catch (error) {
      if (error instanceof AppError && error.statusCode === 401) {
        return {
          valid: false,
          status: 'expired',
          errorMessage: error.message,
        };
      }
      if (error instanceof AppError && error.statusCode === 403) {
        return {
          valid: false,
          status: 'action_required',
          errorMessage: error.message,
        };
      }
      return {
        valid: false,
        status: 'error',
        errorMessage: error instanceof Error ? error.message : 'Unable to validate Meta connection.',
      };
    }
  }

  /**
   * Fetches the WhatsApp Business profile picture URL for a phone number via the
   * official Cloud API. Note: Meta only exposes the business's own profile picture —
   * customer/contact avatars are not available through the official API.
   */
  async fetchBusinessProfilePictureUrl(
    phoneNumberId: string,
    accessToken: string,
  ): Promise<string | null> {
    try {
      const url = `${this.graphBaseUrl}/${encodeURIComponent(
        phoneNumberId,
      )}/whatsapp_business_profile?fields=profile_picture_url`;
      const res = await fetch(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const json = safeJsonParse<{ data?: Array<{ profile_picture_url?: string }> }>(
        await res.text(),
      );
      if (!res.ok) return null;
      return json?.data?.[0]?.profile_picture_url ?? null;
    } catch {
      return null;
    }
  }

  verifyWebhookChallenge(params: {
    mode?: string;
    verifyToken?: string;
    challenge?: string;
  }): string {
    const expectedToken = this.envConfig.META_WEBHOOK_VERIFY_TOKEN?.trim();
    if (!expectedToken) {
      throw new AppError(
        503,
        'WEBHOOK_NOT_CONFIGURED',
        'Meta webhook verification token is not configured.',
      );
    }

    if (params.mode !== 'subscribe' || !params.verifyToken || !params.challenge) {
      throw new AppError(403, 'WEBHOOK_VERIFICATION_FAILED', 'Invalid webhook challenge parameters');
    }

    const providedHash = crypto.createHash('sha256').update(params.verifyToken).digest();
    const expectedHash = crypto.createHash('sha256').update(expectedToken).digest();
    if (!crypto.timingSafeEqual(providedHash, expectedHash)) {
      throw new AppError(403, 'WEBHOOK_VERIFICATION_FAILED', 'Webhook verify token mismatch');
    }

    return params.challenge;
  }

  verifyWebhookSignature(rawBody: Buffer, signatureHeader?: string): boolean {
    const appSecret = this.envConfig.META_WEBHOOK_APP_SECRET?.trim();
    if (!appSecret || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
      return false;
    }

    const providedHex = signatureHeader.slice('sha256='.length).trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(providedHex)) {
      return false;
    }

    const expectedHex = crypto
      .createHmac('sha256', appSecret)
      .update(rawBody)
      .digest('hex');

    const providedBuf = Buffer.from(providedHex, 'hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (providedBuf.length !== expectedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(providedBuf, expectedBuf);
  }
}

export const Phase1MetaApiService = MetaWhatsAppService;
