import { Router, type RequestHandler } from 'express';
import {
  PaginationQuerySchema,
  type DashboardOverviewData,
} from '../../../../../packages/shared/src/index.ts';
import type { DataStore } from '../../services/datastore.interface.ts';

export function createDashboardRouter(
  store: DataStore,
  requireAuth: RequestHandler,
  requireTenant: RequestHandler,
): Router {
  const router = Router();

  router.get('/overview', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const tenant = req.tenant!;
      const token = req.auth!.rawToken;

      const [accounts, membersPage, bots, messagingUsage] = await Promise.all([
        store.listWhatsAppAccounts(tenant.id, token),
        store.listTenantMembers(tenant.id, 1, 1, token),
        store.listAIBots(tenant.id, token),
        store.getMessagingUsageSummary(tenant.id, token),
      ]);

      const connectedAccounts = accounts.filter((acc) => acc.status === 'connected').length;
      const activeBots = bots.filter((b) => b.status === 'active').length;

      const overview: DashboardOverviewData = {
        tenantId: tenant.id,
        whatsappAccounts: accounts.length,
        connectedAccounts,
        activeBots,
        messagesSent: messagingUsage.messagesSent,
        messagesReceived: messagingUsage.messagesReceived,
        connectionStatus: connectedAccounts > 0 ? 'connected' : 'not_connected',
        subscriptionPlan: tenant.subscriptionPlan,
        tenantStatus: tenant.status,
        memberCount: membersPage.pagination.total,
      };

      res.status(200).json({
        success: true,
        data: overview,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/activity', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const parsed = PaginationQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        next(parsed.error);
        return;
      }

      const result = await store.listTenantActivity(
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
