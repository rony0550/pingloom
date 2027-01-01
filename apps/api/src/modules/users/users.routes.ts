import { Router, type RequestHandler } from 'express';
import {
  BootstrapUserSchema,
  UpdateNotificationPreferencesSchema,
  UpdateUserProfileSchema,
} from '../../../../../packages/shared/src/index.ts';
import { validateBody } from '../../middleware/validate.ts';
import type { DataStore } from '../../services/datastore.interface.ts';
import { AppError, ForbiddenError, NotFoundError } from '../../utils/errors.ts';

export function createUsersRouter(
  store: DataStore,
  requireAuth: RequestHandler,
  authRateLimiter: RequestHandler,
  checkSuperAdmin?: (auth: NonNullable<Express.Request['auth']>) => Promise<boolean>,
): Router {
  const router = Router();

  router.post(
    '/bootstrap',
    authRateLimiter,
    requireAuth,
    validateBody(BootstrapUserSchema),
    async (req, res, next) => {
      try {
        const auth = req.auth!;
        const body = req.body as {
          fullName: string;
          businessName?: string;
          workspaceName?: string;
        };

        const existingUser = await store.getUserByUid(auth.uid, auth.rawToken).catch(() => null);
        if (!existingUser) {
          const isAdmin = checkSuperAdmin ? await checkSuperAdmin(auth).catch(() => false) : false;
          if (!isAdmin) {
            const platformSettings = await store.getPlatformSettings(auth.rawToken).catch(() => null);
            if (platformSettings && !platformSettings.allowNewSignups) {
              next(
                new ForbiddenError(
                  'New account registrations are temporarily paused by the platform administrator.',
                  'SIGNUPS_DISABLED',
                ),
              );
              return;
            }
            if (platformSettings?.maintenanceMode) {
              next(
                new AppError(
                  503,
                  'MAINTENANCE_MODE',
                  'Platform is temporarily under scheduled maintenance. Please try again shortly.',
                ),
              );
              return;
            }
          }
        }

        const result = await store.bootstrapUserAndTenant(
          {
            firebaseUid: auth.uid,
            email: auth.email,
            emailVerified: auth.emailVerified,
            fullName: body.fullName,
            avatarUrl: auth.picture ?? null,
            businessName: body.businessName,
            workspaceName: body.workspaceName,
          },
          auth.rawToken,
        );

        res.status(result.created ? 201 : 200).json({
          success: true,
          data: result,
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/me', requireAuth, async (req, res, next) => {
    try {
      const auth = req.auth!;
      const user = await store.syncUserLoginState(auth.uid, auth.emailVerified, auth.rawToken);
      if (!user) {
        next(new NotFoundError('User account has not completed onboarding yet'));
        return;
      }

      const headerTenantId = req.header('x-tenant-id')?.trim();
      let activeTenantId = user.defaultTenantId;
      let membership = activeTenantId
        ? await store.getTenantMembership(activeTenantId, auth.uid, auth.rawToken)
        : null;

      if (headerTenantId && headerTenantId !== user.defaultTenantId) {
        const invitedMembership = await store.getTenantMembership(
          headerTenantId,
          auth.uid,
          auth.rawToken,
        );
        if (invitedMembership && invitedMembership.invitationStatus === 'active') {
          activeTenantId = headerTenantId;
          membership = invitedMembership;
        }
      }

      const [tenant, notificationPreferences, isSuperAdmin, platformSettings] = await Promise.all([
        activeTenantId ? store.getTenantById(activeTenantId, auth.rawToken) : null,
        store.getNotificationPreferences(auth.uid, auth.rawToken),
        checkSuperAdmin
          ? checkSuperAdmin(auth).catch(() => false)
          : Promise.resolve(false),
        store.getPlatformSettings(auth.rawToken).catch(() => null),
      ]);

      res.status(200).json({
        success: true,
        data: {
          user,
          tenant,
          membership,
          notificationPreferences,
          isSuperAdmin,
          platform: {
            allowNewSignups: platformSettings?.allowNewSignups ?? true,
            maintenanceMode: platformSettings?.maintenanceMode ?? false,
            defaultPlan: platformSettings?.defaultPlan ?? 'free',
            announcementBanner: platformSettings?.announcementBanner ?? '',
          },
        },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    '/me',
    requireAuth,
    validateBody(UpdateUserProfileSchema),
    async (req, res, next) => {
      try {
        const auth = req.auth!;
        const body = req.body as { fullName: string; avatarUrl?: string | null };
        const updatedUser = await store.updateUserProfile(auth.uid, body, auth.rawToken);

        if (updatedUser.defaultTenantId) {
          await store.recordActivityEvent(
            updatedUser.defaultTenantId,
            auth.uid,
            'profile.updated',
            `Updated profile details for ${updatedUser.fullName}`,
            auth.rawToken,
          );
        }

        res.status(200).json({
          success: true,
          data: { user: updatedUser },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/me/notifications', requireAuth, async (req, res, next) => {
    try {
      const auth = req.auth!;
      const preferences = await store.getNotificationPreferences(auth.uid, auth.rawToken);

      res.status(200).json({
        success: true,
        data: preferences,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    '/me/notifications',
    requireAuth,
    validateBody(UpdateNotificationPreferencesSchema),
    async (req, res, next) => {
      try {
        const auth = req.auth!;
        const body = req.body as {
          emailNotifications: boolean;
          whatsappNotifications: boolean;
          automationAlerts: boolean;
          billingAlerts: boolean;
        };

        const preferences = await store.updateNotificationPreferences(auth.uid, body, auth.rawToken);
        const user = await store.getUserByUid(auth.uid, auth.rawToken);
        if (user?.defaultTenantId) {
          await store.recordActivityEvent(
            user.defaultTenantId,
            auth.uid,
            'notifications.updated',
            'Updated notification preferences',
            auth.rawToken,
          );
        }

        res.status(200).json({
          success: true,
          data: preferences,
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
