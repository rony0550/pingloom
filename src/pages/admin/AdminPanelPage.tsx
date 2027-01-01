import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  AlertCircle,
  Lock,
} from 'lucide-react';
import type {
  AdminTenantListItem,
  AdminUserListItem,
  PlatformAdminRecord,
  PlatformAuditLogRecord,
  PlatformOverviewSummary,
  PlatformSettingsRecord,
  SubscriptionPlan,
} from '../../../packages/shared/src/index.ts';
import {
  ADMIN_NAV_ITEMS,
  AdminLayout,
  type AdminSection,
} from '../../components/AdminLayout.tsx';
import { Button } from '../../components/ui/button.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiClient, ApiClientError } from '../../services/api.ts';

type AdminTab = AdminSection;

const VALID_ADMIN_TABS = new Set<AdminTab>(ADMIN_NAV_ITEMS.map((item) => item.id));

const SECTION_SUBTITLES: Record<AdminTab, string> = {
  overview: 'High-level platform health, workspaces, users, and recent administrative activity.',
  workspaces: 'Inspect, upgrade, suspend, or manage every tenant workspace on the platform.',
  users: 'Search user accounts, verify status, and manage platform access.',
  settings: 'Control global signups, maintenance mode, default plan, and announcement banner.',
  admins: 'Grant or revoke platform super-admin privileges.',
  audit: 'Review the chronological trail of administrative actions.',
};

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed) || parsed <= 0) return 'System';
  return new Date(parsed).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError || err instanceof Error) {
    return err.message;
  }
  return fallback;
}

export function AdminPanelPage() {
  const { authUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab') as AdminTab | null;
  const activeTab: AdminTab = rawTab && VALID_ADMIN_TABS.has(rawTab) ? rawTab : 'overview';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const setActiveTab = useCallback(
    (tab: AdminTab) => {
      setError(null);
      if (tab === 'overview') {
        setSearchParams({}, { replace: true });
      } else {
        setSearchParams({ tab }, { replace: true });
      }
    },
    [setSearchParams],
  );

  const [overview, setOverview] = useState<PlatformOverviewSummary | null>(null);
  const [tenants, setTenants] = useState<AdminTenantListItem[]>([]);
  const [users, setUsers] = useState<AdminUserListItem[]>([]);
  const [settings, setSettings] = useState<PlatformSettingsRecord | null>(null);
  const [admins, setAdmins] = useState<PlatformAdminRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<PlatformAuditLogRecord[]>([]);

  const [tenantSearch, setTenantSearch] = useState('');
  const [tenantStatusFilter, setTenantStatusFilter] = useState('all');
  const [tenantPlanFilter, setTenantPlanFilter] = useState('all');

  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState('all');

  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmTenantId, setConfirmTenantId] = useState<string | null>(null);
  const [confirmUserId, setConfirmUserId] = useState<string | null>(null);
  const [confirmRemoveAdminId, setConfirmRemoveAdminId] = useState<string | null>(null);

  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const [draftSettings, setDraftSettings] = useState({
    allowNewSignups: true,
    maintenanceMode: false,
    defaultPlan: 'free' as SubscriptionPlan,
    announcementBanner: '',
  });

  const flashNotice = useCallback((message: string) => {
    setNotice(message);
    window.setTimeout(() => {
      setNotice((prev) => (prev === message ? null : prev));
    }, 4500);
  }, []);

  const loadOverview = useCallback(async () => {
    const data = await apiClient.getAdminOverview();
    setOverview(data);
    setSettings(data.settings);
    setDraftSettings({
      allowNewSignups: data.settings.allowNewSignups,
      maintenanceMode: data.settings.maintenanceMode,
      defaultPlan: data.settings.defaultPlan,
      announcementBanner: data.settings.announcementBanner,
    });
  }, []);

  const loadTenants = useCallback(async () => {
    const res = await apiClient.listAdminTenants({
      search: tenantSearch.trim() || undefined,
      status: tenantStatusFilter,
      plan: tenantPlanFilter,
    });
    setTenants(res.items);
  }, [tenantSearch, tenantStatusFilter, tenantPlanFilter]);

  const loadUsers = useCallback(async () => {
    const res = await apiClient.listAdminUsers({
      search: userSearch.trim() || undefined,
      status: userStatusFilter,
    });
    setUsers(res.items);
  }, [userSearch, userStatusFilter]);

  const loadSettings = useCallback(async () => {
    const data = await apiClient.getAdminSettings();
    setSettings(data);
    setDraftSettings({
      allowNewSignups: data.allowNewSignups,
      maintenanceMode: data.maintenanceMode,
      defaultPlan: data.defaultPlan,
      announcementBanner: data.announcementBanner,
    });
  }, []);

  const loadAdmins = useCallback(async () => {
    const res = await apiClient.listPlatformAdmins();
    setAdmins(res.items);
  }, []);

  const loadAuditLogs = useCallback(async () => {
    const res = await apiClient.listAdminAuditLogs(100);
    setAuditLogs(res.items);
  }, []);

  const refreshActiveTab = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (activeTab === 'overview') {
        await loadOverview();
      } else if (activeTab === 'workspaces') {
        await loadTenants();
      } else if (activeTab === 'users') {
        await loadUsers();
      } else if (activeTab === 'settings') {
        await loadSettings();
      } else if (activeTab === 'admins') {
        await loadAdmins();
      } else if (activeTab === 'audit') {
        await loadAuditLogs();
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load platform admin data'));
    } finally {
      setLoading(false);
    }
  }, [activeTab, loadOverview, loadTenants, loadUsers, loadSettings, loadAdmins, loadAuditLogs]);

  useEffect(() => {
    void refreshActiveTab();
  }, [refreshActiveTab]);

  const handleUpdateTenantPlan = async (tenant: AdminTenantListItem, nextPlan: SubscriptionPlan) => {
    if (tenant.subscriptionPlan === nextPlan) return;
    setBusyId(tenant.id);
    setError(null);
    try {
      await apiClient.updateAdminTenant(tenant.id, { subscriptionPlan: nextPlan });
      await Promise.all([loadTenants(), loadOverview()]);
      flashNotice(`Updated plan for "${tenant.name}" to ${nextPlan.toUpperCase()}.`);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to update workspace plan'));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleTenantStatus = async (tenant: AdminTenantListItem) => {
    const nextStatus = tenant.status === 'suspended' ? 'active' : 'suspended';
    setBusyId(tenant.id);
    setConfirmTenantId(null);
    setError(null);
    try {
      await apiClient.updateAdminTenant(tenant.id, { status: nextStatus });
      await Promise.all([loadTenants(), loadOverview()]);
      flashNotice(
        nextStatus === 'suspended'
          ? `Workspace "${tenant.name}" has been suspended.`
          : `Workspace "${tenant.name}" is now active.`,
      );
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to update workspace status'));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleUserStatus = async (user: AdminUserListItem) => {
    const nextStatus = user.status === 'suspended' ? 'active' : 'suspended';
    setBusyId(user.id);
    setConfirmUserId(null);
    setError(null);
    try {
      await apiClient.updateAdminUser(user.id, { status: nextStatus });
      await Promise.all([loadUsers(), loadOverview()]);
      flashNotice(
        nextStatus === 'suspended'
          ? `User ${user.email} has been suspended.`
          : `User ${user.email} has been reactivated.`,
      );
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to update user status'));
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setError(null);
    try {
      const updated = await apiClient.updateAdminSettings({
        allowNewSignups: draftSettings.allowNewSignups,
        maintenanceMode: draftSettings.maintenanceMode,
        defaultPlan: draftSettings.defaultPlan,
        announcementBanner: draftSettings.announcementBanner.trim(),
      });
      setSettings(updated);
      setOverview((prev) => (prev ? { ...prev, settings: updated } : prev));
      flashNotice('Platform settings saved.');
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to save platform settings'));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = newAdminEmail.trim().toLowerCase();
    if (!email) return;
    setBusyId('add-admin');
    setError(null);
    try {
      await apiClient.addPlatformAdmin(email);
      setNewAdminEmail('');
      await Promise.all([loadAdmins(), loadOverview()]);
      flashNotice(`Granted Super Admin access to ${email}.`);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to add platform admin'));
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveAdmin = async (admin: PlatformAdminRecord) => {
    setBusyId(admin.id);
    setConfirmRemoveAdminId(null);
    setError(null);
    try {
      await apiClient.removePlatformAdmin(admin.id);
      await Promise.all([loadAdmins(), loadOverview()]);
      flashNotice(`Revoked Super Admin access for ${admin.email}.`);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to remove platform admin'));
    } finally {
      setBusyId(null);
    }
  };

  const activeSectionMeta = ADMIN_NAV_ITEMS.find((item) => item.id === activeTab);

  return (
    <AdminLayout activeSection={activeTab} onSelectSection={setActiveTab}>
      <div className="space-y-4 sm:space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
              {activeSectionMeta?.label || 'Admin Console'}
            </h1>
            <p className="hidden sm:block mt-1 text-sm text-slate-500">
              {SECTION_SUBTITLES[activeTab]}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            aria-label="Refresh admin data"
            onClick={() => void refreshActiveTab()}
            disabled={loading}
            className="shrink-0 h-9 px-2.5 sm:px-3"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
        </div>

        {/* Feedback Banners */}
        {error && (
          <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" />
            <span>{notice}</span>
          </div>
        )}

        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {loading && !overview ? (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                {[1, 2, 3, 4].map((idx) => (
                  <div key={idx} className="h-24 rounded-xl border border-slate-200 bg-white animate-pulse" />
                ))}
              </div>
            ) : overview ? (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5">
                    <p className="text-xs font-medium text-slate-500 truncate">Total Workspaces</p>
                    <p className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900">
                      {overview.totalTenants}
                    </p>
                    <p className="mt-1 text-[11px] sm:text-xs text-slate-500 truncate">
                      {overview.activeTenants} active · {overview.suspendedTenants} susp.
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5">
                    <p className="text-xs font-medium text-slate-500 truncate">Total Users</p>
                    <p className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900">
                      {overview.totalUsers}
                    </p>
                    <p className="mt-1 text-[11px] sm:text-xs text-slate-500 truncate">
                      {overview.activeUsers} active · {overview.suspendedUsers} susp.
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5">
                    <p className="text-xs font-medium text-slate-500 truncate">Verified Accounts</p>
                    <p className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900">
                      {overview.verifiedUsers}
                    </p>
                    <p className="mt-1 text-[11px] sm:text-xs text-slate-500 truncate">
                      {overview.totalUsers > 0
                        ? `${Math.round((overview.verifiedUsers / overview.totalUsers) * 100)}% verified`
                        : 'No users yet'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5">
                    <p className="text-xs font-medium text-slate-500 truncate">Platform Admins</p>
                    <p className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900">
                      {overview.platformAdminsCount}
                    </p>
                    <p className="mt-1 text-[11px] sm:text-xs text-slate-500 truncate">
                      {overview.settings.maintenanceMode ? 'Maintenance ON' : 'Platform live'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900">Plan Distribution</h3>
                    <div className="space-y-2.5 text-sm">
                      {(['free', 'pro', 'enterprise'] as SubscriptionPlan[]).map((plan) => (
                        <div key={plan} className="flex items-center justify-between border-b border-slate-100 pb-2 last:border-0 last:pb-0">
                          <span className="capitalize text-slate-700">{plan}</span>
                          <span className="font-mono tabular-nums font-semibold text-slate-900">
                            {overview.planBreakdown[plan] ?? 0}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900">Recent Admin Activity</h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab('audit')}
                        className="text-xs font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer"
                      >
                        View all logs
                      </button>
                    </div>
                    {overview.recentAuditLogs.length === 0 ? (
                      <p className="text-sm text-slate-500 py-4">No platform admin actions logged yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {overview.recentAuditLogs.slice(0, 6).map((log) => (
                          <div key={log.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                            <div className="min-w-0">
                              <p className="text-sm text-slate-800 truncate">{log.summary}</p>
                              <p className="text-xs text-slate-500 font-mono">
                                {log.action} · {log.actorEmail}
                              </p>
                            </div>
                            <span className="text-xs text-slate-400 font-mono shrink-0">
                              {formatDate(log.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : null}
          </div>
        )}

        {/* WORKSPACES TAB */}
        {activeTab === 'workspaces' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={tenantSearch}
                  onChange={(e) => setTenantSearch(e.target.value)}
                  placeholder="Search workspace name, slug, or owner email..."
                  className="w-full h-10 rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
              <select
                value={tenantStatusFilter}
                onChange={(e) => setTenantStatusFilter(e.target.value)}
                className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
              <select
                value={tenantPlanFilter}
                onChange={(e) => setTenantPlanFilter(e.target.value)}
                className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                <option value="all">All plans</option>
                <option value="free">Free</option>
                <option value="pro">Pro</option>
                <option value="enterprise">Enterprise</option>
              </select>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Workspace</th>
                      <th className="px-4 py-3">Owner</th>
                      <th className="px-4 py-3">Plan</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Created</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading && tenants.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                          Loading workspaces...
                        </td>
                      </tr>
                    ) : tenants.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                          No workspaces match your filters.
                        </td>
                      </tr>
                    ) : (
                      tenants.map((ws) => (
                        <tr key={ws.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{ws.name}</p>
                            <p className="text-xs font-mono text-slate-500">{ws.slug}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-slate-800">{ws.ownerName || '—'}</p>
                            <p className="text-xs text-slate-500">{ws.ownerEmail || ws.ownerId}</p>
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={ws.subscriptionPlan}
                              disabled={busyId === ws.id}
                              onChange={(e) =>
                                void handleUpdateTenantPlan(ws, e.target.value as SubscriptionPlan)
                              }
                              className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                            >
                              <option value="free">Free</option>
                              <option value="pro">Pro</option>
                              <option value="enterprise">Enterprise</option>
                            </select>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`text-xs font-medium capitalize ${
                                ws.status === 'suspended' ? 'text-rose-700' : 'text-emerald-700'
                              }`}
                            >
                              {ws.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs font-mono text-slate-500 whitespace-nowrap">
                            {formatDate(ws.createdAt)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {confirmTenantId === ws.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  size="sm"
                                  variant={ws.status === 'suspended' ? 'default' : 'destructive'}
                                  disabled={busyId === ws.id}
                                  onClick={() => void handleToggleTenantStatus(ws)}
                                >
                                  Confirm
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setConfirmTenantId(null)}
                                >
                                  Cancel
                                </Button>
                              </div>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busyId === ws.id}
                                onClick={() => setConfirmTenantId(ws.id)}
                              >
                                {ws.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* USERS TAB */}
        {activeTab === 'users' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search user name, email, or workspace..."
                  className="w-full h-10 rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
              <select
                value={userStatusFilter}
                onChange={(e) => setUserStatusFilter(e.target.value)}
                className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="invited">Invited</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">Workspace</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Last Login</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading && users.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                          Loading users...
                        </td>
                      </tr>
                    ) : users.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                          No users match your filters.
                        </td>
                      </tr>
                    ) : (
                      users.map((u) => {
                        const isSelf = u.id === authUser?.uid;
                        return (
                          <tr key={u.id} className="hover:bg-slate-50/60">
                            <td className="px-4 py-3">
                              <p className="font-medium text-slate-900">
                                {u.fullName || 'Unnamed user'}
                                {isSelf ? ' (You)' : ''}
                              </p>
                              <p className="text-xs text-slate-500">
                                {u.email} · {u.emailVerified ? 'Verified' : 'Unverified'}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <p className="text-slate-800">{u.workspaceName || '—'}</p>
                              <p className="text-xs text-slate-500 capitalize">
                                {u.role} {u.workspaceStatus ? `· ${u.workspaceStatus}` : ''}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`text-xs font-medium capitalize ${
                                  u.status === 'suspended'
                                    ? 'text-rose-700'
                                    : u.status === 'invited'
                                      ? 'text-amber-700'
                                      : 'text-emerald-700'
                                }`}
                              >
                                {u.status}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-xs font-mono text-slate-500 whitespace-nowrap">
                              {formatDate(u.lastLoginAt)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {isSelf ? (
                                <span className="text-xs text-slate-400">Protected</span>
                              ) : confirmUserId === u.id ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <Button
                                    size="sm"
                                    variant={u.status === 'suspended' ? 'default' : 'destructive'}
                                    disabled={busyId === u.id}
                                    onClick={() => void handleToggleUserStatus(u)}
                                  >
                                    Confirm
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setConfirmUserId(null)}
                                  >
                                    Cancel
                                  </Button>
                                </div>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busyId === u.id}
                                  onClick={() => setConfirmUserId(u.id)}
                                >
                                  {u.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                                </Button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* SETTINGS TAB */}
        {activeTab === 'settings' && (
          <form onSubmit={handleSaveSettings} className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6 space-y-6">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Global Platform Settings</h3>
              <p className="mt-1 text-xs text-slate-500">
                Changes apply platform-wide and are recorded in the admin audit log.
              </p>
            </div>

            <div className="space-y-4">
              <label className="flex items-start justify-between gap-4 rounded-lg border border-slate-200 p-4 cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-slate-900">Allow new user signups</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    When disabled, new accounts cannot complete workspace onboarding.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={draftSettings.allowNewSignups}
                  onChange={(e) =>
                    setDraftSettings((prev) => ({ ...prev, allowNewSignups: e.target.checked }))
                  }
                  className="mt-1 h-4 w-4 accent-emerald-700"
                />
              </label>

              <label className="flex items-start justify-between gap-4 rounded-lg border border-slate-200 p-4 cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-slate-900">Maintenance mode</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Signal scheduled maintenance across the platform.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={draftSettings.maintenanceMode}
                  onChange={(e) =>
                    setDraftSettings((prev) => ({ ...prev, maintenanceMode: e.target.checked }))
                  }
                  className="mt-1 h-4 w-4 accent-emerald-700"
                />
              </label>

              <div className="space-y-1.5">
                <label htmlFor="default-plan" className="block text-sm font-medium text-slate-900">
                  Default plan for new workspaces
                </label>
                <select
                  id="default-plan"
                  value={draftSettings.defaultPlan}
                  onChange={(e) =>
                    setDraftSettings((prev) => ({
                      ...prev,
                      defaultPlan: e.target.value as SubscriptionPlan,
                    }))
                  }
                  className="w-full h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                >
                  <option value="free">Free</option>
                  <option value="pro">Pro</option>
                  <option value="enterprise">Enterprise</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="banner-text" className="block text-sm font-medium text-slate-900">
                  Platform announcement banner
                </label>
                <textarea
                  id="banner-text"
                  rows={3}
                  maxLength={300}
                  value={draftSettings.announcementBanner}
                  onChange={(e) =>
                    setDraftSettings((prev) => ({ ...prev, announcementBanner: e.target.value }))
                  }
                  placeholder="Optional notice shown to workspace users (max 300 characters)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
                <p className="text-xs text-slate-400 font-mono text-right">
                  {draftSettings.announcementBanner.length}/300
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <p className="text-xs text-slate-500">
                {settings ? `Last updated by ${settings.updatedBy} · ${formatDate(settings.updatedAt)}` : ''}
              </p>
              <Button type="submit" disabled={savingSettings}>
                {savingSettings ? 'Saving...' : 'Save settings'}
              </Button>
            </div>
          </form>
        )}

        {/* ADMINS TAB */}
        {activeTab === 'admins' && (
          <div className="space-y-5 max-w-3xl">
            <form
              onSubmit={handleAddAdmin}
              className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row gap-3 items-stretch sm:items-end"
            >
              <div className="flex-1 space-y-1.5">
                <label htmlFor="new-admin-email" className="block text-sm font-medium text-slate-900">
                  Grant Super Admin access
                </label>
                <input
                  id="new-admin-email"
                  type="email"
                  required
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                  placeholder="admin@example.com"
                  className="w-full h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
              <Button type="submit" disabled={busyId === 'add-admin'}>
                <UserPlus className="h-4 w-4" />
                Add admin
              </Button>
            </form>

            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Admin Email</th>
                      <th className="px-4 py-3">Source</th>
                      <th className="px-4 py-3">Added By</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {admins.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                          No admins found.
                        </td>
                      </tr>
                    ) : (
                      admins.map((admin) => {
                        const isSelf =
                          admin.uid === authUser?.uid ||
                          admin.email.toLowerCase() === (authUser?.email || '').toLowerCase();
                        const isLocked = admin.source === 'env' || isSelf;
                        return (
                          <tr key={admin.id} className="hover:bg-slate-50/60">
                            <td className="px-4 py-3">
                              <p className="font-medium text-slate-900">
                                {admin.email}
                                {isSelf ? ' (You)' : ''}
                              </p>
                              <p className="text-xs font-mono text-slate-500">
                                {admin.uid ? `UID: ${admin.uid.slice(0, 12)}…` : 'Awaiting sign-in'}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600 capitalize">
                              {admin.source === 'env' ? 'Primary config' : 'Database'}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-500">
                              {admin.addedByEmail} · {formatDate(admin.createdAt)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {isLocked ? (
                                <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                                  <Lock className="h-3.5 w-3.5" />
                                  {admin.source === 'env' ? 'Locked' : 'Current'}
                                </span>
                              ) : confirmRemoveAdminId === admin.id ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <Button
                                    size="sm"
                                    variant="destructive"
                                    disabled={busyId === admin.id}
                                    onClick={() => void handleRemoveAdmin(admin)}
                                  >
                                    Confirm
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setConfirmRemoveAdminId(null)}
                                  >
                                    Cancel
                                  </Button>
                                </div>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busyId === admin.id}
                                  onClick={() => setConfirmRemoveAdminId(admin.id)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Remove
                                </Button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* AUDIT LOGS TAB */}
        {activeTab === 'audit' && (
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Target</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading && auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        Loading audit logs...
                      </td>
                    </tr>
                  ) : auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        No audit log entries yet.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 text-xs font-mono text-slate-500 whitespace-nowrap">
                          {formatDate(log.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-xs font-mono font-medium text-slate-800 whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                          {log.targetType} · <span className="font-mono">{log.targetId.slice(0, 14)}</span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">{log.actorEmail}</td>
                        <td className="px-4 py-3 text-sm text-slate-800">{log.summary}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
