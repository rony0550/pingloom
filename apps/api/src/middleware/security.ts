import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { RequestHandler } from 'express';
import { getCorsAllowlist, type AppEnv } from '../config/env.ts';

export function createHelmetMiddleware(): RequestHandler {
  return helmet({
    // Preview environment renders inside an iframe; disable X-Frame-Options blocking
    frameguard: false,
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  });
}

export function createCorsMiddleware(envConfig: AppEnv): RequestHandler {
  const allowlist = getCorsAllowlist(envConfig);

  // Hosting platforms with dynamic subdomains are trusted automatically.
  const trustedSuffixes = ['.run.app', '.onrender.com'];

  return cors({
    origin: (origin, callback) => {
      // Allow same-origin / non-browser requests (no Origin header)
      if (!origin) {
        callback(null, true);
        return;
      }
      if (
        allowlist.includes(origin) ||
        trustedSuffixes.some((suffix) => origin.endsWith(suffix))
      ) {
        callback(null, true);
        return;
      }
      // Do not throw: a rejected origin simply gets no CORS headers. Throwing
      // here would surface as a 500 for plain asset requests (e.g. the CSS/JS
      // files Vite tags with `crossorigin`), breaking the deployed app.
      callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Tenant-Id', 'X-Request-Id'],
  });
}

export function createAuthRateLimiter(): RequestHandler {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests. Please try again later.',
      },
    },
  });
}

export function createAiRateLimiter(envConfig: AppEnv): RequestHandler {
  return rateLimit({
    windowMs: 60 * 1000,
    max: envConfig.AI_RATE_LIMIT_MAX_PER_MINUTE,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: 'AI_RATE_LIMIT_EXCEEDED',
        message: 'Too many AI test requests in one minute. Please wait briefly before retrying.',
      },
    },
  });
}
