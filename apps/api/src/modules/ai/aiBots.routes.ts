import { Router, type RequestHandler } from 'express';
import {
  CreateAIBotSchema,
  CreatePhoneAssignmentSchema,
  TestAIBotPlaygroundSchema,
  UpdateAIBotSchema,
  UpdateAIBotSettingsSchema,
} from '../../../../../packages/shared/src/index.ts';
import { requireRole } from '../../middleware/tenant.ts';
import type { DataStore } from '../../services/datastore.interface.ts';
import { AppError, ConflictError, NotFoundError, ValidationError } from '../../utils/errors.ts';
import type { AIResponseService } from './services/ai-response.service.ts';
import type { ModelRegistryService } from './services/model-registry.service.ts';

export function createAiBotsRouter(
  store: DataStore,
  modelRegistry: ModelRegistryService,
  aiResponseService: AIResponseService,
  requireAuth: RequestHandler,
  requireTenant: RequestHandler,
  aiRateLimiter: RequestHandler,
): Router {
  const router = Router();

  router.get('/', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const bots = await store.listAIBots(req.tenant!.id, req.auth!.rawToken);
      const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

      const filtered = bots.filter((bot) => {
        if (statusFilter && statusFilter !== 'all' && bot.status !== statusFilter) {
          return false;
        }
        if (!statusFilter && bot.status === 'archived') {
          return false;
        }
        if (
          search &&
          !bot.name.toLowerCase().includes(search) &&
          !bot.description.toLowerCase().includes(search) &&
          !bot.modelId.toLowerCase().includes(search)
        ) {
          return false;
        }
        return true;
      });

      const nonArchived = bots.filter((b) => b.status !== 'archived');
      res.status(200).json({
        success: true,
        data: {
          bots: filtered,
          stats: {
            total: nonArchived.length,
            active: nonArchived.filter((b) => b.status === 'active').length,
            paused: nonArchived.filter((b) => b.status === 'paused').length,
            draft: nonArchived.filter((b) => b.status === 'draft').length,
            archived: bots.filter((b) => b.status === 'archived').length,
          },
        },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/available-phones', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const tenantId = req.tenant!.id;
      const token = req.auth!.rawToken;
      const [accounts, phones, bots] = await Promise.all([
        store.listWhatsAppAccounts(tenantId, token),
        store.listTenantWhatsAppPhoneNumbers(tenantId, token),
        store.listAIBots(tenantId, token),
      ]);

      const accountById = new Map(accounts.map((a) => [a.id, a]));
      const activeBotByPhoneId = new Map<string, { botId: string; botName: string }>();
      for (const bot of bots) {
        if (bot.status === 'active' && bot.assignedPhoneNumberId) {
          activeBotByPhoneId.set(bot.assignedPhoneNumberId, {
            botId: bot.id,
            botName: bot.name,
          });
        }
      }

      const items = phones.map((phone) => {
        const account = accountById.get(phone.whatsappAccountId);
        const eligible =
          Boolean(account) &&
          account!.status !== 'disconnected' &&
          account!.status !== 'expired' &&
          phone.status !== 'disconnected';
        const activeBot = activeBotByPhoneId.get(phone.id) ?? null;

        return {
          ...phone,
          accountDisplayName: account?.displayName ?? null,
          accountStatus: account?.status ?? 'not_connected',
          eligible,
          activeBotId: activeBot?.botId ?? null,
          activeBotName: activeBot?.botName ?? null,
        };
      });

      res.status(200).json({
        success: true,
        data: { phoneNumbers: items },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    async (req, res, next) => {
      try {
        const parsed = CreateAIBotSchema.safeParse(req.body);
        if (!parsed.success) {
          next(parsed.error);
          return;
        }

        const data = parsed.data;
        if (!modelRegistry.isKnownModelForProvider(data.provider, data.modelId)) {
          next(
            new ValidationError(
              `Model "${data.modelId}" is not supported for provider "${data.provider}".`,
            ),
          );
          return;
        }

        const bot = await store.createAIBot(
          {
            tenantId: req.tenant!.id,
            name: data.name,
            description: data.description,
            botType: data.botType,
            whatsappPhoneNumberId: data.whatsappPhoneNumberId ?? null,
            provider: data.provider,
            modelId: data.modelId,
            systemPrompt: data.systemPrompt,
            language: data.language,
            personality: data.personality,
            temperature: data.temperature,
            maxOutputTokens: data.maxOutputTokens,
            welcomeMessage: data.welcomeMessage,
            fallbackMessage: data.fallbackMessage,
            responseEnabled: data.responseEnabled,
          },
          req.auth!.rawToken,
        );

        await store.recordActivityEvent(
          req.tenant!.id,
          req.auth!.uid,
          'ai_bot.created',
          `Created AI bot "${bot.name}" (${bot.provider}/${bot.modelId})`,
          req.auth!.rawToken,
        );

        res.status(201).json({
          success: true,
          data: { bot },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/:botId', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const tenantId = req.tenant!.id;
      const botId = String(req.params.botId);
      const token = req.auth!.rawToken;

      const bot = await store.getAIBotById(tenantId, botId, token);
      if (!bot) {
        next(new NotFoundError('AI bot not found'));
        return;
      }

      const [settings, assignments, usageSummary, usageHistory] = await Promise.all([
        store.getAIBotSettings(tenantId, botId, token),
        store.listAIBotPhoneAssignments(tenantId, botId, token),
        store.getAIBotUsageSummary(tenantId, botId, token),
        store.listAIBotUsage(tenantId, botId, 20, token),
      ]);

      res.status(200).json({
        success: true,
        data: {
          bot,
          settings,
          assignments,
          usageSummary,
          usageHistory,
        },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    '/:botId',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    async (req, res, next) => {
      try {
        const parsed = UpdateAIBotSchema.safeParse(req.body);
        if (!parsed.success) {
          next(parsed.error);
          return;
        }

        const tenantId = req.tenant!.id;
        const botId = String(req.params.botId);
        const token = req.auth!.rawToken;
        const existing = await store.getAIBotById(tenantId, botId, token);
        if (!existing) {
          next(new NotFoundError('AI bot not found'));
          return;
        }

        const nextProvider = parsed.data.provider ?? existing.provider;
        const nextModelId = parsed.data.modelId ?? existing.modelId;
        if (!modelRegistry.isKnownModelForProvider(nextProvider, nextModelId)) {
          next(
            new ValidationError(
              `Model "${nextModelId}" is not supported for provider "${nextProvider}".`,
            ),
          );
          return;
        }

        const bot = await store.updateAIBot(tenantId, botId, parsed.data, token);
        await store.recordActivityEvent(
          tenantId,
          req.auth!.uid,
          'ai_bot.updated',
          `Updated configuration for AI bot "${bot.name}"`,
          token,
        );

        res.status(200).json({
          success: true,
          data: { bot },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.delete(
    '/:botId',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    async (req, res, next) => {
      try {
        const tenantId = req.tenant!.id;
        const botId = String(req.params.botId);
        const token = req.auth!.rawToken;

        const bot = await store.archiveAIBot(tenantId, botId, token);
        await store.recordActivityEvent(
          tenantId,
          req.auth!.uid,
          'ai_bot.archived',
          `Archived AI bot "${bot.name}"`,
          token,
        );

        res.status(200).json({
          success: true,
          data: { bot },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.delete(
    '/:botId/permanent',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    async (req, res, next) => {
      try {
        const tenantId = req.tenant!.id;
        const botId = String(req.params.botId);
        const token = req.auth!.rawToken;

        const bot = await store.deleteAIBot(tenantId, botId, token);
        await store.recordActivityEvent(
          tenantId,
          req.auth!.uid,
          'ai_bot.deleted',
          `Permanently deleted AI bot "${bot.name}"`,
          token,
        );

        res.status(200).json({
          success: true,
          data: { bot },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/:botId/activate',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    async (req, res, next) => {
      try {
        const tenantId = req.tenant!.id;
        const botId = String(req.params.botId);
        const token = req.auth!.rawToken;

        const existing = await store.getAIBotById(tenantId, botId, token);
        if (!existing) {
          next(new NotFoundError('AI bot not found'));
          return;
        }

        const model = modelRegistry.getModelById(existing.modelId, existing.provider);
        if (!model || model.status !== 'available') {
          next(
            new AppError(
              503,
              'AI_PROVIDER_NOT_CONFIGURED',
              `Cannot activate bot because "${existing.provider}/${existing.modelId}" is not configured on the server.`,
            ),
          );
          return;
        }

        const bot = await store.activateAIBot(tenantId, botId, token);
        await store.recordActivityEvent(
          tenantId,
          req.auth!.uid,
          'ai_bot.activated',
          `Activated AI bot "${bot.name}"`,
          token,
        );

        res.status(200).json({
          success: true,
          data: { bot },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/:botId/pause',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    async (req, res, next) => {
      try {
        const tenantId = req.tenant!.id;
        const botId = String(req.params.botId);
        const token = req.auth!.rawToken;

        const existing = await store.getAIBotById(tenantId, botId, token);
        if (!existing) {
          next(new NotFoundError('AI bot not found'));
          return;
        }
        if (existing.status === 'archived') {
          next(new ConflictError('Archived bots cannot be paused.'));
          return;
        }

        const bot = await store.updateAIBotStatus(tenantId, botId, 'paused', token);
        await store.recordActivityEvent(
          tenantId,
          req.auth!.uid,
          'ai_bot.paused',
          `Paused AI bot "${bot.name}"`,
          token,
        );

        res.status(200).json({
          success: true,
          data: { bot },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/:botId/duplicate',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    async (req, res, next) => {
      try {
        const tenantId = req.tenant!.id;
        const botId = String(req.params.botId);
        const token = req.auth!.rawToken;

        const bot = await store.duplicateAIBot(tenantId, botId, token);
        await store.recordActivityEvent(
          tenantId,
          req.auth!.uid,
          'ai_bot.duplicated',
          `Duplicated AI bot into draft "${bot.name}"`,
          token,
        );

        res.status(201).json({
          success: true,
          data: { bot },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/:botId/settings', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const settings = await store.getAIBotSettings(
        req.tenant!.id,
        String(req.params.botId),
        req.auth!.rawToken,
      );
      res.status(200).json({
        success: true,
        data: { settings },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    '/:botId/settings',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    async (req, res, next) => {
      try {
        const parsed = UpdateAIBotSettingsSchema.safeParse(req.body);
        if (!parsed.success) {
          next(parsed.error);
          return;
        }
        const settings = await store.updateAIBotSettings(
          req.tenant!.id,
          String(req.params.botId),
          parsed.data,
          req.auth!.rawToken,
        );
        res.status(200).json({
          success: true,
          data: { settings },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/:botId/assignments', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const bot = await store.getAIBotById(
        req.tenant!.id,
        String(req.params.botId),
        req.auth!.rawToken,
      );
      if (!bot) {
        next(new NotFoundError('AI bot not found'));
        return;
      }

      const assignments = await store.listAIBotPhoneAssignments(
        req.tenant!.id,
        bot.id,
        req.auth!.rawToken,
      );
      res.status(200).json({
        success: true,
        data: { assignments },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/:botId/assignments',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    async (req, res, next) => {
      try {
        const parsed = CreatePhoneAssignmentSchema.safeParse(req.body);
        if (!parsed.success) {
          next(parsed.error);
          return;
        }

        const assignment = await store.assignBotPhoneNumber(
          req.tenant!.id,
          String(req.params.botId),
          parsed.data.whatsappPhoneNumberId,
          parsed.data.isPrimary,
          req.auth!.rawToken,
        );

        await store.recordActivityEvent(
          req.tenant!.id,
          req.auth!.uid,
          'ai_bot.phone_assigned',
          `Assigned phone number ${assignment.displayPhoneNumber || assignment.whatsappPhoneNumberId} to AI bot`,
          req.auth!.rawToken,
        );

        res.status(201).json({
          success: true,
          data: { assignment },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.delete(
    '/:botId/assignments/:phoneNumberId',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    async (req, res, next) => {
      try {
        await store.unassignBotPhoneNumber(
          req.tenant!.id,
          String(req.params.botId),
          String(req.params.phoneNumberId),
          req.auth!.rawToken,
        );
        await store.recordActivityEvent(
          req.tenant!.id,
          req.auth!.uid,
          'ai_bot.phone_unassigned',
          `Unassigned WhatsApp phone number from AI bot`,
          req.auth!.rawToken,
        );
        res.status(200).json({
          success: true,
          data: { unassigned: true },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/:botId/test',
    aiRateLimiter,
    requireAuth,
    requireTenant,
    async (req, res, next) => {
      try {
        const parsed = TestAIBotPlaygroundSchema.safeParse(req.body);
        if (!parsed.success) {
          next(parsed.error);
          return;
        }

        const result = await aiResponseService.runPlaygroundTest({
          tenantId: req.tenant!.id,
          workspaceName: req.tenant!.businessName || req.tenant!.name,
          botId: String(req.params.botId),
          message: parsed.data.message,
          history: parsed.data.history,
          token: req.auth!.rawToken,
        });

        res.status(200).json({
          success: true,
          data: { result },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/:botId/usage', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const tenantId = req.tenant!.id;
      const botId = String(req.params.botId);
      const token = req.auth!.rawToken;

      const bot = await store.getAIBotById(tenantId, botId, token);
      if (!bot) {
        next(new NotFoundError('AI bot not found'));
        return;
      }

      const [summary, records] = await Promise.all([
        store.getAIBotUsageSummary(tenantId, botId, token),
        store.listAIBotUsage(tenantId, botId, 50, token),
      ]);

      res.status(200).json({
        success: true,
        data: { summary, records },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
