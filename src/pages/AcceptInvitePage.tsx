import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui/button.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiClient, setActiveTenantId } from '../services/api.ts';

export function AcceptInvitePage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() || '';
  const navigate = useNavigate();
  const { authReady, authUser, refreshWorkspace } = useAuth();

  const [status, setStatus] = useState<'idle' | 'accepting' | 'accepted' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [joinedRole, setJoinedRole] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady || !authUser || !token) return;
    let cancelled = false;

    const accept = async () => {
      setStatus('accepting');
      setErrorMessage(null);
      try {
        const { membership } = await apiClient.acceptTeamInvitation(token);
        if (cancelled) return;
        setActiveTenantId(membership.tenantId);
        await refreshWorkspace();
        if (cancelled) return;
        setJoinedRole(membership.role);
        setStatus('accepted');
      } catch (err) {
        if (cancelled) return;
        setErrorMessage(err instanceof Error ? err.message : 'Unable to accept workspace invitation.');
        setStatus('error');
      }
    };

    void accept();
    return () => {
      cancelled = true;
    };
  }, [authReady, authUser, token, refreshWorkspace]);

  if (!token) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-8 shadow-sm space-y-4 text-center">
          <AlertCircle className="h-10 w-10 text-red-500 mx-auto" />
          <h1 className="text-xl font-bold text-slate-900">Missing Invitation Token</h1>
          <p className="text-sm text-slate-600">
            This invitation link does not include a valid token. Please ask your workspace administrator to resend your invite link.
          </p>
          <Button className="w-full" onClick={() => navigate('/login')}>
            Return to Sign In
          </Button>
        </div>
      </div>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-8 shadow-sm text-center space-y-3">
          <Loader2 className="h-8 w-8 animate-spin text-emerald-600 mx-auto" />
          <p className="text-sm text-slate-600">Verifying session...</p>
        </div>
      </div>
    );
  }

  if (!authUser) {
    const redirectTarget = `/auth/accept-invite?token=${encodeURIComponent(token)}`;
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-8 shadow-sm space-y-5">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Accept Team Invitation</h1>
              <p className="text-xs text-slate-500">Sign in with the invited email address to join.</p>
            </div>
          </div>
          <p className="text-sm text-slate-600">
            To join this Pingloom workspace, sign in or create an account using the email address where this invitation was sent.
          </p>
          <div className="flex flex-col gap-2.5">
            <Button
              onClick={() =>
                navigate(`/login?redirect=${encodeURIComponent(redirectTarget)}`, {
                  state: {
                    from: {
                      pathname: '/auth/accept-invite',
                      search: `?token=${encodeURIComponent(token)}`,
                    },
                  },
                })
              }
            >
              Sign in to Accept
            </Button>
            <Button
              variant="outline"
              onClick={() => navigate(`/register?redirect=${encodeURIComponent(redirectTarget)}`)}
            >
              Create New Account
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-8 shadow-sm space-y-5 text-center">
        {status === 'accepting' || status === 'idle' ? (
          <>
            <Loader2 className="h-10 w-10 animate-spin text-emerald-600 mx-auto" />
            <h1 className="text-xl font-bold text-slate-900">Joining Workspace...</h1>
            <p className="text-sm text-slate-600">
              Validating your invitation token for <span className="font-medium text-slate-900">{authUser.email}</span>.
            </p>
          </>
        ) : status === 'accepted' ? (
          <>
            <CheckCircle2 className="h-10 w-10 text-emerald-600 mx-auto" />
            <h1 className="text-xl font-bold text-slate-900">Invitation Accepted</h1>
            <p className="text-sm text-slate-600">
              You have joined the workspace as <span className="font-semibold capitalize text-slate-900">{joinedRole}</span>.
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <Button className="flex-1" onClick={() => navigate('/dashboard/inbox')}>
                Open Shared Inbox
              </Button>
              <Button variant="outline" className="flex-1" onClick={() => navigate('/dashboard')}>
                Go to Dashboard
              </Button>
            </div>
          </>
        ) : (
          <>
            <AlertCircle className="h-10 w-10 text-red-500 mx-auto" />
            <h1 className="text-xl font-bold text-slate-900">Invitation Error</h1>
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
              {errorMessage}
            </p>
            <Button variant="outline" className="w-full" onClick={() => navigate('/dashboard')}>
              Return to Your Workspace
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
