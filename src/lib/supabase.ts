import { createClient, type SupabaseClient, type User as SupabaseUser } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';

if (!supabaseUrl || !supabaseAnonKey) {
  // Surfaced once at boot so misconfiguration is obvious during local development.
  console.error(
    'Supabase is not configured: set SUPABASE_URL and SUPABASE_ANON_KEY in .env (exposed to the client as VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).',
  );
}

// "Remember me" support: Supabase persists the session by default. We keep parity with
// the previous Firebase behaviour by routing persistence to localStorage only when the
// user asked to be remembered, and to sessionStorage otherwise.
let persistToLocal = true;

const authStorage = {
  getItem(key: string): string | null {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key);
  },
  setItem(key: string, value: string): void {
    if (typeof window === 'undefined') return;
    if (persistToLocal) {
      window.localStorage.setItem(key, value);
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, value);
      window.localStorage.removeItem(key);
    }
  },
  removeItem(key: string): void {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(key);
    window.sessionStorage.removeItem(key);
  },
};

export const supabase: SupabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storage: authStorage,
  },
});

export interface AuthProviderInfo {
  providerId: string;
  email: string | null;
}

/**
 * Normalised authenticated user, shaped to match the properties the UI previously read
 * from the Firebase `User` object (uid / email / emailVerified / displayName / providerData).
 */
export interface AuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string | null;
  photoURL: string | null;
  providerData: AuthProviderInfo[];
  isAnonymous: boolean;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
  reload: () => Promise<AuthUser | null>;
}

function mapProviderId(provider: string): string {
  if (provider === 'email') return 'password';
  if (provider === 'google') return 'google.com';
  return provider;
}

function mapUser(user: SupabaseUser): AuthUser {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const identities = user.identities ?? [];
  const providerData: AuthProviderInfo[] = identities.length
    ? identities.map((identity) => ({
        providerId: mapProviderId(identity.provider),
        email: (identity.identity_data?.email as string | undefined) ?? user.email ?? null,
      }))
    : user.app_metadata?.provider
      ? [{ providerId: mapProviderId(String(user.app_metadata.provider)), email: user.email ?? null }]
      : [];

  return {
    uid: user.id,
    email: user.email ?? '',
    emailVerified: Boolean(user.email_confirmed_at ?? user.confirmed_at),
    displayName:
      (meta.full_name as string | undefined) ??
      (meta.name as string | undefined) ??
      null,
    photoURL:
      (meta.avatar_url as string | undefined) ??
      (meta.picture as string | undefined) ??
      null,
    providerData,
    isAnonymous: Boolean(user.is_anonymous),
    getIdToken: async (forceRefresh?: boolean) => {
      if (forceRefresh) {
        await supabase.auth.refreshSession();
      }
      const { data } = await supabase.auth.getSession();
      return data.session?.access_token ?? '';
    },
    reload: async () => {
      const { data } = await supabase.auth.getUser();
      return data.user ? mapUser(data.user) : null;
    },
  };
}

type AuthStateListener = (user: AuthUser | null) => void;

const listeners = new Set<AuthStateListener>();
let currentAuthUser: AuthUser | null = null;
let initialized = false;
let resolveReady: () => void = () => {};
const readyPromise = new Promise<void>((resolve) => {
  resolveReady = resolve;
});

function publish(user: AuthUser | null, notify = true): void {
  currentAuthUser = user;
  if (notify) {
    listeners.forEach((listener) => listener(currentAuthUser));
  }
}

function markReady(): void {
  if (!initialized) {
    initialized = true;
    resolveReady();
  }
}

supabase.auth.onAuthStateChange((event, session) => {
  const nextUser = session?.user ? mapUser(session.user) : null;
  const sameUser = (nextUser?.uid ?? null) === (currentAuthUser?.uid ?? null);
  // Supabase refreshes the access token when the tab regains focus. That is not a real auth
  // change, so keep the in-memory user in sync but don't notify listeners — otherwise the
  // workspace re-syncs and any in-progress UI state (e.g. form inputs) gets reset.
  publish(nextUser, !(event === 'TOKEN_REFRESHED' && sameUser));
  markReady();
});

void supabase.auth.getSession().then(({ data }) => {
  publish(data.session?.user ? mapUser(data.session.user) : null);
  markReady();
});

/**
 * Firebase-compatible auth surface. `auth.currentUser` and `auth.authStateReady()` are used
 * by the API client to attach a bearer token to outgoing requests.
 */
export const auth = {
  get currentUser(): AuthUser | null {
    return currentAuthUser;
  },
  authStateReady(): Promise<void> {
    return readyPromise;
  },
};

export function onAuthStateChanged(listener: AuthStateListener): () => void {
  listeners.add(listener);
  void readyPromise.then(() => {
    if (listeners.has(listener)) {
      listener(currentAuthUser);
    }
  });
  return () => {
    listeners.delete(listener);
  };
}

export interface AuthCredential {
  user: AuthUser | null;
  /** True when an authenticated session was established immediately (email confirmation disabled). */
  hasSession: boolean;
  /** True when an OAuth redirect was started; the session resolves after the browser returns. */
  redirected?: boolean;
}

export async function loginWithEmail(
  email: string,
  password: string,
  rememberMe = true,
): Promise<AuthCredential> {
  persistToLocal = rememberMe;
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return { user: data.user ? mapUser(data.user) : null, hasSession: Boolean(data.session) };
}

export async function registerWithEmail(
  email: string,
  password: string,
  fullName?: string,
): Promise<AuthCredential> {
  persistToLocal = true;
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: fullName ? { full_name: fullName } : undefined },
  });
  if (error) throw error;
  return { user: data.user ? mapUser(data.user) : null, hasSession: Boolean(data.session) };
}

export async function loginWithGoogle(rememberMe = true): Promise<AuthCredential> {
  persistToLocal = rememberMe;
  const redirectTo =
    typeof window === 'undefined' ? undefined : `${window.location.origin}${window.location.pathname}`;
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo },
  });
  if (error) throw error;
  return { user: null, hasSession: false, redirected: true };
}

export async function requestPasswordReset(email: string): Promise<void> {
  const redirectTo =
    typeof window === 'undefined' ? undefined : `${window.location.origin}/login`;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw error;
}

export async function resendVerificationEmail(email?: string): Promise<void> {
  let targetEmail = email?.trim() ?? '';
  if (!targetEmail) {
    const { data } = await supabase.auth.getUser();
    targetEmail = data.user?.email ?? '';
  }
  if (!targetEmail) {
    throw new Error('No email address available to resend verification to. Please sign in again.');
  }
  const { error } = await supabase.auth.resend({ type: 'signup', email: targetEmail });
  if (error) throw error;
}

export async function requestVerifiedEmailUpdate(newEmail: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ email: newEmail });
  if (error) throw error;
}

export async function reloadCurrentUser(): Promise<AuthUser | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  return data.user ? mapUser(data.user) : null;
}

export async function logoutSupabase(): Promise<void> {
  await supabase.auth.signOut();
}
