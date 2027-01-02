import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type {
  PlatformPublicNotice,
  TenantMembership,
  TenantWorkspace,
  UserNotificationPreference,
  UserProfile,
} from '../../packages/shared/src/index.ts';
import {
  auth,
  loginWithEmail,
  loginWithGoogle,
  logoutSupabase,
  onAuthStateChanged,
  registerWithEmail,
  reloadCurrentUser,
  requestPasswordReset,
  resendVerificationEmail,
  type AuthUser,
} from '../lib/supabase.ts';
import { apiClient, ApiClientError, getActiveTenantId, setActiveTenantId } from '../services/api.ts';

const PENDING_ONBOARDING_KEY = 'relaydesk_pending_onboarding_meta';

interface PendingOnboardingMeta {
  fullName?: string;
  businessName?: string;
}

function readPendingOnboardingMeta(): PendingOnboardingMeta | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_ONBOARDING_KEY);
    return raw ? (JSON.parse(raw) as PendingOnboardingMeta) : null;
  } catch {
    return null;
  }
}

function writePendingOnboardingMeta(meta: PendingOnboardingMeta): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(PENDING_ONBOARDING_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

function clearPendingOnboardingMeta(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(PENDING_ONBOARDING_KEY);
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

interface AuthContextValue {
  authUser: AuthUser | null;
  authReady: boolean;
  userProfile: UserProfile | null;
  tenant: TenantWorkspace | null;
  membership: TenantMembership | null;
  notificationPreferences: UserNotificationPreference | null;
  isSuperAdmin: boolean;
  platformNotice: PlatformPublicNotice | null;
  loadingWorkspace: boolean;
  workspaceError: string | null;
  verificationCooldownSeconds: number;
  /** Email awaiting verification when sign-up did not establish a session yet. */
  pendingVerificationEmail: string | null;
  signInEmail: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  registerEmail: (params: {
    fullName: string;
    businessName: string;
    email: string;
    password: string;
  }) => Promise<void>;
  signInGoogle: (businessName?: string, rememberMe?: boolean) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  logout: () => Promise<void>;
  refreshWorkspace: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [tenant, setTenant] = useState<TenantWorkspace | null>(null);
  const [membership, setMembership] = useState<TenantMembership | null>(null);
  const [notificationPreferences, setNotificationPreferences] =
    useState<UserNotificationPreference | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [platformNotice, setPlatformNotice] = useState<PlatformPublicNotice | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [verificationCooldownSeconds, setVerificationCooldownSeconds] = useState(0);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);

  // Deduplicate concurrent workspace sync calls triggered by onAuthStateChanged + explicit login/register
  const inFlightSyncRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);
  // The user id we last initialised a workspace for. Repeat auth events for the same identity
  // (e.g. a token refresh when the tab regains focus) must not rebuild the workspace, as that
  // unmounts the current page and wipes in-progress UI state such as form inputs.
  const syncedUidRef = useRef<string | null>(null);

  useEffect(() => {
    if (verificationCooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setVerificationCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [verificationCooldownSeconds]);

  const syncWorkspaceSession = useCallback(
    async (user: AuthUser, fallbackFullName?: string, businessName?: string) => {
      if (inFlightSyncRef.current && inFlightSyncRef.current.uid === user.uid) {
        return inFlightSyncRef.current.promise;
      }
      syncedUidRef.current = user.uid;

      const pendingMeta = readPendingOnboardingMeta();
      clearPendingOnboardingMeta();
      const effectiveFullName = fallbackFullName ?? pendingMeta?.fullName;
      const effectiveBusinessName = businessName ?? pendingMeta?.businessName;

      const run = (async () => {
        setLoadingWorkspace(true);
        setWorkspaceError(null);
        try {
          try {
            const me = await apiClient.getMe();
            if (me.user && me.tenant && me.membership) {
              const storedTenantId = getActiveTenantId();
              if (storedTenantId && storedTenantId !== me.tenant.id) {
                setActiveTenantId(me.tenant.id);
              }
              setUserProfile(me.user);
              setTenant(me.tenant);
              setMembership(me.membership);
              setNotificationPreferences(me.notificationPreferences);
              setIsSuperAdmin(Boolean(me.isSuperAdmin));
              setPlatformNotice(me.platform ?? null);
              return;
            }
          } catch (err) {
            if (!(err instanceof ApiClientError && err.statusCode === 404)) {
              throw err;
            }
          }

          const derivedName =
            effectiveFullName?.trim() ||
            user.displayName?.trim() ||
            user.email?.split('@')[0] ||
            'Workspace Owner';

          const derivedBusiness =
            effectiveBusinessName?.trim() || `${derivedName.split(' ')[0]} Workspace`;

          try {
            const bootstrapped = await apiClient.bootstrapUser({
              fullName: derivedName,
              businessName: derivedBusiness,
              workspaceName: derivedBusiness,
            });

            setUserProfile(bootstrapped.user);
            setTenant(bootstrapped.tenant);
            setMembership(bootstrapped.membership);
            setNotificationPreferences(bootstrapped.notificationPreferences);
          } catch (bootstrapErr) {
            if (bootstrapErr instanceof ApiClientError && bootstrapErr.statusCode === 409) {
              const recovered = await apiClient.getMe();
              if (recovered.user && recovered.tenant && recovered.membership) {
                setUserProfile(recovered.user);
                setTenant(recovered.tenant);
                setMembership(recovered.membership);
                setNotificationPreferences(recovered.notificationPreferences);
                setIsSuperAdmin(Boolean(recovered.isSuperAdmin));
                setPlatformNotice(recovered.platform ?? null);
                return;
              }
            }
            throw bootstrapErr;
          }
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Unable to initialize workspace session';
          setWorkspaceError(message);
        } finally {
          setLoadingWorkspace(false);
          if (inFlightSyncRef.current?.uid === user.uid) {
            inFlightSyncRef.current = null;
          }
        }
      })();

      inFlightSyncRef.current = { uid: user.uid, promise: run };
      return run;
    },
    [],
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged((user) => {
      setAuthUser(user);
      setAuthReady(true);

      if (!user) {
        inFlightSyncRef.current = null;
        syncedUidRef.current = null;
        setActiveTenantId(null);
        setUserProfile(null);
        setTenant(null);
        setMembership(null);
        setNotificationPreferences(null);
        setIsSuperAdmin(false);
        setPlatformNotice(null);
        setWorkspaceError(null);
        return;
      }

      setPendingVerificationEmail(null);
      if (syncedUidRef.current === user.uid) {
        return;
      }
      void syncWorkspaceSession(user);
    });

    return unsubscribe;
  }, [syncWorkspaceSession]);

  const signInEmail = useCallback(
    async (email: string, password: string, rememberMe = true) => {
      const credential = await loginWithEmail(email, password, rememberMe);
      if (credential.user && credential.hasSession) {
        setPendingVerificationEmail(null);
        await syncWorkspaceSession(credential.user);
      }
    },
    [syncWorkspaceSession],
  );

  const registerEmail = useCallback(
    async (params: {
      fullName: string;
      businessName: string;
      email: string;
      password: string;
    }) => {
      writePendingOnboardingMeta({
        fullName: params.fullName,
        businessName: params.businessName,
      });
      try {
        const credential = await registerWithEmail(params.email, params.password, params.fullName);
        setVerificationCooldownSeconds(60);
        if (credential.user && credential.hasSession) {
          await syncWorkspaceSession(credential.user, params.fullName, params.businessName);
        } else {
          // Email confirmation is enabled: the account exists but has no session yet.
          clearPendingOnboardingMeta();
          setPendingVerificationEmail(params.email);
        }
      } catch (err) {
        clearPendingOnboardingMeta();
        throw err;
      }
    },
    [syncWorkspaceSession],
  );

  const signInGoogle = useCallback(
    async (businessName?: string, rememberMe = true) => {
      if (businessName) {
        writePendingOnboardingMeta({ businessName });
      }
      try {
        const credential = await loginWithGoogle(rememberMe);
        if (credential.redirected || !credential.user || !credential.hasSession) {
          // OAuth redirects the browser; the session is hydrated on return via onAuthStateChanged.
          return;
        }
        await syncWorkspaceSession(
          credential.user,
          credential.user.displayName ?? undefined,
          businessName,
        );
      } catch (err) {
        clearPendingOnboardingMeta();
        throw err;
      }
    },
    [syncWorkspaceSession],
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    await requestPasswordReset(email);
  }, []);

  const resendVerification = useCallback(async () => {
    if (verificationCooldownSeconds > 0) {
      throw new Error(
        `Please wait ${verificationCooldownSeconds} seconds before requesting another verification email.`,
      );
    }
    await resendVerificationEmail(authUser?.email ?? pendingVerificationEmail ?? undefined);
    setVerificationCooldownSeconds(60);
  }, [verificationCooldownSeconds, authUser?.email, pendingVerificationEmail]);

  const refreshVerificationStatus = useCallback(async () => {
    const reloaded = await reloadCurrentUser();
    if (!reloaded) return false;
    setAuthUser(reloaded);
    if (reloaded.emailVerified) {
      setPendingVerificationEmail(null);
    }
    await syncWorkspaceSession(reloaded);
    return reloaded.emailVerified;
  }, [syncWorkspaceSession]);

  const logout = useCallback(async () => {
    inFlightSyncRef.current = null;
    clearPendingOnboardingMeta();
    setPendingVerificationEmail(null);
    setActiveTenantId(null);
    await logoutSupabase();
    setUserProfile(null);
    setTenant(null);
    setMembership(null);
    setNotificationPreferences(null);
    setIsSuperAdmin(false);
    setPlatformNotice(null);
  }, []);

  const refreshWorkspace = useCallback(async () => {
    if (!auth.currentUser) return;
    await syncWorkspaceSession(auth.currentUser);
  }, [syncWorkspaceSession]);

  return (
    <AuthContext.Provider
      value={{
        authUser,
        authReady,
        userProfile,
        tenant,
        membership,
        notificationPreferences,
        isSuperAdmin,
        platformNotice,
        loadingWorkspace,
        workspaceError,
        verificationCooldownSeconds,
        pendingVerificationEmail,
        signInEmail,
        registerEmail,
        signInGoogle,
        sendPasswordReset,
        resendVerificationEmail: resendVerification,
        refreshVerificationStatus,
        logout,
        refreshWorkspace,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
