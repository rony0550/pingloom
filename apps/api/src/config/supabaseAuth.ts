import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify } from 'jose';
import { env } from './env.ts';

/**
 * Normalised Supabase access-token claims used across the API layer.
 * Field names intentionally mirror the previous Firebase ID token shape so downstream
 * consumers (auth middleware, tests) remain unchanged.
 */
export interface VerifiedToken {
  uid: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

type JwtPayload = Record<string, unknown> & {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  user_metadata?: Record<string, unknown>;
};

function normalizeClaims(payload: JwtPayload): VerifiedToken {
  const meta = payload.user_metadata ?? {};
  const fullName = (meta.full_name ?? meta.name ?? payload.name) as string | undefined;
  const avatar = (meta.avatar_url ?? meta.picture ?? payload.picture) as string | undefined;

  return {
    uid: String(payload.sub ?? ''),
    email: typeof payload.email === 'string' ? payload.email : undefined,
    email_verified: Boolean(payload.email_verified),
    name: typeof fullName === 'string' ? fullName : undefined,
    picture: typeof avatar === 'string' ? avatar : undefined,
  };
}

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getJwks(): ReturnType<typeof createRemoteJWKSet> {
  if (!jwks) {
    const base = env.SUPABASE_URL.replace(/\/+$/, '');
    jwks = createRemoteJWKSet(new URL(`${base}/auth/v1/.well-known/jwks.json`));
  }
  return jwks;
}

/**
 * Verifies a Supabase access token.
 * - Legacy projects sign JWTs symmetrically (HS256) with the project JWT secret.
 * - Newer projects use asymmetric signing keys exposed via the project JWKS endpoint.
 * Both paths are supported and chosen automatically from the token header.
 */
export async function verifySupabaseToken(token: string): Promise<VerifiedToken> {
  const { alg } = decodeProtectedHeader(token);

  if (typeof alg === 'string' && alg.startsWith('HS')) {
    if (!env.SUPABASE_JWT_SECRET) {
      throw new Error('SUPABASE_JWT_SECRET is not configured for HS256 token verification');
    }
    const { payload } = await jwtVerify(
      token,
      new TextEncoder().encode(env.SUPABASE_JWT_SECRET),
      { algorithms: ['HS256'] },
    );
    return normalizeClaims(payload as JwtPayload);
  }

  if (!env.SUPABASE_URL) {
    throw new Error('SUPABASE_URL is not configured for asymmetric token verification');
  }
  const { payload } = await jwtVerify(token, getJwks());
  return normalizeClaims(payload as JwtPayload);
}

/** True when the server has enough configuration to verify incoming Supabase tokens. */
export function isSupabaseAuthConfigured(): boolean {
  return Boolean(env.SUPABASE_JWT_SECRET || env.SUPABASE_URL);
}
