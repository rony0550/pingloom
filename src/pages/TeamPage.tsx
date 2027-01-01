import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Mail,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Send,
  Shield,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type {
  AgentNotificationPreferenceRecord,
  AgentPresenceRecord,
  AgentPresenceStatus,
  TeamRole,
  TenantInvitationRecord,
  TenantMembership,
} from '../../packages/shared/src/index.ts';
import { DashboardLayout } from '../components/DashboardLayout.tsx';
import { Button } from '../components/ui/button.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiClient } from '../services/api.ts';

const PRESENCE_STYLES: Record<AgentPresenceStatus, { label: string; dot: string; badge: string }> = {
  online: { label: 'Online', dot: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  away: { label: 'Away', dot: 'bg-amber-400', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  busy: { label: 'Busy', dot: 'bg-rose-500', badge: 'bg-rose-50 text-rose-700 border-rose-200' },
  offline: { label: 'Offline', dot: 'bg-slate-400', badge: 'bg-slate-100 text-slate-600 border-slate-200' },
};

export function TeamPage() {
  const { tenant, membership, authUser } = useAuth();
  const [members, setMembers] = useState<TenantMembership[]>([]);
  const [invitations, setInvitations] = useState<TenantInvitationRecord[]>([]);
  const [presenceList, setPresenceList] = useState<AgentPresenceRecord[]>([]);
  const [notifPrefs, setNotifPrefs] = useState<AgentNotificationPreferenceRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Exclude<TeamRole, 'owner'>>('agent');
  const [inviting, setInviting] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [lastDevUrl, setLastDevUrl] = useState<string | null>(null);
  const [copiedInviteUrl, setCopiedInviteUrl] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [updatingPresence, setUpdatingPresence] = useState(false);

  const canManage = membership?.role === 'owner' || membership?.role === 'admin';

  const fetchData = useCallback(async () => {
    if (!tenant) return;
    try {
      setLoading(true);
      setError(null);
      const [mRes, iRes, pRes, npRes] = await Promise.all([
        apiClient.listTeamMembers(),
        apiClient.listTeamInvitations(),
        apiClient.getTeamPresence(),
        apiClient.getAgentNotificationPreferences(),
      ]);
      setMembers(mRes.members);
      setInvitations(iRes.invitations);
      setPresenceList(pRes.presence);
      setNotifPrefs(npRes.preferences);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load team data');
    } finally {
      setLoading(false);
    }
  }, [tenant]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const myPresence =
    presenceList.find((p) => p.userId === authUser?.uid)?.status ?? 'offline';

  const handlePresenceChange = async (status: AgentPresenceStatus) => {
    try {
      setUpdatingPresence(true);
      setError(null);
      await apiClient.updateTeamPresence(status);
      setSuccessMsg(`Presence status updated to ${status}.`);
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update presence');
    } finally {
      setUpdatingPresence(false);
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    try {
      setInviting(true);
      setError(null);
      const res = await apiClient.createTeamInvitation({
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      setSuccessMsg(
        res.emailSent
          ? `Invitation email sent to ${res.invitation.email}.`
          : `Invitation link generated for ${res.invitation.email}. Copy and share the invite link below.`,
      );
      if (res.devInviteUrl) {
        setLastDevUrl(res.devInviteUrl);
        setCopiedInviteUrl(false);
      }
      setInviteEmail('');
      setShowInviteModal(false);
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send invitation');
    } finally {
      setInviting(false);
    }
  };

  const handleResendInvite = async (invitationId: string) => {
    try {
      setError(null);
      const res = await apiClient.resendTeamInvitation(invitationId);
      setSuccessMsg(
        res.emailSent
          ? `Invitation email resent to ${res.invitation.email}.`
          : `Invitation link refreshed for ${res.invitation.email}. Share the updated link below.`,
      );
      if (res.devInviteUrl) {
        setLastDevUrl(res.devInviteUrl);
        setCopiedInviteUrl(false);
      }
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resend invitation');
    }
  };

  const handleRevokeInvitation = async (invId: string) => {
    try {
      setError(null);
      await apiClient.revokeTeamInvitation(invId);
      setSuccessMsg('Invitation revoked.');
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke invitation');
    }
  };

  const handleUpdateRole = async (memberId: string, newRole: TeamRole) => {
    try {
      setBusyMemberId(memberId);
      setError(null);
      await apiClient.updateTeamMemberRole(memberId, newRole);
      setSuccessMsg('Member role updated.');
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role');
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleToggleStatus = async (member: TenantMembership) => {
    const nextStatus = member.invitationStatus === 'active' ? 'suspended' : 'active';
    try {
      setBusyMemberId(member.userId);
      setError(null);
      await apiClient.updateTeamMemberStatus(member.userId, nextStatus);
      setSuccessMsg(
        nextStatus === 'suspended'
          ? `${member.fullName} has been suspended.`
          : `${member.fullName} has been reactivated.`,
      );
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update member status');
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    try {
      setBusyMemberId(memberId);
      setError(null);
      await apiClient.removeTeamMember(memberId);
      setConfirmRemoveId(null);
      setSuccessMsg('Member removed from workspace.');
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove member');
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleTogglePref = async (
    key: 'emailAlerts' | 'inAppAlerts' | 'mentionAlerts' | 'assignmentAlerts',
  ) => {
    if (!notifPrefs) return;
    try {
      setError(null);
      const res = await apiClient.updateAgentNotificationPreferences({
        [key]: !notifPrefs[key],
      });
      setNotifPrefs(res.preferences);
      setSuccessMsg('Alert preferences updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update alert preferences');
    }
  };

  const copyDevInvite = async () => {
    if (!lastDevUrl) return;
    try {
      await navigator.clipboard.writeText(lastDevUrl);
      setCopiedInviteUrl(true);
    } catch {
      setError('Clipboard copy unavailable; please copy the link manually.');
    }
  };

  const pendingInvitations = invitations.filter((i) => i.status === 'pending');

  return (
    <DashboardLayout>
      <div className="space-y-4 sm:space-y-6">
        <div className="space-y-2.5 sm:space-y-0 sm:flex sm:items-center sm:justify-between sm:gap-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
                Team
                <span className="hidden sm:inline"> Management</span>
              </h1>
              <p className="hidden sm:block text-sm text-slate-500">
                Manage workspace members, RBAC permissions, invitations, and live agent availability.
              </p>
            </div>
            {canManage && (
              <Button
                onClick={() => setShowInviteModal(true)}
                className="sm:hidden gap-1.5 h-9 px-3 text-xs whitespace-nowrap shrink-0"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Invite</span>
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs">
              <span className={`h-2 w-2 rounded-full ${PRESENCE_STYLES[myPresence].dot}`} />
              <span className="text-slate-500">My status:</span>
              <select
                value={myPresence}
                disabled={updatingPresence}
                onChange={(e) => void handlePresenceChange(e.target.value as AgentPresenceStatus)}
                aria-label="My agent availability status"
                className="font-semibold text-slate-800 bg-transparent focus:outline-none"
              >
                <option value="online">Online</option>
                <option value="away">Away</option>
                <option value="busy">Busy</option>
                <option value="offline">Offline</option>
              </select>
            </div>
            {canManage && (
              <Button onClick={() => setShowInviteModal(true)} className="hidden sm:inline-flex gap-2">
                <UserPlus className="h-4 w-4" />
                Invite Member
              </Button>
            )}
          </div>
        </div>

        {error && (
          <div className="p-3.5 sm:p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm flex items-start sm:items-center justify-between gap-2">
            <div className="flex items-start sm:items-center gap-2 min-w-0">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0" />
              <span className="break-words">{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-xs font-semibold hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {successMsg && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-sm flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setSuccessMsg(null)}
              className="text-xs text-emerald-700 font-medium hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {lastDevUrl && (
          <div className="p-4 bg-sky-50 border border-sky-200 text-sky-900 rounded-xl text-sm space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold flex items-center gap-2">
                <Mail className="h-4 w-4 text-sky-600" />
                Shareable Invitation Link
              </p>
              <Button variant="outline" size="sm" onClick={() => void copyDevInvite()} className="gap-1.5">
                {copiedInviteUrl ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedInviteUrl ? 'Copied' : 'Copy Link'}
              </Button>
            </div>
            <div className="bg-white p-2.5 rounded-lg border border-sky-100 font-mono text-xs break-all select-all">
              {lastDevUrl}
            </div>
            <p className="text-xs text-sky-700">
              Share this link with your teammate. They must sign in with the invited email address to join this workspace.
            </p>
          </div>
        )}

        {/* Members Table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-emerald-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Workspace Members ({members.length})
              </h2>
            </div>
            <Button variant="outline" size="sm" onClick={() => void fetchData()} className="gap-1.5">
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>

          {loading ? (
            <div className="p-12 text-center text-sm text-slate-500">Loading team members...</div>
          ) : members.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">No team members found.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                    <th className="py-3 px-6">Member</th>
                    <th className="py-3 px-6">Role</th>
                    <th className="py-3 px-6">Availability &amp; Load</th>
                    <th className="py-3 px-6">Account Status</th>
                    <th className="py-3 px-6">Joined</th>
                    {canManage && <th className="py-3 px-6 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {members.map((m) => {
                    const presence = presenceList.find((p) => p.userId === m.userId);
                    const pStatus: AgentPresenceStatus = presence?.status ?? 'offline';
                    const pStyle = PRESENCE_STYLES[pStatus];
                    const isSelf = m.userId === authUser?.uid;
                    const isConfirmingRemove = confirmRemoveId === m.userId;

                    return (
                      <tr key={m.id} className="hover:bg-slate-50/60">
                        <td className="py-4 px-6">
                          <div className="flex items-center gap-3">
                            <div className="h-9 w-9 rounded-full bg-emerald-100 text-emerald-800 font-semibold flex items-center justify-center text-sm shrink-0">
                              {(m.fullName || m.email || 'U')[0].toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 truncate">
                                {m.fullName || 'Workspace Member'}
                                {isSelf && (
                                  <span className="ml-2 text-[11px] font-medium text-emerald-700">
                                    (You)
                                  </span>
                                )}
                              </p>
                              <p className="text-xs text-slate-500 truncate">{m.email || m.userId}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-4 px-6">
                          {canManage && m.role !== 'owner' && !isSelf ? (
                            <select
                              value={m.role}
                              disabled={busyMemberId === m.userId}
                              onChange={(e) => void handleUpdateRole(m.userId, e.target.value as TeamRole)}
                              className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white font-medium text-slate-800"
                            >
                              <option value="admin">Admin</option>
                              <option value="manager">Manager</option>
                              <option value="agent">Agent</option>
                              <option value="viewer">Viewer</option>
                            </select>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-800 capitalize">
                              {m.role}
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-6">
                          <div className="flex flex-col gap-1">
                            <span
                              className={`inline-flex items-center gap-1.5 w-fit px-2 py-0.5 rounded-full text-xs font-medium border ${pStyle.badge}`}
                            >
                              <span className={`h-1.5 w-1.5 rounded-full ${pStyle.dot}`} />
                              {pStyle.label}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {presence?.openCount ?? 0} open · {presence?.assignedCount ?? 0} total assigned
                            </span>
                          </div>
                        </td>
                        <td className="py-4 px-6">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${
                              m.invitationStatus === 'active'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {m.invitationStatus}
                          </span>
                        </td>
                        <td className="py-4 px-6 text-xs text-slate-500">
                          {new Date(m.joinedAt || m.createdAt).toLocaleDateString()}
                        </td>
                        {canManage && (
                          <td className="py-4 px-6 text-right">
                            {m.role !== 'owner' && !isSelf && (
                              <div className="inline-flex items-center gap-1.5 justify-end">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={busyMemberId === m.userId}
                                  onClick={() => void handleToggleStatus(m)}
                                  title={
                                    m.invitationStatus === 'active'
                                      ? 'Suspend member access'
                                      : 'Reactivate member access'
                                  }
                                  className="gap-1 text-xs"
                                >
                                  {m.invitationStatus === 'active' ? (
                                    <>
                                      <PauseCircle className="h-3.5 w-3.5 text-amber-600" />
                                      Suspend
                                    </>
                                  ) : (
                                    <>
                                      <PlayCircle className="h-3.5 w-3.5 text-emerald-600" />
                                      Activate
                                    </>
                                  )}
                                </Button>
                                {isConfirmingRemove ? (
                                  <div className="inline-flex items-center gap-1">
                                    <Button
                                      size="sm"
                                      disabled={busyMemberId === m.userId}
                                      onClick={() => void handleRemoveMember(m.userId)}
                                      className="bg-red-600 hover:bg-red-700 text-white text-xs"
                                    >
                                      Confirm
                                    </Button>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => setConfirmRemoveId(null)}
                                      className="text-xs"
                                    >
                                      Cancel
                                    </Button>
                                  </div>
                                ) : (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setConfirmRemoveId(m.userId)}
                                    title="Remove member"
                                    className="text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Pending Invitations */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              Pending Invitations ({pendingInvitations.length})
            </h2>
          </div>
          {pendingInvitations.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No pending invitations right now.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {pendingInvitations.map((inv) => (
                <div
                  key={inv.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <Clock className="h-5 w-5 text-amber-500 shrink-0" />
                    <div>
                      <p className="text-sm font-medium text-slate-900">{inv.email}</p>
                      <p className="text-xs text-slate-500">
                        Role: <span className="font-semibold uppercase">{inv.role}</span> · Expires{' '}
                        {new Date(inv.expiresAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void handleResendInvite(inv.id)}
                        className="gap-1.5 text-xs"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Refresh &amp; Copy Link
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void handleRevokeInvitation(inv.id)}
                        className="text-red-600 hover:bg-red-50 border-red-200 text-xs"
                      >
                        Revoke
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Agent Notification Preferences */}
        {notifPrefs && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-emerald-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Inbox Alert Preferences
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(
                [
                  { key: 'inAppAlerts', label: 'In-App Inbox Alerts' },
                  { key: 'assignmentAlerts', label: 'Chat Assignment Alerts' },
                  { key: 'mentionAlerts', label: '@Mention Alerts' },
                  { key: 'emailAlerts', label: 'Email Digests' },
                ] as const
              ).map((item) => {
                const enabled = notifPrefs[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => void handleTogglePref(item.key)}
                    className={`flex items-center justify-between p-3.5 rounded-xl border text-left transition-colors ${
                      enabled
                        ? 'bg-emerald-50/70 border-emerald-200 text-slate-900'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <span className="text-xs font-medium">{item.label}</span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                        enabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {enabled ? 'On' : 'Off'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Invite Modal */}
        {showInviteModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 shadow-xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <UserPlus className="h-5 w-5 text-emerald-600" />
                  Invite Team Member
                </h3>
                <button
                  type="button"
                  onClick={() => setShowInviteModal(false)}
                  className="text-slate-400 hover:text-slate-600 font-semibold text-sm p-1"
                  aria-label="Close invite modal"
                >
                  ✕
                </button>
              </div>
              <form onSubmit={handleSendInvite} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="colleague@company.com"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as Exclude<TeamRole, 'owner'>)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="admin">Admin (Full workspace &amp; team management)</option>
                    <option value="manager">Manager (Bots, KB &amp; inbox)</option>
                    <option value="agent">Agent (Shared inbox &amp; customer chats)</option>
                    <option value="viewer">Viewer (Read-only analytics &amp; inbox)</option>
                  </select>
                </div>
                <div className="flex justify-end gap-3 pt-2">
                  <Button type="button" variant="outline" onClick={() => setShowInviteModal(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={inviting}>
                    {inviting ? 'Sending...' : 'Create Invitation'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
