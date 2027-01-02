import crypto from 'node:crypto';
import { Router, type Request, type RequestHandler } from 'express';
import {
  CreateOnboardingSessionSchema,
  EmbeddedSignupCallbackSchema,
  ManualConnectWhatsAppSchema,
  PaginationQuerySchema,
  RegisterPhoneNumberSchema,
  type ManualConnectGuide,
  type ManualConnectWhatsAppResult,
  type MessagingStatusSummary,
  type WhatsAppStatusSummary,
} from '../../../../../packages/shared/src/index.ts';
import type { AppEnv } from '../../config/env.ts';
import { requireRole } from '../../middleware/tenant.ts';
import { validateBody } from '../../middleware/validate.ts';
import type { DataStore } from '../../services/datastore.interface.ts';
import type { MetaApiService } from '../../services/meta.service.ts';
import { decryptCredential, encryptCredential } from '../../utils/crypto.ts';
import { AppError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.ts';
import { logStructured } from '../../utils/logger.ts';
import type { WhatsAppQueueService } from './services/whatsapp-queue.service.ts';

const ONBOARDING_SESSION_TTL_MS = 15 * 60 * 1000;
const BUSINESS_PROFILE_PICTURE_TTL_MS = 10 * 60 * 1000;
const businessProfilePictureCache = new Map<string, { url: string | null; expiresAt: number }>();

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function timingSafeHashMatch(rawValue: string, expectedSha256Hex: string): boolean {
  const actualBuf = Buffer.from(sha256Hex(rawValue), 'hex');
  const expectedBuf = Buffer.from(expectedSha256Hex, 'hex');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function createWhatsAppRouter(
  store: DataStore,
  metaService: MetaApiService,
  envConfig: AppEnv,
  requireAuth: RequestHandler,
  requireTenant: RequestHandler,
  authRateLimiter: RequestHandler,
  queueService?: WhatsAppQueueService,
): Router {
  const router = Router();

  const buildManualConnectGuide = (req: Request): ManualConnectGuide => {
    const metaStatus = metaService.getConfigurationStatus();
    const configuredBase = (envConfig.APP_URL || envConfig.WEB_URL || '')
      .trim()
      .replace(/\/+$/, '');
    const host = req.get('host');
    const base = configuredBase || (host ? `${req.protocol}://${host}` : '');
    return {
      callbackUrl: `${base}/api/v1/webhooks/meta/whatsapp`,
      graphApiVersion: metaStatus.graphApiVersion,
      encryptionReady: metaStatus.encryptionReady,
      platformVerifyTokenConfigured: Boolean(envConfig.META_WEBHOOK_VERIFY_TOKEN?.trim()),
    };
  };

  // Public Embedded Signup configuration (NON-SECRET fields only)
  router.get('/embedded-signup/config', requireAuth, requireTenant, (req, res) => {
    const publicConfig = metaService.getPublicEmbeddedSignupConfig();
    res.status(200).json({
      success: true,
      data: publicConfig,
      requestId: req.requestId,
    });
  });

  // Start an Embedded Signup v4 session with expiring state & CSRF protection
  router.post(
    '/embedded-signup/session',
    authRateLimiter,
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin'),
    validateBody(CreateOnboardingSessionSchema),
    async (req, res, next) => {
      try {
        const tenant = req.tenant!;
        const auth = req.auth!;
        const metaStatus = metaService.getConfigurationStatus();

        if (!metaStatus.onboardingReady) {
          next(
            new AppError(
              503,
              'META_NOT_CONFIGURED',
              `Meta WhatsApp Embedded Signup cannot start because configuration keys are missing (${metaStatus.missingKeys.join(', ')}).`,
            ),
          );
          return;
        }

        const state = crypto.randomBytes(32).toString('hex');
        const csrfToken = crypto.randomBytes(24).toString('hex');
        const expiresAt = new Date(Date.now() + ONBOARDING_SESSION_TTL_MS).toISOString();

        const session = await store.createOnboardingSession(
          {
            tenantId: tenant.id,
            userId: auth.uid,
            stateHash: sha256Hex(state),
            csrfTokenHash: sha256Hex(csrfToken),
            featureType: req.body.featureType,
            expiresAt,
          },
          auth.rawToken,
        );

        await store.recordActivityEvent(
          tenant.id,
          auth.uid,
          'whatsapp.onboarding.started',
          'Started Meta WhatsApp Embedded Signup v4 session',
          auth.rawToken,
        );

        res.status(201).json({
          success: true,
          data: {
            session,
            state,
            csrfToken,
            config: metaService.getPublicEmbeddedSignupConfig(),
          },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // Process Embedded Signup v4 completion / cancellation / error callback
  router.post(
    '/embedded-signup/callback',
    authRateLimiter,
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin'),
    validateBody(EmbeddedSignupCallbackSchema),
    async (req, res, next) => {
      try {
        const tenant = req.tenant!;
        const auth = req.auth!;
        const body = req.body as {
          sessionId: string;
          state: string;
          csrfToken: string;
          outcome: 'finish' | 'cancel' | 'error';
          code?: string;
          wabaId?: string;
          phoneNumberId?: string;
          businessPortfolioId?: string;
          currentStep?: string;
          errorMessage?: string;
        };

        const session = await store.getOnboardingSession(tenant.id, body.sessionId, auth.rawToken);
        if (!session) {
          next(new NotFoundError('Onboarding session not found for this workspace'));
          return;
        }

        if (session.userId !== auth.uid) {
          next(
            new ForbiddenError(
              'Only the user who initiated this onboarding session may complete it',
              'ONBOARDING_USER_MISMATCH',
            ),
          );
          return;
        }

        if (
          !timingSafeHashMatch(body.state, session.stateHash) ||
          !timingSafeHashMatch(body.csrfToken, session.csrfTokenHash)
        ) {
          if (session.status === 'created' || session.status === 'in_progress') {
            await store.updateOnboardingSession(
              tenant.id,
              session.id,
              {
                status: 'failed',
                failureReason: 'OAuth state or CSRF verification failed',
              },
              auth.rawToken,
            );
          }
          next(
            new AppError(
              400,
              'INVALID_OAUTH_STATE',
              'Invalid OAuth state or CSRF verification token.',
            ),
          );
          return;
        }

        // Idempotent duplicate callback handling
        if (session.status === 'completed') {
          const accounts = await store.listWhatsAppAccounts(tenant.id, auth.rawToken);
          const matchedAccount =
            accounts.find((acc) => acc.wabaId === session.wabaId) ?? accounts[0] ?? null;
          const { stateHash: _s, csrfTokenHash: _c, ...publicSession } = session;

          res.status(200).json({
            success: true,
            data: {
              idempotent: true,
              session: publicSession,
              account: matchedAccount,
            },
            requestId: req.requestId,
          });
          return;
        }

        if (
          session.status === 'cancelled' ||
          session.status === 'expired' ||
          session.status === 'failed'
        ) {
          next(
            new ConflictError(
              `Onboarding session is already ${session.status}. Start a new connection attempt.`,
            ),
          );
          return;
        }

        if (new Date(session.expiresAt).getTime() <= Date.now()) {
          await store.updateOnboardingSession(
            tenant.id,
            session.id,
            {
              status: 'expired',
              failureReason: 'Onboarding session expired before completion',
            },
            auth.rawToken,
          );
          await store.recordActivityEvent(
            tenant.id,
            auth.uid,
            'whatsapp.onboarding.failed',
            'WhatsApp Embedded Signup session expired',
            auth.rawToken,
          );
          next(
            new AppError(
              410,
              'ONBOARDING_SESSION_EXPIRED',
              'Onboarding session has expired. Please start connecting again.',
            ),
          );
          return;
        }

        if (body.outcome === 'cancel') {
          const updatedSession = await store.updateOnboardingSession(
            tenant.id,
            session.id,
            {
              status: 'cancelled',
              currentStep: body.currentStep ?? 'USER_CANCELLED',
              failureReason: body.currentStep
                ? `Cancelled by user during step: ${body.currentStep}`
                : 'Cancelled by user before completion',
            },
            auth.rawToken,
          );

          await store.recordActivityEvent(
            tenant.id,
            auth.uid,
            'whatsapp.onboarding.failed',
            `WhatsApp onboarding cancelled (${body.currentStep || 'popup closed'})`,
            auth.rawToken,
          );

          res.status(200).json({
            success: true,
            data: {
              idempotent: false,
              session: updatedSession,
              account: null,
            },
            requestId: req.requestId,
          });
          return;
        }

        if (body.outcome === 'error') {
          const updatedSession = await store.updateOnboardingSession(
            tenant.id,
            session.id,
            {
              status: 'failed',
              currentStep: body.currentStep ?? null,
              failureReason: body.errorMessage || 'Meta Embedded Signup reported an error',
            },
            auth.rawToken,
          );

          await store.recordActivityEvent(
            tenant.id,
            auth.uid,
            'whatsapp.onboarding.failed',
            `WhatsApp connection error: ${(body.errorMessage || 'Unknown Meta error').slice(0, 140)}`,
            auth.rawToken,
          );

          res.status(200).json({
            success: true,
            data: {
              idempotent: false,
              session: updatedSession,
              account: null,
            },
            requestId: req.requestId,
          });
          return;
        }

        // Outcome === 'finish' -> Require both Meta auth code and verified WABA ID
        if (!body.code || !body.wabaId) {
          await store.updateOnboardingSession(
            tenant.id,
            session.id,
            {
              status: 'failed',
              failureReason: 'Incomplete Embedded Signup response (missing authorization code or WABA ID)',
            },
            auth.rawToken,
          );
          await store.recordActivityEvent(
            tenant.id,
            auth.uid,
            'whatsapp.onboarding.failed',
            'WhatsApp onboarding failed: incomplete Meta signup response',
            auth.rawToken,
          );
          next(
            new AppError(
              400,
              'INCOMPLETE_SIGNUP',
              'Meta Embedded Signup completed without an authorization code or WABA ID.',
            ),
          );
          return;
        }

        try {
          const tokenResult = await metaService.exchangeAuthorizationCode({
            code: body.code,
          });

          const assets = await metaService.fetchWabaAndAssets({
            wabaId: body.wabaId,
            phoneNumberId: body.phoneNumberId,
            accessToken: tokenResult.accessToken,
          });

          let subscribedToApp = assets.subscribedToApp;
          if (!subscribedToApp) {
            subscribedToApp = await metaService.subscribeAppToWaba(
              assets.wabaId,
              tokenResult.accessToken,
            );
          }

          const encrypted = encryptCredential(
            tokenResult.accessToken,
            envConfig.CREDENTIAL_ENCRYPTION_KEY,
          );
          const tokenExpiresAt = tokenResult.expiresInSeconds
            ? new Date(Date.now() + tokenResult.expiresInSeconds * 1000).toISOString()
            : null;

          const hasPinRequired = assets.phoneNumbers.some((p) => p.pinRequired);
          const accountStatus = !subscribedToApp
            ? 'error'
            : hasPinRequired
              ? 'action_required'
              : 'connected';

          const nowIso = new Date().toISOString();
          const savedAccount = await store.upsertWhatsAppConnection(
            {
              tenantId: tenant.id,
              wabaId: assets.wabaId,
              businessPortfolioId: assets.businessPortfolioId || body.businessPortfolioId || null,
              displayName: assets.displayName,
              status: accountStatus,
              connectedAt: nowIso,
              errorMessage: hasPinRequired
                ? 'Phone number requires two-step verification PIN registration on Cloud API.'
                : null,
              phoneNumbers: assets.phoneNumbers,
              encryptedCredential: {
                encryptedAccessToken: encrypted.ciphertext,
                encryptionIv: encrypted.iv,
                encryptionAuthTag: encrypted.authTag,
                encryptionAlgorithm: encrypted.algorithm,
                encryptionKeyVersion: 'v1',
                tokenType: tokenResult.tokenType,
                tokenExpiresAt,
              },
            },
            auth.rawToken,
          );

          const updatedSession = await store.updateOnboardingSession(
            tenant.id,
            session.id,
            {
              status: 'completed',
              wabaId: assets.wabaId,
              phoneNumberId: assets.phoneNumbers[0]?.phoneNumberId ?? body.phoneNumberId ?? null,
              businessPortfolioId:
                assets.businessPortfolioId ?? body.businessPortfolioId ?? null,
              completedAt: nowIso,
            },
            auth.rawToken,
          );

          await Promise.all([
            store.recordActivityEvent(
              tenant.id,
              auth.uid,
              'whatsapp.credential.stored',
              `Encrypted WhatsApp credential stored for WABA ${assets.wabaId}`,
              auth.rawToken,
            ),
            store.recordActivityEvent(
              tenant.id,
              auth.uid,
              'whatsapp.onboarding.completed',
              `Connected WhatsApp Business Account "${assets.displayName}" (${assets.wabaId})`,
              auth.rawToken,
            ),
          ]);

          res.status(200).json({
            success: true,
            data: {
              idempotent: false,
              session: updatedSession,
              account: savedAccount,
            },
            requestId: req.requestId,
          });
        } catch (exchangeError) {
          const reason =
            exchangeError instanceof Error
              ? exchangeError.message
              : 'Failed to validate WhatsApp credentials with Meta';

          await store.updateOnboardingSession(
            tenant.id,
            session.id,
            {
              status: 'failed',
              failureReason: reason.slice(0, 400),
            },
            auth.rawToken,
          );
          await store.recordActivityEvent(
            tenant.id,
            auth.uid,
            'whatsapp.onboarding.failed',
            `WhatsApp onboarding failed: ${reason.slice(0, 150)}`,
            auth.rawToken,
          );
          logStructured('warn', 'Meta Embedded Signup callback failed', {
            requestId: req.requestId,
            tenantId: tenant.id,
            sessionId: session.id,
            reason,
          });
          next(exchangeError);
        }
      } catch (error) {
        next(error);
      }
    },
  );

  // Get current onboarding session status
  router.get(
    '/embedded-signup/status/:sessionId',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin'),
    async (req, res, next) => {
      try {
        const tenant = req.tenant!;
        const sessionId = String(req.params.sessionId);
        let session = await store.getOnboardingSession(tenant.id, sessionId, req.auth!.rawToken);
        if (!session) {
          next(new NotFoundError('Onboarding session not found'));
          return;
        }

        if (
          (session.status === 'created' || session.status === 'in_progress') &&
          new Date(session.expiresAt).getTime() <= Date.now()
        ) {
          const expired = await store.updateOnboardingSession(
            tenant.id,
            session.id,
            { status: 'expired', failureReason: 'Onboarding session timed out' },
            req.auth!.rawToken,
          );
          res.status(200).json({
            success: true,
            data: { session: expired },
            requestId: req.requestId,
          });
          return;
        }

        const { stateHash: _s, csrfTokenHash: _c, ...publicSession } = session;
        res.status(200).json({
          success: true,
          data: { session: publicSession },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // Manual Cloud API connection guide (callback URL + readiness)
  router.get(
    '/manual-connect/guide',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin'),
    (req, res) => {
      res.status(200).json({
        success: true,
        data: buildManualConnectGuide(req),
        requestId: req.requestId,
      });
    },
  );

  // Connect a WABA manually by pasting Meta Phone Number ID + access token
  router.post(
    '/manual-connect',
    authRateLimiter,
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin'),
    validateBody(ManualConnectWhatsAppSchema),
    async (req, res, next) => {
      try {
        const tenant = req.tenant!;
        const auth = req.auth!;
        const body = req.body as {
          phoneNumberId: string;
          accessToken: string;
          wabaId?: string;
          webhookVerifyToken?: string;
        };

        const metaStatus = metaService.getConfigurationStatus();
        if (!metaStatus.encryptionReady) {
          next(
            new AppError(
              503,
              'ENCRYPTION_NOT_CONFIGURED',
              'CREDENTIAL_ENCRYPTION_KEY must be configured before connecting WhatsApp manually.',
            ),
          );
          return;
        }

        const wabaId =
          body.wabaId?.trim() ||
          (await metaService.resolveWabaIdForPhoneNumber(body.phoneNumberId, body.accessToken));

        const assets = await metaService.fetchWabaAndAssets({
          wabaId,
          phoneNumberId: body.phoneNumberId,
          accessToken: body.accessToken,
        });

        let subscribedToApp = assets.subscribedToApp;
        if (!subscribedToApp) {
          subscribedToApp = await metaService.subscribeAppToWaba(assets.wabaId, body.accessToken);
        }

        const encrypted = encryptCredential(
          body.accessToken,
          envConfig.CREDENTIAL_ENCRYPTION_KEY,
        );

        const hasPinRequired = assets.phoneNumbers.some((p) => p.pinRequired);
        const accountStatus = !subscribedToApp
          ? 'error'
          : hasPinRequired
            ? 'action_required'
            : 'connected';

        const webhookVerifyTokenHash = body.webhookVerifyToken
          ? sha256Hex(body.webhookVerifyToken)
          : undefined;

        const nowIso = new Date().toISOString();
        const savedAccount = await store.upsertWhatsAppConnection(
          {
            tenantId: tenant.id,
            wabaId: assets.wabaId,
            businessPortfolioId: assets.businessPortfolioId,
            displayName: assets.displayName,
            status: accountStatus,
            connectionSource: 'manual',
            webhookVerifyTokenHash,
            connectedAt: nowIso,
            errorMessage: hasPinRequired
              ? 'Phone number requires two-step verification PIN registration on Cloud API.'
              : null,
            phoneNumbers: assets.phoneNumbers,
            encryptedCredential: {
              encryptedAccessToken: encrypted.ciphertext,
              encryptionIv: encrypted.iv,
              encryptionAuthTag: encrypted.authTag,
              encryptionAlgorithm: encrypted.algorithm,
              encryptionKeyVersion: 'v1',
              tokenType: 'bearer',
              tokenExpiresAt: null,
            },
          },
          auth.rawToken,
        );

        await Promise.all([
          store.recordActivityEvent(
            tenant.id,
            auth.uid,
            'whatsapp.credential.stored',
            `Encrypted manual WhatsApp credential stored for WABA ${assets.wabaId}`,
            auth.rawToken,
          ),
          store.recordActivityEvent(
            tenant.id,
            auth.uid,
            'whatsapp.onboarding.completed',
            `Connected WhatsApp Business Account "${assets.displayName}" (${assets.wabaId}) via manual Cloud API`,
            auth.rawToken,
          ),
        ]);

        const result: ManualConnectWhatsAppResult = {
          account: savedAccount,
          webhookVerifyTokenSet:
            Boolean(webhookVerifyTokenHash) || Boolean(savedAccount.webhookVerifyTokenSet),
          guide: buildManualConnectGuide(req),
        };

        res.status(201).json({
          success: true,
          data: result,
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // List current tenant's WhatsApp Business Accounts
  router.get('/accounts', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const tenant = req.tenant!;
      const accounts = await store.listWhatsAppAccounts(tenant.id, req.auth!.rawToken);

      res.status(200).json({
        success: true,
        data: {
          tenantId: tenant.id,
          accounts,
        },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  // Get single authorized WhatsApp account + phone numbers + recent webhook events
  router.get('/accounts/:accountId', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const tenant = req.tenant!;
      const accountId = String(req.params.accountId);
      const token = req.auth!.rawToken;

      const account = await store.getWhatsAppAccountById(tenant.id, accountId, token);
      if (!account || account.tenantId !== tenant.id) {
        next(new NotFoundError('WhatsApp account not found in this workspace'));
        return;
      }

      const [phoneNumbers, webhookEvents] = await Promise.all([
        store.listWhatsAppPhoneNumbers(tenant.id, accountId, token),
        store.listTenantWebhookEvents(tenant.id, accountId, 1, 10, token),
      ]);

      res.status(200).json({
        success: true,
        data: {
          account,
          phoneNumbers,
          recentWebhookEvents: webhookEvents.items,
        },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  // List phone numbers associated with an authorized WhatsApp account
  router.get(
    '/accounts/:accountId/phone-numbers',
    requireAuth,
    requireTenant,
    async (req, res, next) => {
      try {
        const tenant = req.tenant!;
        const accountId = String(req.params.accountId);
        const token = req.auth!.rawToken;

        const account = await store.getWhatsAppAccountById(tenant.id, accountId, token);
        if (!account || account.tenantId !== tenant.id) {
          next(new NotFoundError('WhatsApp account not found in this workspace'));
          return;
        }

        const phoneNumbers = await store.listWhatsAppPhoneNumbers(tenant.id, accountId, token);
        res.status(200).json({
          success: true,
          data: {
            accountId,
            phoneNumbers,
          },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // Validate saved connection & encrypted credentials against Meta Graph API
  router.post(
    '/accounts/:accountId/validate',
    authRateLimiter,
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin'),
    async (req, res, next) => {
      try {
        const tenant = req.tenant!;
        const accountId = String(req.params.accountId);
        const token = req.auth!.rawToken;

        const account = await store.getWhatsAppAccountById(tenant.id, accountId, token);
        if (!account || account.tenantId !== tenant.id) {
          next(new NotFoundError('WhatsApp account not found in this workspace'));
          return;
        }

        const cred = await store.getEncryptedWhatsAppCredential(tenant.id, accountId, token);
        if (!cred || cred.revokedAt) {
          const updated = await store.updateWhatsAppValidationState(
            {
              tenantId: tenant.id,
              accountId,
              status: 'disconnected',
              lastValidatedAt: new Date().toISOString(),
              errorMessage: 'WhatsApp credentials have been revoked or removed.',
            },
            token,
          );
          res.status(200).json({
            success: true,
            data: { valid: false, account: updated },
            requestId: req.requestId,
          });
          return;
        }

        const plaintextToken = decryptCredential(
          {
            ciphertext: cred.encryptedAccessToken,
            iv: cred.encryptionIv,
            authTag: cred.encryptionAuthTag,
            algorithm: cred.encryptionAlgorithm,
          },
          envConfig.CREDENTIAL_ENCRYPTION_KEY,
        );

        const validation = await metaService.validateWabaConnection(account.wabaId, plaintextToken);
        const updatedAccount = await store.updateWhatsAppValidationState(
          {
            tenantId: tenant.id,
            accountId,
            status: validation.status,
            displayName: validation.displayName,
            businessPortfolioId: validation.businessPortfolioId,
            lastValidatedAt: new Date().toISOString(),
            errorMessage: validation.errorMessage ?? null,
            phoneNumbers: validation.phoneNumbers,
          },
          token,
        );

        await store.recordActivityEvent(
          tenant.id,
          req.auth!.uid,
          'whatsapp.account.validated',
          `Validated WhatsApp connection (${updatedAccount.wabaId}): ${updatedAccount.status}`,
          token,
        );

        res.status(200).json({
          success: true,
          data: {
            valid: validation.valid,
            account: updatedAccount,
          },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // Fetch the business's own WhatsApp profile picture (official Cloud API).
  router.get(
    '/accounts/:accountId/profile-picture',
    requireAuth,
    requireTenant,
    async (req, res, next) => {
      try {
        const tenant = req.tenant!;
        const accountId = String(req.params.accountId);
        const token = req.auth!.rawToken;

        const cached = businessProfilePictureCache.get(accountId);
        if (cached && cached.expiresAt > Date.now()) {
          res.status(200).json({
            success: true,
            data: { profilePictureUrl: cached.url },
            requestId: req.requestId,
          });
          return;
        }

        const account = await store.getWhatsAppAccountById(tenant.id, accountId, token);
        if (!account || account.tenantId !== tenant.id) {
          next(new NotFoundError('WhatsApp account not found in this workspace'));
          return;
        }

        const cred = await store.getEncryptedWhatsAppCredential(tenant.id, accountId, token);
        if (!cred || cred.revokedAt) {
          res.status(200).json({
            success: true,
            data: { profilePictureUrl: null },
            requestId: req.requestId,
          });
          return;
        }

        let phoneNumberId = account.phoneNumberId ?? null;
        if (!phoneNumberId) {
          const phoneNumbers = await store.listWhatsAppPhoneNumbers(tenant.id, accountId, token);
          phoneNumberId = phoneNumbers[0]?.phoneNumberId ?? null;
        }

        let profilePictureUrl: string | null = null;
        if (phoneNumberId) {
          const plaintextToken = decryptCredential(
            {
              ciphertext: cred.encryptedAccessToken,
              iv: cred.encryptionIv,
              authTag: cred.encryptionAuthTag,
              algorithm: cred.encryptionAlgorithm,
            },
            envConfig.CREDENTIAL_ENCRYPTION_KEY,
          );
          profilePictureUrl = await metaService.fetchBusinessProfilePictureUrl(
            phoneNumberId,
            plaintextToken,
          );
        }

        businessProfilePictureCache.set(accountId, {
          url: profilePictureUrl,
          expiresAt: Date.now() + BUSINESS_PROFILE_PICTURE_TTL_MS,
        });

        res.status(200).json({
          success: true,
          data: { profilePictureUrl },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // Register Cloud API phone number when Meta requires a 6-digit 2FA PIN
  router.post(
    '/accounts/:accountId/phone-numbers/:phoneNumberId/register',
    authRateLimiter,
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin'),
    validateBody(RegisterPhoneNumberSchema),
    async (req, res, next) => {
      try {
        const tenant = req.tenant!;
        const accountId = String(req.params.accountId);
        const phoneNumberId = String(req.params.phoneNumberId);
        const token = req.auth!.rawToken;
        const { pin } = req.body as { pin: string };

        const account = await store.getWhatsAppAccountById(tenant.id, accountId, token);
        if (!account || account.tenantId !== tenant.id) {
          next(new NotFoundError('WhatsApp account not found in this workspace'));
          return;
        }

        const phones = await store.listWhatsAppPhoneNumbers(tenant.id, accountId, token);
        const targetPhone = phones.find((p) => p.phoneNumberId === phoneNumberId);
        if (!targetPhone) {
          next(new NotFoundError('Phone number does not belong to this WhatsApp account'));
          return;
        }

        const cred = await store.getEncryptedWhatsAppCredential(tenant.id, accountId, token);
        if (!cred || cred.revokedAt) {
          next(
            new AppError(
              400,
              'CREDENTIAL_REVOKED',
              'Cannot register phone number because this WhatsApp account credential is revoked.',
            ),
          );
          return;
        }

        const plaintextToken = decryptCredential(
          {
            ciphertext: cred.encryptedAccessToken,
            iv: cred.encryptionIv,
            authTag: cred.encryptionAuthTag,
            algorithm: cred.encryptionAlgorithm,
          },
          envConfig.CREDENTIAL_ENCRYPTION_KEY,
        );

        await metaService.registerPhoneNumber(phoneNumberId, plaintextToken, pin);
        const updatedPhone = await store.updatePhoneRegistrationState(
          {
            tenantId: tenant.id,
            accountId,
            phoneNumberId,
            status: 'verified',
            registrationStatus: 'registered',
            pinRequired: false,
            lastRegisteredAt: new Date().toISOString(),
          },
          token,
        );

        // Log registration event WITHOUT ever including the PIN
        await store.recordActivityEvent(
          tenant.id,
          req.auth!.uid,
          'whatsapp.phone.registered',
          `Registered Cloud API phone number ${updatedPhone.displayPhoneNumber}`,
          token,
        );

        res.status(200).json({
          success: true,
          data: { phoneNumber: updatedPhone },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // Safely disconnect WhatsApp account and revoke encrypted credentials
  router.delete(
    '/accounts/:accountId',
    authRateLimiter,
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin'),
    async (req, res, next) => {
      try {
        const tenant = req.tenant!;
        const accountId = String(req.params.accountId);
        const token = req.auth!.rawToken;

        const existing = await store.getWhatsAppAccountById(tenant.id, accountId, token);
        if (!existing || existing.tenantId !== tenant.id) {
          next(new NotFoundError('WhatsApp account not found in this workspace'));
          return;
        }

        const disconnected = await store.disconnectWhatsAppAccount(tenant.id, accountId, token);
        await Promise.all([
          store.recordActivityEvent(
            tenant.id,
            req.auth!.uid,
            'whatsapp.credential.revoked',
            `Revoked stored credential for WABA ${disconnected.wabaId}`,
            token,
          ),
          store.recordActivityEvent(
            tenant.id,
            req.auth!.uid,
            'whatsapp.account.disconnected',
            `Disconnected WhatsApp Business Account "${disconnected.displayName}"`,
            token,
          ),
        ]);

        res.status(200).json({
          success: true,
          data: { account: disconnected },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // Paginated tenant-scoped webhook events (for account & diagnostics inspection)
  router.get('/webhook-events', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const parsed = PaginationQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        next(parsed.error);
        return;
      }
      const accountId =
        typeof req.query.accountId === 'string' && req.query.accountId.trim()
          ? req.query.accountId.trim()
          : undefined;

      const result = await store.listTenantWebhookEvents(
        req.tenant!.id,
        accountId,
        parsed.data.page,
        parsed.data.limit,
        req.auth!.rawToken,
      );

      res.status(200).json({
        success: true,
        data: result,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  // Workspace WhatsApp connection summary
  router.get('/status', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const tenant = req.tenant!;
      const token = req.auth!.rawToken;
      const [accounts, bots, messagingUsage] = await Promise.all([
        store.listWhatsAppAccounts(tenant.id, token),
        store.listAIBots(tenant.id, token),
        store.getMessagingUsageSummary(tenant.id, token),
      ]);
      const connectedAccounts = accounts.filter((acc) => acc.status === 'connected').length;
      const actionRequiredAccounts = accounts.filter(
        (acc) => acc.status === 'action_required',
      ).length;
      const expiredAccounts = accounts.filter((acc) => acc.status === 'expired').length;
      const metaStatus = metaService.getConfigurationStatus();

      let connectionStatus: WhatsAppStatusSummary['connectionStatus'] = 'not_connected';
      if (connectedAccounts > 0) {
        connectionStatus = 'connected';
      } else if (actionRequiredAccounts > 0) {
        connectionStatus = 'action_required';
      } else if (expiredAccounts > 0) {
        connectionStatus = 'expired';
      } else if (accounts.some((acc) => acc.status === 'disconnected')) {
        connectionStatus = 'disconnected';
      }

      const summary: WhatsAppStatusSummary = {
        tenantId: tenant.id,
        totalAccounts: accounts.length,
        connectedAccounts,
        activeBots: bots.filter((b) => b.status === 'active').length,
        messagesSent: messagingUsage.messagesSent,
        messagesReceived: messagingUsage.messagesReceived,
        connectionStatus,
        embeddedSignupPhaseEnabled: metaStatus.embeddedSignupPhaseEnabled,
        onboardingReady: metaStatus.onboardingReady,
      };

      res.status(200).json({
        success: true,
        data: summary,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  // Live messaging engine, queue, and operational health summary
  router.get('/messaging/status', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const tenant = req.tenant!;
      const token = req.auth!.rawToken;
      const [accounts, bots, conversationsPage, jobs] = await Promise.all([
        store.listWhatsAppAccounts(tenant.id, token),
        store.listAIBots(tenant.id, token),
        store.listConversations(tenant.id, { page: 1, limit: 100, status: 'open' }, token),
        store.listMessageProcessingJobs(tenant.id, 50, token),
      ]);

      const queueInfo = queueService?.getStatus() ?? {
        queueBackend: envConfig.REDIS_URL?.trim()
          ? ('bullmq_redis' as const)
          : ('in_process_async_fallback' as const),
        redisConfigured: Boolean(envConfig.REDIS_URL?.trim()),
      };

      const summary: MessagingStatusSummary = {
        tenantId: tenant.id,
        queueBackend: queueInfo.queueBackend,
        redisConfigured: queueInfo.redisConfigured,
        metaCloudApiVersion: envConfig.META_GRAPH_API_VERSION,
        connectedAccounts: accounts.filter((acc) => acc.status === 'connected').length,
        activeBots: bots.filter((b) => b.status === 'active').length,
        openConversations: conversationsPage.pagination.total,
        humanHandlingConversations: conversationsPage.items.filter(
          (c) => c.handlingMode === 'HUMAN_HANDLING',
        ).length,
        recentFailedJobs: jobs.filter((j) => j.status === 'FAILED').length,
      };

      res.status(200).json({
        success: true,
        data: summary,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
