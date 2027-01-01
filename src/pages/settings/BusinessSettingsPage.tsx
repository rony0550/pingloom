import React, { useEffect, useState } from 'react';
import { ArrowRight, AlertCircle, CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  getPlanEntitlements,
  type PaginatedResult,
  type TenantMembership,
} from '../../../packages/shared/src/index.ts';
import { PAYOZA_LOGO_SRC } from '../../components/billing/PayozaCheckoutModal.tsx';
import { SettingsShell } from '../../components/SettingsShell.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card.tsx';
import { Input } from '../../components/ui/input.tsx';
import { Label } from '../../components/ui/label.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiClient } from '../../services/api.ts';

export function BusinessSettingsPage() {
  const { tenant, membership, refreshWorkspace } = useAuth();

  const [workspaceName, setWorkspaceName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [businessEmail, setBusinessEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [country, setCountry] = useState('');
  const [timezone, setTimezone] = useState('UTC');

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [membersPage, setMembersPage] = useState<PaginatedResult<TenantMembership> | null>(null);
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!tenant) return;
    setWorkspaceName(tenant.name || '');
    setBusinessName(tenant.businessName || tenant.name || '');
    setBusinessEmail(tenant.businessEmail || '');
    setWebsite(tenant.website || '');
    setCountry(tenant.country || '');
    setTimezone(tenant.timezone || 'UTC');
  }, [tenant]);

  useEffect(() => {
    if (!tenant?.id) return;
    let active = true;
    apiClient
      .getTenantMembers(page, 10, tenant.id)
      .then((res) => {
        if (active) setMembersPage(res);
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      active = false;
    };
  }, [tenant?.id, page]);

  const canEdit = membership?.role === 'owner' || membership?.role === 'admin';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant?.id) return;
    setSaving(true);
    setSaveMessage(null);
    setSaveError(null);
    try {
      await apiClient.updateCurrentTenant(
        {
          name: workspaceName.trim(),
          businessName: businessName.trim(),
          businessEmail: businessEmail.trim(),
          website: website.trim(),
          country: country.trim(),
          timezone: timezone.trim(),
        },
        tenant.id,
      );
      await refreshWorkspace();
      setSaveMessage('Business and workspace settings saved.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save business settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsShell>
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Business & Workspace Information</CardTitle>
            <CardDescription>
              Configure tenant identity, contact details, and regional timezone.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="business-name">Business Name</Label>
                  <Input
                    id="business-name"
                    type="text"
                    disabled={!canEdit}
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="Northstar Logistics Ltd"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="workspace-name">Workspace Name</Label>
                  <Input
                    id="workspace-name"
                    type="text"
                    required
                    minLength={2}
                    disabled={!canEdit}
                    value={workspaceName}
                    onChange={(e) => setWorkspaceName(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="business-email">Business Email</Label>
                  <Input
                    id="business-email"
                    type="email"
                    disabled={!canEdit}
                    value={businessEmail}
                    onChange={(e) => setBusinessEmail(e.target.value)}
                    placeholder="support@company.com"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="business-website">Business Website</Label>
                  <Input
                    id="business-website"
                    type="url"
                    disabled={!canEdit}
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="https://company.com"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="business-timezone">Business Time Zone</Label>
                  <Input
                    id="business-timezone"
                    type="text"
                    disabled={!canEdit}
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    placeholder="America/New_York"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="business-country">Business Country</Label>
                  <Input
                    id="business-country"
                    type="text"
                    disabled={!canEdit}
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="United States"
                  />
                </div>
              </div>

              {saveMessage && (
                <p className="flex items-center gap-2 text-sm text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{saveMessage}</span>
                </p>
              )}

              {saveError && (
                <p role="alert" className="flex items-center gap-2 text-sm text-red-700">
                  <AlertCircle className="h-4 w-4" />
                  <span>{saveError}</span>
                </p>
              )}

              <Button type="submit" disabled={!canEdit || saving || !workspaceName.trim()}>
                {saving ? 'Saving...' : 'Save Business Settings'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              Subscription Plan · {getPlanEntitlements(tenant?.subscriptionPlan).label}
            </CardTitle>
            <CardDescription>
              {getPlanEntitlements(tenant?.subscriptionPlan).description}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {(() => {
              const limits = getPlanEntitlements(tenant?.subscriptionPlan);
              const rows = [
                { label: 'WhatsApp Numbers', value: limits.maxWhatsAppNumbers },
                { label: 'AI Bots', value: limits.maxAiBots },
                { label: 'Knowledge Bases', value: limits.maxKnowledgeBases },
                { label: 'Team Members', value: limits.maxTeamMembers },
                { label: 'CRM Contacts', value: limits.maxContacts.toLocaleString() },
              ];
              return (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {rows.map((row) => (
                    <div
                      key={row.label}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5"
                    >
                      <p className="text-xs text-slate-500">{row.label}</p>
                      <p className="mt-0.5 text-lg font-bold font-mono tabular-nums text-slate-900">
                        {row.value}
                      </p>
                    </div>
                  ))}
                </div>
              );
            })()}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-slate-100 pt-4">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={PAYOZA_LOGO_SRC}
                  alt="Payoza"
                  className="h-8 w-auto shrink-0 object-contain"
                />
                <p className="text-xs text-slate-600">
                  Upgrade your plan instantly using <strong className="text-slate-900">Pay with Payoza (USD Wallet)</strong> (funded via bKash, Payoneer, or Skrill).
                </p>
              </div>
              <Link
                to="/dashboard/settings/billing"
                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-800 transition-colors"
              >
                <span>Open Billing &amp; Pay</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Workspace Members</CardTitle>
            <CardDescription>
              Authorized members and RBAC roles assigned to {tenant?.name}.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-6 py-3">Member</th>
                    <th className="px-6 py-3">Email</th>
                    <th className="px-6 py-3">Role</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3 text-right">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {membersPage?.items.map((member) => (
                    <tr key={member.id}>
                      <td className="px-6 py-3.5 font-medium text-slate-900">{member.fullName}</td>
                      <td className="px-6 py-3.5 text-slate-600">{member.email}</td>
                      <td className="px-6 py-3.5 capitalize text-slate-900">{member.role}</td>
                      <td className="px-6 py-3.5 capitalize text-emerald-700">
                        {member.invitationStatus}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono text-xs text-slate-500 tabular-nums">
                        {new Date(member.joinedAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {membersPage && membersPage.pagination.totalPages > 1 && (
              <div className="flex items-center justify-between px-6 py-3 border-t border-slate-200 text-xs text-slate-500">
                <span>
                  Page {membersPage.pagination.page} of {membersPage.pagination.totalPages}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= membersPage.pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </SettingsShell>
  );
}
