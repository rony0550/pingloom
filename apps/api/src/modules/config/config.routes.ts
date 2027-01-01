import { Router } from 'express';
import type { SafeConfigStatus } from '../../../../../packages/shared/src/index.ts';
import { getCorsAllowlist, type AppEnv } from '../../config/env.ts';
import { isSupabaseAuthConfigured } from '../../config/supabaseAuth.ts';
import type { MetaApiService } from '../../services/meta.service.ts';
import { isEncryptionKeyConfigured } from '../../utils/crypto.ts';

export function createConfigRouter(envConfig: AppEnv, metaService: MetaApiService): Router {
  const router = Router();

  router.get('/status', (req, res) => {
    const metaStatus = metaService.getConfigurationStatus();
    const supabaseConfigured = isSupabaseAuthConfigured();

    const payload: SafeConfigStatus = {
      environment: envConfig.NODE_ENV,
      supabaseConfigured,
      meta: {
        configured: metaStatus.configured,
        onboardingReady: metaStatus.onboardingReady,
        webhookReady: metaStatus.webhookReady,
        graphApiVersion: metaStatus.graphApiVersion,
        missingKeysCount: metaStatus.missingKeysCount,
        embeddedSignupPhaseEnabled: metaStatus.embeddedSignupPhaseEnabled,
      },
      encryptionReady: isEncryptionKeyConfigured(envConfig.CREDENTIAL_ENCRYPTION_KEY),
      corsConfigured: getCorsAllowlist(envConfig).length > 0,
    };

    res.status(200).json({
      success: true,
      data: payload,
      requestId: req.requestId,
    });
  });

  return router;
}
