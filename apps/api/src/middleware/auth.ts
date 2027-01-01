import type { NextFunction, Request, Response } from 'express';
import { verifySupabaseToken, type VerifiedToken } from '../config/supabaseAuth.ts';
import { UnauthorizedError } from '../utils/errors.ts';

export interface AuthenticatedPrincipal {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
  rawToken: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedPrincipal;
    }
  }
}

export type VerifyIdTokenFn = (token: string) => Promise<VerifiedToken>;

export function createAuthMiddleware(
  verifyIdToken: VerifyIdTokenFn = (token) => verifySupabaseToken(token),
) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      next(new UnauthorizedError('Missing or malformed Authorization header'));
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      next(new UnauthorizedError('Empty Bearer token'));
      return;
    }

    try {
      const decoded = await verifyIdToken(token);
      if (!decoded.uid) {
        next(new UnauthorizedError('Token missing user subject'));
        return;
      }

      req.auth = {
        uid: decoded.uid,
        email: typeof decoded.email === 'string' ? decoded.email : '',
        emailVerified: Boolean(decoded.email_verified),
        name: typeof decoded.name === 'string' ? decoded.name : undefined,
        picture: typeof decoded.picture === 'string' ? decoded.picture : undefined,
        rawToken: token,
      };
      next();
    } catch {
      next(new UnauthorizedError('Invalid or expired Supabase access token'));
    }
  };
}
