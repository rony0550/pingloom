import type { NextFunction, Request, Response } from 'express';
import type { AppEnv } from '../config/env.ts';
import type { DataStore } from '../services/datastore.interface.ts';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.ts';

export const INITIAL_SUPER_ADMIN_EMAIL = 'renuakter000000@gmail.com';

export function getEnvSuperAdminEmails(envConfig: Pick<AppEnv, 'SUPER_ADMIN_EMAILS'>): string[] {
  const configured = (envConfig.SUPER_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (configured.length > 0) {
    return Array.from(new Set(configured));
  }
  return [INITIAL_SUPER_ADMIN_EMAIL];
}

export async function isPrincipalSuperAdmin(
  auth: { uid: string; email: string; emailVerified: boolean; rawToken: string },
  envConfig: Pick<AppEnv, 'SUPER_ADMIN_EMAILS'>,
  store: DataStore,
): Promise<boolean> {
  if (!auth.emailVerified || !auth.email.trim()) {
    return false;
  }
  const normalizedEmail = auth.email.trim().toLowerCase();
  const envAllowlist = getEnvSuperAdminEmails(envConfig);
  if (envAllowlist.includes(normalizedEmail)) {
    return true;
  }
  return store.isPlatformAdmin(normalizedEmail, auth.uid, auth.rawToken);
}

export function createSuperAdminMiddleware(
  envConfig: Pick<AppEnv, 'SUPER_ADMIN_EMAILS'>,
  store: DataStore,
) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }

    if (!auth.emailVerified) {
      next(
        new ForbiddenError(
          'Verify your email address before accessing platform admin controls',
        ),
      );
      return;
    }

    try {
      const allowed = await isPrincipalSuperAdmin(auth, envConfig, store);
      if (!allowed) {
        next(new ForbiddenError('Platform Super Admin privileges required'));
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
