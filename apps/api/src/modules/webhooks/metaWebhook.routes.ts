import crypto from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import type { DataStore } from '../../services/datastore.interface.ts';
import type { MetaApiService } from '../../services/meta.service.ts';
import { AppError, ValidationError } from '../../utils/errors.ts';
import { logStructured } from '../../utils/logger.ts';
import type { WhatsAppWebhookService } from '../whatsapp/services/whatsapp-webhook.service.ts';

declare module 'http' {
  interface IncomingMessage {
    rawBody?: Buffer;
  }
}

const MetaWebhookPayloadSchema = z.object({
  object: z.string(),
  entry: z
    .array(
      z.object({
        id: z.string().min(1).max(128).optional(),
        time: z.number().optional(),
        changes: z
          .array(
            z.object({
              field: z.string().min(1).max(64),
              value: z.record(z.string(), z.unknown()).optional(),
            }),
          )
          .default([]),
      }),
    )
    .default([]),
});

export function createMetaWebhookRouter(
  metaService: MetaApiService,
  webhookService: WhatsAppWebhookService,
  store: DataStore,
): Router {
  const router = Router();

  router.get('/meta/whatsapp', async (req, res, next) => {
    try {
      const mode = typeof req.query['hub.mode'] === 'string' ? req.query['hub.mode'] : undefined;
      const verifyToken =
        typeof req.query['hub.verify_token'] === 'string'
          ? req.query['hub.verify_token']
          : undefined;
      const challenge =
        typeof req.query['hub.challenge'] === 'string' ? req.query['hub.challenge'] : undefined;

      if (mode !== 'subscribe' || !verifyToken || !challenge) {
        next(
          new AppError(403, 'WEBHOOK_VERIFICATION_FAILED', 'Invalid webhook challenge parameters'),
        );
        return;
      }

      let acceptedChallenge: string;
      try {
        acceptedChallenge = metaService.verifyWebhookChallenge({
          mode,
          verifyToken,
          challenge,
        });
      } catch (platformError) {
        // Fall back to a tenant-provided verify token (manual Cloud API connections).
        const tokenHash = crypto.createHash('sha256').update(verifyToken).digest('hex');
        if (await store.hasMatchingWebhookVerifyToken(tokenHash)) {
          acceptedChallenge = challenge;
        } else {
          throw platformError;
        }
      }

      res.status(200).type('text/plain').send(acceptedChallenge);
    } catch (error) {
      next(error);
    }
  });

  router.post('/meta/whatsapp', async (req: Request, res, next) => {
    try {
      const metaConfig = metaService.getConfigurationStatus();
      if (!metaConfig.webhookReady) {
        next(
          new AppError(
            503,
            'WEBHOOK_NOT_CONFIGURED',
            'Meta webhook signature verification is not configured on this server.',
          ),
        );
        return;
      }

      const rawBody =
        req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
      const signatureHeader = req.header('x-hub-signature-256');

      if (!metaService.verifyWebhookSignature(rawBody, signatureHeader)) {
        logStructured('warn', 'Rejected Meta webhook with invalid signature', {
          requestId: req.requestId,
          hasSignature: Boolean(signatureHeader),
        });
        next(new AppError(401, 'INVALID_WEBHOOK_SIGNATURE', 'Invalid Meta webhook signature'));
        return;
      }

      const parsed = MetaWebhookPayloadSchema.safeParse(req.body);
      if (!parsed.success) {
        next(new ValidationError('Malformed WhatsApp webhook payload'));
        return;
      }

      if (parsed.data.object !== 'whatsapp_business_account') {
        res.status(200).json({
          success: true,
          data: { ignored: true, reason: 'Unsupported webhook object type' },
          requestId: req.requestId,
        });
        return;
      }

      const summary = await webhookService.ingestWebhookPayload(parsed.data, req.requestId);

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
