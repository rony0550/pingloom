import crypto from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import {
  AdminAddPlatformAdminSchema,
  AdminUpdatePlatformSettingsSchema,
  AdminUpdateTenantSchema,
  AdminUpdateUserSchema,
  type PlatformAdminRecord,
  type PlatformOverviewSummary,
  type SubscriptionPlan,
  type TenantStatus,
  type UserStatus,
} from '../../../../../packages/shared/src/index.ts';
import type { AppEnv } from '../../config/env.ts';
import { getEnvSuperAdminEmails } from '../../middleware/superAdmin.ts';
import { validateBody } from '../../middleware/validate.ts';
import type { DataStore } from '../../services/datastore.interface.ts';
import { ConflictError, NotFoundError, ValidationError } from '../../utils/errors.ts';

function envAdminDocId(email: string): string {
  const hash = crypto.createHash('sha256').update(email.toLowerCase()).digest('hex').slice(0, 16);
  return `env_${hash}`;
}

function mergePlatformAdmins(
  envConfig: Pick<AppEnv, 'SUPER_ADMIN_EMAILS'>,
  dbAdmins: PlatformAdminRecord[],
): PlatformAdminRecord[] {
  const envEmails = getEnvSuperAdminEmails(envConfig);
  const seen = new Set<string>();
  const merged: PlatformAdminRecord[] = [];

  for (const email of envEmails) {
    const normalized = email.trim().toLowerCase();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    merged.push({
      id: envAdminDocId(normalized),
      email: normalized,
      uid: null,
      source: 'env',
      addedByEmail: 'system',
      createdAt: new Date(0).toISOString(),
    });
  }

  for (const admin of dbAdmins) {
    const normalized = admin.email.trim().toLowerCase();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    merged.push({
      ...admin,
      email: normalized,
      source: 'database',
    });
  }

  return merged;
}

export function createAdminRouter(
  store: DataStore,
  envConfig: Pick<AppEnv, 'SUPER_ADMIN_EMAILS'>,
  requireAuth: RequestHandler,
  requireSuperAdmin: RequestHandler,
): Router {
  const router = Router();

  router.use(requireAuth, requireSuperAdmin);

  router.get('/overview', async (req, res, next) => {
    try {
      const token = req.auth!.rawToken;
      const [tenants, users, dbAdmins, settings, recentAuditLogs] = await Promise.all([
        store.listAllTenantsForAdmin({}, token),
        store.listAllUsersForAdmin({}, token),
        store.listPlatformAdmins(token),
        store.getPlatformSettings(token),
        store.listPlatformAuditLogs(15, token),
      ]);

      const admins = mergePlatformAdmins(envConfig, dbAdmins);
      const planBreakdown: Record<SubscriptionPlan, number> = {
        free: 0,
        pro: 0,
        enterprise: 0,
      };
      let activeTenants = 0;
      let suspendedTenants = 0;

      for (const tenant of tenants) {
        if (tenant.status === 'suspended') {
          suspendedTenants += 1;
        } else {
          activeTenants += 1;
        }
        if (tenant.subscriptionPlan in planBreakdown) {
          planBreakdown[tenant.subscriptionPlan] += 1;
        }
      }

      let activeUsers = 0;
      let suspendedUsers = 0;
      let verifiedUsers = 0;

      for (const user of users) {
        if (user.status === 'suspended') {
          suspendedUsers += 1;
        } else if (user.status === 'active') {
          activeUsers += 1;
        }
        if (user.emailVerified) {
          verifiedUsers += 1;
        }
      }

      const overview: PlatformOverviewSummary = {
        totalTenants: tenants.length,
        activeTenants,
        suspendedTenants,
        totalUsers: users.length,
        activeUsers,
        suspendedUsers,
        verifiedUsers,
        planBreakdown,
        platformAdminsCount: admins.length,
        settings,
        recentAuditLogs,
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

  router.get('/tenants', async (req, res, next) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status.trim() : undefined;
      const plan = typeof req.query.plan === 'string' ? req.query.plan.trim() : undefined;

      const tenants = await store.listAllTenantsForAdmin(
        {
          search: search || undefined,
          status: status && status !== 'all' ? status : undefined,
          plan: plan && plan !== 'all' ? plan : undefined,
        },
        req.auth!.rawToken,
      );

      res.status(200).json({
        success: true,
        data: { items: tenants, total: tenants.length },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    '/tenants/:tenantId',
    validateBody(AdminUpdateTenantSchema),
    async (req, res, next) => {
      try {
        const auth = req.auth!;
        const tenantId = req.params.tenantId?.trim() || '';
        const body = req.body as {
          status?: TenantStatus;
          subscriptionPlan?: SubscriptionPlan;
          reason?: string;
        };

        if (!tenantId) {
          next(new ValidationError('Tenant ID is required'));
          return;
        }

        if (!body.status && !body.subscriptionPlan) {
          next(new ValidationError('Provide at least one field to update (status or subscriptionPlan)'));
          return;
        }

        const updated = await store.adminUpdateTenant(
          tenantId,
          {
            status: body.status,
            subscriptionPlan: body.subscriptionPlan,
          },
          auth.rawToken,
        );

        const parts: string[] = [];
        if (body.status) parts.push(`status=${body.status}`);
        if (body.subscriptionPlan) parts.push(`plan=${body.subscriptionPlan}`);
        if (body.reason) parts.push(`reason: ${body.reason}`);
        const summary = `Updated workspace "${updated.name}" (${parts.join(', ')})`.slice(0, 295);

        await store.recordPlatformAuditLog(
          {
            actorUid: auth.uid,
            actorEmail: auth.email,
            action: body.status === 'suspended' ? 'tenant.suspended' : 'tenant.updated',
            targetType: 'tenant',
            targetId: updated.id,
            summary,
          },
          auth.rawToken,
        );

        res.status(200).json({
          success: true,
          data: { tenant: updated },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/users', async (req, res, next) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status.trim() : undefined;

      const users = await store.listAllUsersForAdmin(
        {
          search: search || undefined,
          status: status && status !== 'all' ? status : undefined,
        },
        req.auth!.rawToken,
      );

      res.status(200).json({
        success: true,
        data: { items: users, total: users.length },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    '/users/:userId',
    validateBody(AdminUpdateUserSchema),
    async (req, res, next) => {
      try {
        const auth = req.auth!;
        const userId = req.params.userId?.trim() || '';
        const body = req.body as {
          status?: UserStatus;
          reason?: string;
        };

        if (!userId) {
          next(new ValidationError('User ID is required'));
          return;
        }

        if (!body.status) {
          next(new ValidationError('Provide a user status to update'));
          return;
        }

        if (userId === auth.uid && body.status === 'suspended') {
          next(new ValidationError('You cannot suspend your own Super Admin account'));
          return;
        }

        const updated = await store.adminUpdateUser(
          userId,
          { status: body.status },
          auth.rawToken,
        );

        const parts = [`status=${body.status}`];
        if (body.reason) parts.push(`reason: ${body.reason}`);
        const summary = `Updated user ${updated.email} (${parts.join(', ')})`.slice(0, 295);

        await store.recordPlatformAuditLog(
          {
            actorUid: auth.uid,
            actorEmail: auth.email,
            action: body.status === 'suspended' ? 'user.suspended' : 'user.updated',
            targetType: 'user',
            targetId: updated.id,
            summary,
          },
          auth.rawToken,
        );

        res.status(200).json({
          success: true,
          data: { user: updated },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/settings', async (req, res, next) => {
    try {
      const settings = await store.getPlatformSettings(req.auth!.rawToken);
      res.status(200).json({
        success: true,
        data: settings,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    '/settings',
    validateBody(AdminUpdatePlatformSettingsSchema),
    async (req, res, next) => {
      try {
        const auth = req.auth!;
        const body = req.body as {
          allowNewSignups?: boolean;
          maintenanceMode?: boolean;
          defaultPlan?: SubscriptionPlan;
          announcementBanner?: string;
        };

        if (
          body.allowNewSignups === undefined &&
          body.maintenanceMode === undefined &&
          body.defaultPlan === undefined &&
          body.announcementBanner === undefined
        ) {
          next(new ValidationError('Provide at least one platform setting to update'));
          return;
        }

        const updated = await store.updatePlatformSettings(body, auth.email, auth.rawToken);

        const changed: string[] = [];
        if (body.allowNewSignups !== undefined) changed.push(`signups=${body.allowNewSignups}`);
        if (body.maintenanceMode !== undefined) changed.push(`maintenance=${body.maintenanceMode}`);
        if (body.defaultPlan !== undefined) changed.push(`defaultPlan=${body.defaultPlan}`);
        if (body.announcementBanner !== undefined) {
          changed.push(body.announcementBanner ? 'banner updated' : 'banner cleared');
        }

        await store.recordPlatformAuditLog(
          {
            actorUid: auth.uid,
            actorEmail: auth.email,
            action: 'settings.updated',
            targetType: 'settings',
            targetId: 'global',
            summary: `Updated platform settings (${changed.join(', ')})`.slice(0, 295),
          },
          auth.rawToken,
        );

        res.status(200).json({
          success: true,
          data: updated,
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/admins', async (req, res, next) => {
    try {
      const dbAdmins = await store.listPlatformAdmins(req.auth!.rawToken);
      const items = mergePlatformAdmins(envConfig, dbAdmins);
      res.status(200).json({
        success: true,
        data: { items, total: items.length },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/admins',
    validateBody(AdminAddPlatformAdminSchema),
    async (req, res, next) => {
      try {
        const auth = req.auth!;
        const body = req.body as { email: string };
        const normalizedEmail = body.email.trim().toLowerCase();

        const envEmails = getEnvSuperAdminEmails(envConfig);
        if (envEmails.includes(normalizedEmail)) {
          next(new ConflictError('This email is already a permanent platform Super Admin'));
          return;
        }

        const record = await store.addPlatformAdmin(
          { email: normalizedEmail, addedByEmail: auth.email },
          auth.rawToken,
        );

        await store.recordPlatformAuditLog(
          {
            actorUid: auth.uid,
            actorEmail: auth.email,
            action: 'admin.added',
            targetType: 'admin',
            targetId: record.id,
            summary: `Granted Super Admin access to ${record.email}`.slice(0, 295),
          },
          auth.rawToken,
        );

        res.status(201).json({
          success: true,
          data: { admin: record },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.delete('/admins/:adminId', async (req, res, next) => {
    try {
      const auth = req.auth!;
      const adminId = req.params.adminId?.trim() || '';
      if (!adminId) {
        next(new ValidationError('Admin ID is required'));
        return;
      }

      if (adminId.startsWith('env_')) {
        next(new ValidationError('Primary environment-configured Super Admins cannot be removed from the panel'));
        return;
      }

      const existingAdmins = await store.listPlatformAdmins(auth.rawToken);
      const target = existingAdmins.find((a) => a.id === adminId);
      if (!target) {
        next(new NotFoundError('Platform admin record not found'));
        return;
      }

      if (
        target.uid === auth.uid ||
        target.email.trim().toLowerCase() === auth.email.trim().toLowerCase()
      ) {
        next(new ValidationError('You cannot remove your own Super Admin access'));
        return;
      }

      await store.removePlatformAdmin(adminId, auth.rawToken);

      await store.recordPlatformAuditLog(
        {
          actorUid: auth.uid,
          actorEmail: auth.email,
          action: 'admin.removed',
          targetType: 'admin',
          targetId: adminId,
          summary: `Revoked Super Admin access from ${target.email}`.slice(0, 295),
        },
        auth.rawToken,
      );

      res.status(200).json({
        success: true,
        data: { deleted: true, id: adminId },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/audit-logs', async (req, res, next) => {
    try {
      const rawLimit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 50;
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.floor(rawLimit), 1), 200) : 50;
      const items = await store.listPlatformAuditLogs(limit, req.auth!.rawToken);
      res.status(200).json({
        success: true,
        data: { items, total: items.length },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
