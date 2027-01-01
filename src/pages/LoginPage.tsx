import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo.tsx';
import { GoogleIcon } from '../components/GoogleIcon.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { Input } from '../components/ui/input.tsx';
import { Label } from '../components/ui/label.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { extractRedirectTarget } from '../lib/redirect.ts';

function formatAuthError(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code: string }).code)
      : '';
  const message = error instanceof Error ? error.message : '';
  const haystack = `${code} ${message}`.toLowerCase();

  if (haystack.includes('invalid_credentials') || haystack.includes('invalid login credentials')) {
    return 'Invalid email address or password.';
  }
  if (haystack.includes('email_not_confirmed') || haystack.includes('email not confirmed')) {
    return 'Your email address is not confirmed yet. Check your inbox for the verification link.';
  }
  if (
    haystack.includes('too_many_requests') ||
    haystack.includes('rate limit') ||
    haystack.includes('too many')
  ) {
    return 'Too many failed attempts. Please wait a moment and try again.';
  }
  if (haystack.includes('provider is not enabled') || haystack.includes('unsupported provider')) {
    return 'Google sign-in is not enabled yet. Enable the Google provider in the Supabase Dashboard, or sign in with email and password.';
  }
  return message || 'Unable to sign in. Please try again.';
}

export function LoginPage() {
  const { authUser, authReady, signInEmail, signInGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget = extractRedirectTarget(location.search, location.state, '/dashboard');
  const registerHref =
    redirectTarget !== '/dashboard'
      ? `/register?redirect=${encodeURIComponent(redirectTarget)}`
      : '/register';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (authReady && authUser) {
    return <Navigate to={redirectTarget} replace />;
  }

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await signInEmail(email.trim(), password, rememberMe);
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await signInGoogle(undefined, rememberMe);
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="sm:mx-auto sm:w-full sm:max-w-md mb-6 flex items-center justify-between">
        <Link to="/" aria-label="Pingloom home">
          <BrandLogo size="md" />
        </Link>
        <Link to={registerHref} className="text-sm font-medium text-emerald-700 hover:text-emerald-800">
          Create account
        </Link>
      </div>

      <Card className="sm:mx-auto sm:w-full sm:max-w-md">
        <CardHeader>
          <CardTitle className="text-xl">Sign in to your workspace</CardTitle>
          <CardDescription>
            Access your multi-tenant WhatsApp Cloud API, AI bot, and CRM workspace.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleEmailLogin(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="login-email">Email</Label>
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="login-password">Password</Label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
                >
                  Forgot Password?
                </Link>
              </div>
              <Input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                minLength={6}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              <span>Remember me on this browser</span>
            </label>

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? 'Signing in...' : 'Login'}
            </Button>
          </form>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white px-2 text-slate-500">or continue with</span>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            className="w-full gap-2.5"
            disabled={submitting}
            onClick={() => void handleGoogleLogin()}
          >
            <GoogleIcon className="h-4 w-4 shrink-0" />
            <span>Continue with Google</span>
          </Button>

          <p className="text-center text-xs text-slate-500">
            New to Pingloom?{' '}
            <Link to={registerHref} className="font-medium text-emerald-700 hover:text-emerald-800">
              Create an account
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
