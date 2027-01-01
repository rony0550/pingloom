export function sanitizeRedirectPath(
  candidate: string | null | undefined,
  fallback = '/dashboard',
): string {
  if (!candidate || typeof candidate !== 'string') {
    return fallback;
  }

  const trimmed = candidate.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    /[\u0000-\u001f]/.test(trimmed)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, 'http://localhost');
    if (parsed.origin !== 'http://localhost') {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}` || fallback;
  } catch {
    return fallback;
  }
}

export function extractRedirectTarget(
  search: string,
  state: unknown,
  fallback = '/dashboard',
): string {
  const params = new URLSearchParams(search);
  const queryRedirect = params.get('redirect');
  if (queryRedirect) {
    return sanitizeRedirectPath(queryRedirect, fallback);
  }

  if (state && typeof state === 'object' && 'from' in state) {
    const from = (state as { from?: unknown }).from;
    if (typeof from === 'string') {
      return sanitizeRedirectPath(from, fallback);
    }
    if (from && typeof from === 'object' && 'pathname' in from) {
      const loc = from as { pathname?: unknown; search?: unknown; hash?: unknown };
      const pathname = typeof loc.pathname === 'string' ? loc.pathname : '';
      const searchPart = typeof loc.search === 'string' ? loc.search : '';
      const hashPart = typeof loc.hash === 'string' ? loc.hash : '';
      return sanitizeRedirectPath(`${pathname}${searchPart}${hashPart}`, fallback);
    }
  }

  return fallback;
}
