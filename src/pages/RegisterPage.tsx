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

function formatRegisterError(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code: string }).code)
      : '';
  const message = error instanceof Error ? error.message : '';
  const haystack = `${code} ${message}`.toLowerCase();

  if (
    haystack.includes('user_already_exists') ||
    haystack.includes('already registered') ||
    haystack.includes('already been registered')
  ) {
    return 'An account with this email already exists. Please sign in instead.';
  }
  if (haystack.includes('weak_password') || haystack.includes('password should be at least')) {
    return 'Password does not meet minimum strength requirements (at least 8 characters with letters and numbers).';
  }
  if (haystack.includes('email_address_invalid') || haystack.includes('invalid email')) {
    return 'Please enter a valid email address.';
  }
  if (haystack.includes('signups not allowed') || haystack.includes('signup_disabled')) {
    return 'Email/Password sign-up is currently disabled in Supabase. Enable it under Authentication > Providers, or continue with Google.';
  }
  if (haystack.includes('too_many_requests') || haystack.includes('rate limit') || haystack.includes('too many')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (haystack.includes('provider is not enabled') || haystack.includes('unsupported provider')) {
    return 'Google sign-in is not enabled yet. Enable the Google provider in the Supabase Dashboard, or register with email and password.';
  }
  return message || 'Registration failed. Please try again.';
}

export function RegisterPage() {
  const { authUser, authReady, registerEmail, signInGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget = extractRedirectTarget(location.search, location.state, '/dashboard');
  const loginHref =
    redirectTarget !== '/dashboard'
      ? `/login?redirect=${encodeURIComponent(redirectTarget)}`
      : '/login';
  const verifyHref =
    redirectTarget !== '/dashboard'
      ? `/verify-email?redirect=${encodeURIComponent(redirectTarget)}`
      : '/verify-email';

  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (authReady && authUser) {
    return (
      <Navigate
        to={authUser.emailVerified ? redirectTarget : verifyHref}
        replace
      />
    );
  }

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (businessName.trim().length < 2) {
      setError('Business name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setError('Password must be at least 8 characters and include both letters and numbers.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Password and confirmation password do not match.');
      return;
    }
    if (!acceptedTerms) {
      setError('You must accept the Terms and Conditions to create an account.');
      return;
    }

    setSubmitting(true);
    try {
      await registerEmail({
        fullName: fullName.trim(),
        businessName: businessName.trim(),
        email: email.trim(),
        password,
      });
      navigate(verifyHref, { replace: true });
    } catch (err) {
      setError(formatRegisterError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleRegister = async () => {
    setError(null);
    if (!acceptedTerms) {
      setError('Please accept the Terms and Conditions before continuing.');
      return;
    }
    setSubmitting(true);
    try {
      await signInGoogle(businessName.trim() || undefined, true);
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setError(formatRegisterError(err));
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
        <Link to={loginHref} className="text-sm font-medium text-emerald-700 hover:text-emerald-800">
          Sign in
        </Link>
      </div>

      <Card className="sm:mx-auto sm:w-full sm:max-w-md">
        <CardHeader>
          <CardTitle className="text-xl">Create your business account</CardTitle>
          <CardDescription>
            Create your workspace for WhatsApp Cloud API messaging, AI bots, CRM, and shared inbox.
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

          <form onSubmit={(e) => void handleRegister(e)} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="register-fullname">Full Name</Label>
              <Input
                id="register-fullname"
                type="text"
                autoComplete="name"
                required
                placeholder="Amina Rahman"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="register-business">Business Name</Label>
              <Input
                id="register-business"
                type="text"
                autoComplete="organization"
                required
                placeholder="Northstar Logistics"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="register-email">Email Address</Label>
              <Input
                id="register-email"
                type="email"
                autoComplete="email"
                required
                placeholder="amina@northstar.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="register-password">Password</Label>
                <Input
                  id="register-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  placeholder="Min 8 chars + number"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="register-confirm-password">Confirm Password</Label>
                <Input
                  id="register-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              <span>
                I accept the Pingloom{' '}
                <Link to="/terms" className="font-medium text-emerald-700 hover:underline">
                  Terms of Service
                </Link>{' '}
                and{' '}
                <Link to="/privacy" className="font-medium text-emerald-700 hover:underline">
                  Privacy Policy
                </Link>{' '}
                for multi-tenant workspace processing.
              </span>
            </label>

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? 'Creating Account...' : 'Create Account'}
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
            onClick={() => void handleGoogleRegister()}
          >
            <GoogleIcon className="h-4 w-4 shrink-0" />
            <span>Continue with Google</span>
          </Button>

          <p className="text-center text-xs text-slate-500">
            Already have an account?{' '}
            <Link to={loginHref} className="font-medium text-emerald-700 hover:text-emerald-800">
              Sign in here
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
