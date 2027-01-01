import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, MailCheck } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { extractRedirectTarget } from '../lib/redirect.ts';

export function VerifyEmailPage() {
  const {
    authUser,
    authReady,
    verificationCooldownSeconds,
    pendingVerificationEmail,
    resendVerificationEmail,
    refreshVerificationStatus,
    logout,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget = extractRedirectTarget(location.search, location.state, '/dashboard');

  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const email = authUser?.email || pendingVerificationEmail || '';

  if (authReady && !authUser && !pendingVerificationEmail) {
    return <Navigate to="/login" replace />;
  }

  const isVerified = Boolean(authUser?.emailVerified);

  const handleCheckStatus = async () => {
    setChecking(true);
    setError(null);
    setFeedback(null);
    try {
      const verified = await refreshVerificationStatus();
      if (verified) {
        setFeedback('Email verified. Redirecting to your destination...');
        navigate(redirectTarget, { replace: true });
      } else {
        setFeedback('Email is still unverified. Check your inbox and click the verification link.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to refresh verification status.');
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    setError(null);
    setFeedback(null);
    try {
      await resendVerificationEmail();
      setFeedback(`Verification email sent to ${email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend verification email.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="sm:mx-auto sm:w-full sm:max-w-md mb-6 flex items-center justify-between">
        <Link to="/" aria-label="Pingloom home">
          <BrandLogo size="md" />
        </Link>
        <button
          type="button"
          onClick={() => void logout().then(() => navigate('/login'))}
          className="text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          Sign out
        </button>
      </div>

      <Card className="sm:mx-auto sm:w-full sm:max-w-md">
        <CardHeader>
          <div className="h-10 w-10 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center mb-2">
            {isVerified ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-700" />
            ) : (
              <MailCheck className="h-5 w-5 text-amber-700" />
            )}
          </div>
          <CardTitle className="text-xl">
            {isVerified ? 'Email verified' : 'Verify your email address'}
          </CardTitle>
          <CardDescription>
            {isVerified
              ? `Your email (${email}) has been confirmed by Supabase Authentication.`
              : authUser
                ? `We sent a verification link to ${email}. Confirm your email to unlock full security notifications.`
                : `We sent a verification link to ${email}. Open it to confirm your account, then sign in to continue.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {feedback && (
            <div
              role="status"
              className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800"
            >
              {feedback}
            </div>
          )}

          <div className="space-y-2.5">
            {!isVerified && (
              <>
                <Button
                  type="button"
                  className="w-full"
                  disabled={checking}
                  onClick={() => void handleCheckStatus()}
                >
                  {checking ? 'Checking Supabase status...' : 'I have verified my email'}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={resending || verificationCooldownSeconds > 0}
                  onClick={() => void handleResend()}
                >
                  {verificationCooldownSeconds > 0
                    ? `Resend available in ${verificationCooldownSeconds}s`
                    : resending
                      ? 'Sending...'
                      : 'Resend verification email'}
                </Button>
              </>
            )}

            <Link to={redirectTarget} className="block">
              <Button variant={isVerified ? 'default' : 'ghost'} className="w-full">
                {redirectTarget.startsWith('/auth/accept-invite')
                  ? 'Continue to invitation'
                  : 'Continue to dashboard'}
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
