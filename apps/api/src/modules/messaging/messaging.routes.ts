import { Router, type RequestHandler } from 'express';
import type { DataStore } from '../../services/datastore.interface.ts';

export function createMessagingRouter(
  store: DataStore,
  requireAuth: RequestHandler,
  requireTenant: RequestHandler,
): Router {
  const router = Router();

  router.get('/usage', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const summary = await store.getMessagingUsageSummary(req.tenant!.id, req.auth!.rawToken);

      res.status(200).json({
        success: true,
        data: summary,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/jobs', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const rawLimit = Number(req.query.limit ?? 30);
      const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.trunc(rawLimit))) : 30;
      const jobs = await store.listMessageProcessingJobs(req.tenant!.id, limit, req.auth!.rawToken);

      res.status(200).json({
        success: true,
        data: { jobs },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
