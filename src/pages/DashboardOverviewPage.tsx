import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MailCheck } from 'lucide-react';
import type {
  ActivityEvent,
  DashboardOverviewData,
  PaginatedResult,
} from '../../packages/shared/src/index.ts';
import { DashboardLayout } from '../components/DashboardLayout.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiClient } from '../services/api.ts';

function formatConnectionStatus(status: DashboardOverviewData['connectionStatus'] | undefined): string {
  switch (status) {
    case 'connected':
      return 'Connected';
    case 'connecting':
      return 'Connecting';
    case 'pending':
      return 'Pending';
    case 'action_required':
      return 'Action Required';
    case 'expired':
      return 'Connection Expired';
    case 'error':
      return 'Error';
    case 'disconnected':
      return 'Disconnected';
    default:
      return 'Not Connected';
  }
}

export function DashboardOverviewPage() {
  const { tenant, authUser } = useAuth();
  const [overview, setOverview] = useState<DashboardOverviewData | null>(null);
  const [activity, setActivity] = useState<PaginatedResult<ActivityEvent> | null>(null);
  const [activityPage, setActivityPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async (tenantId: string, page: number) => {
    setLoading(true);
    setError(null);
    try {
      const [overviewRes, activityRes] = await Promise.all([
        apiClient.getDashboardOverview(tenantId),
        apiClient.getDashboardActivity(page, 5, tenantId),
      ]);
      setOverview(overviewRes);
      setActivity(activityRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard overview');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!tenant?.id) return;
    void loadDashboard(tenant.id, activityPage);
  }, [tenant?.id, activityPage, loadDashboard]);

  return (
    <DashboardLayout>
      <div className="space-y-4 sm:space-y-8">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
              Overview
            </h1>
            <p className="hidden sm:block mt-1 text-sm text-slate-600">
              Real-time workspace metrics and status for {tenant?.name || 'your organization'}.
            </p>
          </div>
          <Link to="/dashboard/whatsapp-accounts" className="shrink-0">
            <Button className="whitespace-nowrap h-9 sm:h-10 px-3 sm:px-4 text-xs sm:text-sm gap-1.5">
              <span>WhatsApp</span>
              <span className="hidden sm:inline">Accounts</span>
              <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
            </Button>
          </Link>
        </div>

        {authUser && !authUser.emailVerified && (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <div className="flex items-start gap-3">
              <MailCheck className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" />
              <div>
                <p className="font-medium">Your email address is not verified</p>
                <p className="mt-0.5 text-amber-800">
                  Verify {authUser.email} to confirm account ownership and receive security
                  alerts.
                </p>
              </div>
            </div>
            <Link to="/verify-email" className="shrink-0">
              <Button variant="outline" size="sm">
                Verify Email
              </Button>
            </Link>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        {/* Statistics Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <Card>
            <CardHeader className="p-3.5 sm:p-6 pb-1 sm:pb-2 space-y-1">
              <CardDescription className="text-xs sm:text-sm">WhatsApp Accounts</CardDescription>
              <CardTitle className="text-2xl sm:text-3xl font-mono tabular-nums pt-0.5 sm:pt-1">
                {loading ? '—' : overview?.whatsappAccounts ?? 0}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3.5 pt-0 sm:p-6 sm:pt-0">
              <p className="text-[11px] sm:text-xs text-slate-500 line-clamp-1">Registered accounts</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="p-3.5 sm:p-6 pb-1 sm:pb-2 space-y-1">
              <CardDescription className="text-xs sm:text-sm">Active Bots</CardDescription>
              <CardTitle className="text-2xl sm:text-3xl font-mono tabular-nums pt-0.5 sm:pt-1">
                {loading ? '—' : overview?.activeBots ?? 0}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3.5 pt-0 sm:p-6 sm:pt-0">
              <p className="text-[11px] sm:text-xs text-slate-500 line-clamp-1">Active AI bots</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="p-3.5 sm:p-6 pb-1 sm:pb-2 space-y-1">
              <CardDescription className="text-xs sm:text-sm">Messages Sent</CardDescription>
              <CardTitle className="text-2xl sm:text-3xl font-mono tabular-nums pt-0.5 sm:pt-1">
                {loading ? '—' : overview?.messagesSent ?? 0}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3.5 pt-0 sm:p-6 sm:pt-0">
              <p className="text-[11px] sm:text-xs text-slate-500 line-clamp-1">Outbound deliveries</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="p-3.5 sm:p-6 pb-1 sm:pb-2 space-y-1">
              <CardDescription className="text-xs sm:text-sm">Messages Received</CardDescription>
              <CardTitle className="text-2xl sm:text-3xl font-mono tabular-nums pt-0.5 sm:pt-1">
                {loading ? '—' : overview?.messagesReceived ?? 0}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3.5 pt-0 sm:p-6 sm:pt-0">
              <p className="text-[11px] sm:text-xs text-slate-500 line-clamp-1">Inbound messages</p>
            </CardContent>
          </Card>
        </div>

        {/* WhatsApp Connection Card & Subscription Card */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
          <Card>
            <CardHeader className="p-4 sm:p-6 pb-3 sm:pb-4">
              <CardTitle>WhatsApp Connection</CardTitle>
              <CardDescription className="text-xs sm:text-sm">
                Manage your Meta WhatsApp Business Account onboarding.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0 space-y-4">
              <div className="divide-y divide-slate-200 text-sm">
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-500">Connection Status</span>
                  <span className="font-medium text-slate-900">
                    {loading ? 'Checking...' : formatConnectionStatus(overview?.connectionStatus)}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-500">Connected Accounts</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {loading ? '—' : overview?.connectedAccounts ?? 0}
                  </span>
                </div>
              </div>
              <Link to="/dashboard/whatsapp-accounts" className="inline-block">
                <Button>
                  <span>
                    {(overview?.connectedAccounts ?? 0) > 0
                      ? 'Manage WhatsApp'
                      : 'Connect WhatsApp'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="p-4 sm:p-6 pb-3 sm:pb-4">
              <CardTitle>Team &amp; Shared Inbox</CardTitle>
              <CardDescription className="text-xs sm:text-sm">
                Manage workspace operators, AI handover, and active bot capacity.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0 space-y-4">
              <div className="divide-y divide-slate-200 text-sm">
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-500">Workspace Status</span>
                  <span className="font-medium text-emerald-700 capitalize">
                    {overview?.tenantStatus || tenant?.status || 'active'}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-500">Active Members</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {loading ? '—' : overview?.memberCount ?? 1}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-500">Active AI Bots</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {loading ? '—' : overview?.activeBots ?? 0}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link to="/dashboard/inbox" className="inline-block">
                  <Button variant="outline">Open Shared Inbox</Button>
                </Link>
                <Link to="/dashboard/team" className="inline-block">
                  <Button variant="ghost">Manage Team</Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Recent Activity */}
        <Card>
          <CardHeader className="p-4 sm:p-6 pb-3 sm:pb-4">
            <CardTitle>Recent Activity</CardTitle>
            <CardDescription className="text-xs sm:text-sm">
              Audit events recorded for {tenant?.name || 'this workspace'}.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0 space-y-4">
            {loading ? (
              <div className="space-y-2.5">
                <div className="h-4 w-64 max-w-full rounded bg-slate-200 animate-pulse" />
                <div className="h-4 w-48 max-w-full rounded bg-slate-100 animate-pulse" />
              </div>
            ) : !activity || activity.items.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">
                No workspace activity has been recorded yet.
              </p>
            ) : (
              <>
                <div className="divide-y divide-slate-200 text-sm">
                  {activity.items.map((item) => (
                    <div
                      key={item.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
                    >
                      <div>
                        <p className="font-medium text-slate-900">{item.summary}</p>
                        <p className="text-xs font-mono text-slate-500">{item.action}</p>
                      </div>
                      <span className="text-xs font-mono text-slate-500 tabular-nums">
                        {new Date(item.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>

                {activity.pagination.totalPages > 1 && (
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
                    <span>
                      Page {activity.pagination.page} of {activity.pagination.totalPages}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={activityPage <= 1}
                        onClick={() => setActivityPage((p) => Math.max(1, p - 1))}
                      >
                        Previous
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={activityPage >= activity.pagination.totalPages}
                        onClick={() => setActivityPage((p) => p + 1)}
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
