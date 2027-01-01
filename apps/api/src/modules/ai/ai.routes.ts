import { Router, type RequestHandler } from 'express';
import { AI_PROVIDER_IDS, type AIProviderId } from '../../../../../packages/shared/src/index.ts';
import type { DataStore } from '../../services/datastore.interface.ts';
import { NotFoundError, ValidationError } from '../../utils/errors.ts';
import type { ModelRegistryService } from './services/model-registry.service.ts';

export function createAiRouter(
  store: DataStore,
  modelRegistry: ModelRegistryService,
  requireAuth: RequestHandler,
  requireTenant: RequestHandler,
): Router {
  const router = Router();

  router.get('/providers', requireAuth, requireTenant, (_req, res) => {
    const providers = modelRegistry.getProviders();
    res.status(200).json({
      success: true,
      data: {
        providers,
      },
      requestId: _req.requestId,
    });
  });

  router.get('/models', requireAuth, requireTenant, (req, res, next) => {
    const rawProvider = typeof req.query.provider === 'string' ? req.query.provider.trim() : '';
    if (rawProvider && !AI_PROVIDER_IDS.includes(rawProvider as AIProviderId)) {
      next(new ValidationError(`Unsupported AI provider filter: ${rawProvider}`));
      return;
    }

    const models = modelRegistry.getAvailableModels(
      rawProvider ? (rawProvider as AIProviderId) : undefined,
    );
    res.status(200).json({
      success: true,
      data: {
        models,
      },
      requestId: req.requestId,
    });
  });

  router.get('/models/*', requireAuth, requireTenant, (req, res, next) => {
    const modelId = decodeURIComponent(req.params[0] || '').trim();
    const rawProvider = typeof req.query.provider === 'string' ? req.query.provider.trim() : '';
    const providerFilter = AI_PROVIDER_IDS.includes(rawProvider as AIProviderId)
      ? (rawProvider as AIProviderId)
      : undefined;

    if (!modelId) {
      next(new ValidationError('Model ID is required'));
      return;
    }

    const model = modelRegistry.getModelById(modelId, providerFilter);
    if (!model) {
      next(new NotFoundError(`AI model "${modelId}" not found`));
      return;
    }

    res.status(200).json({
      success: true,
      data: { model },
      requestId: req.requestId,
    });
  });

  router.get('/usage/summary', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const botId = typeof req.query.botId === 'string' ? req.query.botId.trim() : undefined;
      const summary = await store.getAIBotUsageSummary(req.tenant!.id, botId, req.auth!.rawToken);
      res.status(200).json({
        success: true,
        data: { summary },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
