import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.tsx';
import { ProtectedRoute } from './ProtectedRoute.tsx';

function AdminGuardInner({ children }: { children: React.ReactNode }) {
  const { authUser, isSuperAdmin } = useAuth();

  if (!authUser?.emailVerified) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-slate-900">Email verification required</h1>
              <p className="text-xs text-slate-500">Super Admin access check</p>
            </div>
          </div>
          <p className="text-sm text-slate-600">
            Verify your email address before opening the platform administration console.
          </p>
          <div className="flex items-center gap-3">
            <Link
              to="/verify-email"
              className="inline-flex h-10 items-center justify-center rounded-lg bg-emerald-700 px-4 text-sm font-medium text-white hover:bg-emerald-800 whitespace-nowrap"
            >
              Verify email
            </Link>
            <Link
              to="/dashboard"
              className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-900 hover:bg-slate-50 whitespace-nowrap"
            >
              Back to dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!isSuperAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-slate-900">Access denied</h1>
              <p className="text-xs text-slate-500">Platform Super Admin only</p>
            </div>
          </div>
          <p className="text-sm text-slate-600">
            This console is restricted to authorized platform administrators. Your current account ({authUser.email}) does not have Super Admin access.
          </p>
          <div>
            <Link
              to="/dashboard"
              className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-900 hover:bg-slate-50 whitespace-nowrap"
            >
              Return to dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

export function AdminRoute({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <AdminGuardInner>{children}</AdminGuardInner>
    </ProtectedRoute>
  );
}
