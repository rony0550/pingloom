import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Shield } from 'lucide-react';
import type { SafeConfigStatus } from '../../../packages/shared/src/index.ts';
import { SettingsShell } from '../../components/SettingsShell.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiClient } from '../../services/api.ts';

export function SecuritySettingsPage() {
  const {
    authUser,
    verificationCooldownSeconds,
    sendPasswordReset,
    resendVerificationEmail,
    refreshVerificationStatus,
    logout,
  } = useAuth();
  const navigate = useNavigate();

  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const [sendingReset, setSendingReset] = useState(false);

  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [configStatus, setConfigStatus] = useState<SafeConfigStatus | null>(null);

  useEffect(() => {
    let active = true;
    apiClient
      .getConfigStatus()
      .then((res) => {
        if (active) setConfigStatus(res);
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  const authMethods =
    authUser?.providerData.map((provider) =>
      provider.providerId === 'google.com'
        ? 'Google Sign-In'
        : provider.providerId === 'password'
          ? 'Email & Password'
          : provider.providerId,
    ) || [];

  const handlePasswordReset = async () => {
    if (!authUser?.email) return;
    setSendingReset(true);
    setResetMessage(null);
    setResetError(null);
    try {
      await sendPasswordReset(authUser.email);
      setResetMessage(`Password reset instructions sent to ${authUser.email}.`);
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Unable to send reset link');
    } finally {
      setSendingReset(false);
    }
  };

  const handleResendVerification = async () => {
    setVerifyMessage(null);
    setVerifyError(null);
    try {
      await resendVerificationEmail();
      setVerifyMessage(`Verification email sent to ${authUser?.email}.`);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Unable to send verification email');
    }
  };

  const handleCheckVerification = async () => {
    setVerifyMessage(null);
    setVerifyError(null);
    const verified = await refreshVerificationStatus();
    setVerifyMessage(
      verified
        ? 'Email address is verified.'
        : 'Email address is still unverified in Supabase Authentication.',
    );
  };

  const handleConfirmedLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <SettingsShell>
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Authentication & Verification</CardTitle>
            <CardDescription>
              Manage password recovery, email verification, and active sign-in methods.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-slate-200 text-sm">
            <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <p className="font-medium text-slate-900">Email Verification Status</p>
                <p className="text-slate-600">
                  {authUser?.emailVerified
                    ? `Verified (${authUser.email})`
                    : `Unverified (${authUser?.email || 'No email'})`}
                </p>
                {verifyMessage && <p className="mt-1 text-xs text-emerald-700">{verifyMessage}</p>}
                {verifyError && (
                  <p role="alert" className="mt-1 text-xs text-red-700">
                    {verifyError}
                  </p>
                )}
              </div>
              {!authUser?.emailVerified && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={verificationCooldownSeconds > 0}
                    onClick={() => void handleResendVerification()}
                  >
                    {verificationCooldownSeconds > 0
                      ? `Resend in ${verificationCooldownSeconds}s`
                      : 'Resend Verification'}
                  </Button>
                  <Button size="sm" onClick={() => void handleCheckVerification()}>
                    Refresh Status
                  </Button>
                </div>
              )}
            </div>

            <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <p className="font-medium text-slate-900">Password Recovery</p>
                <p className="text-slate-600">
                  Send a Supabase password reset email to {authUser?.email}.
                </p>
                {resetMessage && (
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{resetMessage}</span>
                  </p>
                )}
                {resetError && (
                  <p role="alert" className="mt-1 text-xs text-red-700">
                    {resetError}
                  </p>
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={sendingReset || !authUser?.email}
                onClick={() => void handlePasswordReset()}
              >
                {sendingReset ? 'Sending...' : 'Send Password Reset'}
              </Button>
            </div>

            <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <p className="font-medium text-slate-900">Active Authentication Method</p>
                <p className="text-slate-600">
                  {authMethods.length > 0 ? authMethods.join(' · ') : 'Supabase Authentication'}
                </p>
              </div>
            </div>

            <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <p className="font-medium text-slate-900">Session Control</p>
                <p className="text-slate-600">Sign out and clear local Supabase session.</p>
              </div>
              {!confirmLogout ? (
                <Button variant="destructive" size="sm" onClick={() => setConfirmLogout(true)}>
                  Logout
                </Button>
              ) : (
                <div className="flex items-center gap-2">
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => void handleConfirmedLogout()}
                  >
                    Confirm Logout
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setConfirmLogout(false)}>
                    Cancel
                  </Button>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-emerald-700" />
              <CardTitle>Platform Security Status</CardTitle>
            </div>
            <CardDescription>
              Non-secret server configuration checks from /api/v1/config/status.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-slate-200 text-sm">
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-600">Supabase Token Verification</span>
              <span className="font-medium text-slate-900">
                {configStatus?.supabaseConfigured ? 'Active' : 'Pending'}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-600">AES-256-GCM Credential Key</span>
              <span className="font-medium text-slate-900">
                {configStatus?.encryptionReady ? 'Configured' : 'Pending setup'}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-600">CORS Allowlist</span>
              <span className="font-medium text-slate-900">
                {configStatus?.corsConfigured ? 'Enforced' : 'Pending'}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </SettingsShell>
  );
}
