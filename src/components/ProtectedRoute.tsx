import React from 'react';
import { ShieldAlert, Wrench } from 'lucide-react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.tsx';
import { Button } from './ui/button.tsx';

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const {
    authReady,
    authUser,
    userProfile,
    tenant,
    isSuperAdmin,
    platformNotice,
    loadingWorkspace,
    workspaceError,
    refreshWorkspace,
    logout,
  } = useAuth();
  const location = useLocation();

  if (!authReady || (authUser && loadingWorkspace)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-sm space-y-3 rounded-xl border border-slate-200 bg-white p-6">
          <div className="h-4 w-32 rounded bg-slate-200 animate-pulse" />
          <div className="h-3 w-48 rounded bg-slate-100 animate-pulse" />
          <div className="h-9 w-full rounded-lg bg-slate-100 animate-pulse" />
        </div>
      </div>
    );
  }

  if (!authUser) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (workspaceError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">Workspace initialization paused</h2>
          <p className="text-sm text-slate-600">{workspaceError}</p>
          <div className="flex items-center gap-3">
            <Button onClick={() => void refreshWorkspace()}>Retry</Button>
            <Button variant="outline" onClick={() => void logout()}>
              Sign out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!isSuperAdmin && userProfile?.status === 'suspended') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Account suspended</h2>
              <p className="text-xs text-slate-500">Access temporarily disabled</p>
            </div>
          </div>
          <p className="text-sm text-slate-600">
            Your account ({userProfile.email}) has been suspended by the platform administrator. Contact support if you believe this is an error.
          </p>
          <Button variant="outline" onClick={() => void logout()}>
            Sign out
          </Button>
        </div>
      </div>
    );
  }

  if (!isSuperAdmin && tenant?.status === 'suspended') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Workspace suspended</h2>
              <p className="text-xs text-slate-500">{tenant.name}</p>
            </div>
          </div>
          <p className="text-sm text-slate-600">
            This workspace is currently suspended by the platform administrator. Please reach out to support to reactivate access.
          </p>
          <Button variant="outline" onClick={() => void logout()}>
            Sign out
          </Button>
        </div>
      </div>
    );
  }

  if (!isSuperAdmin && platformNotice?.maintenanceMode) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
              <Wrench className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Scheduled maintenance</h2>
              <p className="text-xs text-slate-500">We will be back shortly</p>
            </div>
          </div>
          <p className="text-sm text-slate-600">
            {platformNotice.announcementBanner?.trim() ||
              'Pingloom is undergoing brief maintenance to improve platform reliability. Please check back in a few minutes.'}
          </p>
          <div className="flex items-center gap-3">
            <Button onClick={() => void refreshWorkspace()}>Retry</Button>
            <Button variant="outline" onClick={() => void logout()}>
              Sign out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
