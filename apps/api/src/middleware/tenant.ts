import type { NextFunction, Request, Response } from 'express';
import type {
  TenantMembership,
  TenantWorkspace,
  UserProfile,
  UserRole,
} from '../../../../packages/shared/src/index.ts';
import type { DataStore } from '../services/datastore.interface.ts';
import { AppError, ForbiddenError, NotFoundError, UnauthorizedError } from '../utils/errors.ts';

declare global {
  namespace Express {
    interface Request {
      currentUser?: UserProfile;
      tenant?: TenantWorkspace;
      tenantMembership?: TenantMembership;
    }
  }
}

export function createTenantMiddleware(
  store: DataStore,
  checkSuperAdmin?: (auth: NonNullable<Express.Request['auth']>) => Promise<boolean>,
) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }

    try {
      const user = await store.getUserByUid(auth.uid, auth.rawToken);
      if (!user) {
        next(new NotFoundError('User profile has not been initialized yet'));
        return;
      }

      const platformSettings = await store.getPlatformSettings(auth.rawToken).catch(() => null);
      const needsAdminCheck = user.status === 'suspended' || Boolean(platformSettings?.maintenanceMode);
      const isAdmin =
        needsAdminCheck && checkSuperAdmin
          ? await checkSuperAdmin(auth).catch(() => false)
          : false;

      if (user.status === 'suspended' && !isAdmin) {
        next(
          new ForbiddenError(
            'Your user account has been suspended by a platform administrator',
            'USER_SUSPENDED',
          ),
        );
        return;
      }

      if (platformSettings?.maintenanceMode && !isAdmin) {
        next(
          new AppError(
            503,
            'MAINTENANCE_MODE',
            'Platform is temporarily under scheduled maintenance. Please try again shortly.',
          ),
        );
        return;
      }

      const headerTenantId = req.header('x-tenant-id')?.trim();
      const targetTenantId = headerTenantId || user.defaultTenantId;

      if (!targetTenantId) {
        next(new ForbiddenError('No authorized tenant workspace found', 'TENANT_NOT_FOUND'));
        return;
      }

      // Server-side verification: never trust a client-supplied tenantId without checking membership
      const membership = await store.getTenantMembership(
        targetTenantId,
        auth.uid,
        auth.rawToken,
      );

      if (!membership || membership.invitationStatus !== 'active') {
        next(
          new ForbiddenError(
            'Cross-tenant access denied: user is not an active member of the requested workspace',
            'TENANT_ACCESS_DENIED',
          ),
        );
        return;
      }

      const tenant = await store.getTenantById(targetTenantId, auth.rawToken);
      if (!tenant) {
        next(new NotFoundError('Tenant workspace not found'));
        return;
      }

      if (tenant.status !== 'active') {
        next(new ForbiddenError('Tenant workspace is suspended', 'TENANT_SUSPENDED'));
        return;
      }

      req.currentUser = user;
      req.tenant = tenant;
      req.tenantMembership = membership;
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const membership = req.tenantMembership;
    if (!membership) {
      next(new ForbiddenError('Tenant membership context is missing', 'TENANT_ACCESS_DENIED'));
      return;
    }

    if (!allowedRoles.includes(membership.role)) {
      next(
        new ForbiddenError(
          `Insufficient role permissions. Required role: ${allowedRoles.join(' or ')}`,
          'INSUFFICIENT_ROLE',
        ),
      );
      return;
    }

    next();
  };
}
