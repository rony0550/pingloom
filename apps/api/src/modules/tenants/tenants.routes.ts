import { Router, type RequestHandler } from 'express';
import {
  PaginationQuerySchema,
  UpdateTenantSchema,
} from '../../../../../packages/shared/src/index.ts';
import { requireRole } from '../../middleware/tenant.ts';
import { validateBody } from '../../middleware/validate.ts';
import type { DataStore } from '../../services/datastore.interface.ts';

export function createTenantsRouter(
  store: DataStore,
  requireAuth: RequestHandler,
  requireTenant: RequestHandler,
): Router {
  const router = Router();

  router.get('/current', requireAuth, requireTenant, (req, res) => {
    res.status(200).json({
      success: true,
      data: {
        tenant: req.tenant,
        membership: req.tenantMembership,
      },
      requestId: req.requestId,
    });
  });

  router.patch(
    '/current',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin'),
    validateBody(UpdateTenantSchema),
    async (req, res, next) => {
      try {
        const membership = req.tenantMembership!;
        const body = req.body as {
          name: string;
          businessName?: string;
          businessEmail?: string;
          website?: string;
          country?: string;
          timezone?: string;
        };

        const updated = await store.updateTenantSettings(
          req.tenant!.id,
          body,
          req.auth!.rawToken,
        );

        await store.recordActivityEvent(
          req.tenant!.id,
          req.auth!.uid,
          'workspace.updated',
          `Updated business & workspace settings for "${updated.name}"`,
          req.auth!.rawToken,
        );

        res.status(200).json({
          success: true,
          data: {
            tenant: updated,
            membership,
          },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/current/members', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const parsed = PaginationQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        next(parsed.error);
        return;
      }

      const result = await store.listTenantMembers(
        req.tenant!.id,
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

  return router;
}
