import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  Ban,
  CheckCircle2,
  Download,
  Loader2,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  ContactCustomFieldRecord,
  ContactOptInStatus,
  ContactRecord,
  ContactSortField,
  ContactSource,
  ContactStatsSummary,
  LeadStatusStageConfig,
  TagRecord,
  TenantMembership,
} from '../../packages/shared/src/index.ts';
import { DashboardLayout } from '../components/DashboardLayout.tsx';
import { CrmSubNav } from '../components/contacts/CrmSubNav.tsx';
import { CsvImportModal } from '../components/contacts/CsvImportModal.tsx';
import { Button } from '../components/ui/button.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { ApiClientError, apiClient } from '../services/api.ts';

function downloadCsvFile(fileName: string, csvText: string) {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function ContactsPage() {
  const { tenant, membership } = useAuth();
  const [contacts, setContacts] = useState<ContactRecord[]>([]);
  const [stats, setStats] = useState<ContactStatsSummary>({
    total: 0,
    optedIn: 0,
    optedOut: 0,
    blocked: 0,
    archived: 0,
    byLeadStatus: {},
  });
  const [stages, setStages] = useState<LeadStatusStageConfig[]>([]);
  const [tags, setTags] = useState<TagRecord[]>([]);
  const [customFields, setCustomFields] = useState<ContactCustomFieldRecord[]>([]);
  const [members, setMembers] = useState<TenantMembership[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Query & filter state
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [optInFilter, setOptInFilter] = useState<ContactOptInStatus | 'all'>('all');
  const [leadStatusFilter, setLeadStatusFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('');
  const [sourceFilter, setSourceFilter] = useState<ContactSource | 'all'>('all');
  const [agentFilter, setAgentFilter] = useState<string>('all');
  const [archivedFilter, setArchivedFilter] = useState<'exclude' | 'only' | 'all'>('exclude');
  const [sortBy, setSortBy] = useState<ContactSortField>('last_interaction');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({
    phoneNumber: '',
    displayName: '',
    email: '',
    companyName: '',
    location: '',
    leadStatus: 'NEW',
    assignedAgentId: '',
    optInStatus: 'unknown' as ContactOptInStatus,
    tagsText: '',
    notes: '',
  });

  const canManage =
    membership?.role === 'owner' ||
    membership?.role === 'admin' ||
    membership?.role === 'manager';

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const loadMetadata = useCallback(async () => {
    if (!tenant?.id) return;
    try {
      const [statsRes, pipelineRes, tagsRes, cfRes, membersRes] = await Promise.all([
        apiClient.getContactStats(tenant.id),
        apiClient.getContactPipeline(tenant.id),
        apiClient.listTags(tenant.id),
        apiClient.listCustomFields(tenant.id),
        apiClient.getTenantMembers(1, 50, tenant.id),
      ]);
      setStats(statsRes.stats);
      setStages(pipelineRes.stages);
      setTags(tagsRes.tags);
      setCustomFields(cfRes.fields);
      setMembers(membersRes.items);
    } catch {
      // Non-fatal metadata load
    }
  }, [tenant?.id]);

  const loadContacts = useCallback(async () => {
    if (!tenant?.id) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.getContacts(
        {
          page,
          limit: 25,
          search: debouncedSearch,
          optInStatus: optInFilter,
          leadStatus: leadStatusFilter,
          source: sourceFilter,
          assignedAgentId: agentFilter,
          tags: tagFilter ? [tagFilter] : [],
          archived: archivedFilter,
          sortBy,
          sortDir: sortBy === 'name' || sortBy === 'oldest' ? 'asc' : 'desc',
        },
        tenant.id,
      );
      setContacts(res.items);
      setTotalPages(res.pagination.totalPages);
      setTotalItems(res.pagination.total);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load contacts.');
    } finally {
      setLoading(false);
    }
  }, [
    tenant?.id,
    page,
    debouncedSearch,
    optInFilter,
    leadStatusFilter,
    sourceFilter,
    agentFilter,
    tagFilter,
    archivedFilter,
    sortBy,
  ]);

  useEffect(() => {
    void loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    void loadContacts();
  }, [loadContacts]);

  const toggleSelectAll = () => {
    if (selectedIds.length === contacts.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(contacts.map((c) => c.id));
    }
  };

  const toggleSelect = (contactId: string) => {
    setSelectedIds((prev) =>
      prev.includes(contactId) ? prev.filter((id) => id !== contactId) : [...prev, contactId],
    );
  };

  const handleCreateContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant?.id) return;
    setCreating(true);
    setError('');
    try {
      await apiClient.createContact(
        {
          phoneNumber: createForm.phoneNumber,
          displayName: createForm.displayName.trim() || null,
          email: createForm.email.trim() || null,
          companyName: createForm.companyName.trim() || null,
          location: createForm.location.trim() || null,
          leadStatus: createForm.leadStatus || 'NEW',
          assignedAgentId: createForm.assignedAgentId || null,
          optInStatus: createForm.optInStatus,
          tags: createForm.tagsText
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          notes: createForm.notes.trim() || null,
          source: 'manual',
        },
        tenant.id,
      );
      setShowCreateModal(false);
      setCreateForm({
        phoneNumber: '',
        displayName: '',
        email: '',
        companyName: '',
        location: '',
        leadStatus: 'NEW',
        assignedAgentId: '',
        optInStatus: 'unknown',
        tagsText: '',
        notes: '',
      });
      setNotice('Contact added to CRM directory.');
      await Promise.all([loadContacts(), loadMetadata()]);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to create contact.');
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateLeadStatus = async (contact: ContactRecord, nextStatus: string) => {
    if (!tenant?.id) return;
    setBusyId(contact.id);
    setError('');
    try {
      const res = await apiClient.updateContactLeadStatus(contact.id, nextStatus, tenant.id);
      setContacts((prev) => prev.map((c) => (c.id === contact.id ? res.contact : c)));
      void loadMetadata();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update lead status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateOptIn = async (contact: ContactRecord, optInStatus: ContactOptInStatus) => {
    if (!tenant?.id) return;
    setBusyId(contact.id);
    setError('');
    try {
      const res = await apiClient.updateContact(contact.id, { optInStatus }, tenant.id);
      setContacts((prev) => prev.map((c) => (c.id === contact.id ? res.contact : c)));
      void loadMetadata();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update consent status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleArchiveToggle = async (contact: ContactRecord) => {
    if (!tenant?.id) return;
    setBusyId(contact.id);
    setError('');
    try {
      if (contact.archivedAt) {
        await apiClient.restoreContact(contact.id, tenant.id);
        setNotice(`Restored ${contact.displayName || contact.phoneNumber}.`);
      } else {
        await apiClient.archiveContact(contact.id, tenant.id);
        setNotice(`Archived ${contact.displayName || contact.phoneNumber}.`);
      }
      await Promise.all([loadContacts(), loadMetadata()]);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update archive state.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteContact = async (contact: ContactRecord) => {
    if (!tenant?.id) return;
    setBusyId(contact.id);
    setError('');
    try {
      await apiClient.deleteContact(contact.id, tenant.id);
      setNotice(`Deleted ${contact.displayName || contact.phoneNumber}.`);
      setSelectedIds((prev) => prev.filter((id) => id !== contact.id));
      await Promise.all([loadContacts(), loadMetadata()]);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to delete contact.');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = async () => {
    if (!tenant?.id) return;
    setExporting(true);
    setError('');
    try {
      const res = await apiClient.exportContactsCsv(
        {
          search: debouncedSearch,
          optInStatus: optInFilter,
          leadStatus: leadStatusFilter,
          source: sourceFilter,
          assignedAgentId: agentFilter,
          tags: tagFilter ? [tagFilter] : [],
          archived: archivedFilter,
          ids: selectedIds.length > 0 ? selectedIds : undefined,
        },
        tenant.id,
      );
      downloadCsvFile(res.fileName, res.csv);
      setNotice(`Exported ${res.count} contact${res.count === 1 ? '' : 's'} to CSV.`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to export contacts.');
    } finally {
      setExporting(false);
    }
  };

  const stageColorMap = new Map(stages.map((s) => [s.key, s.color]));
  const tagColorMap = new Map(tags.map((t) => [t.name.toLowerCase(), t.color]));

  return (
    <DashboardLayout>
      <div className="space-y-4 sm:space-y-5">
        <div className="space-y-2.5 lg:space-y-0 lg:flex lg:items-center lg:justify-between lg:gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-slate-900 truncate">
                Contacts &amp; CRM
              </h1>
              <p className="hidden sm:block mt-1 text-sm text-slate-600">
                Manage customer profiles, lead stages, tags, custom fields, segments, and WhatsApp consent.
              </p>
            </div>
            <Button
              size="sm"
              onClick={() => setShowCreateModal(true)}
              className="lg:hidden whitespace-nowrap h-9 px-3 text-xs shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Contact</span>
            </Button>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 lg:overflow-visible lg:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void Promise.all([loadContacts(), loadMetadata()])}
              disabled={loading}
              className="shrink-0 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleExportCsv()}
              disabled={exporting}
              className="shrink-0 whitespace-nowrap"
            >
              {exporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>
                {selectedIds.length > 0 ? `Export (${selectedIds.length})` : 'Export CSV'}
              </span>
            </Button>
            {canManage && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowImportModal(true)}
                className="shrink-0 whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Import CSV</span>
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => setShowCreateModal(true)}
              className="hidden lg:inline-flex shrink-0 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Contact</span>
            </Button>
          </div>
        </div>

        <CrmSubNav />

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            { label: 'Total Contacts', value: stats.total, Icon: Users },
            { label: 'Opted In', value: stats.optedIn, Icon: CheckCircle2 },
            { label: 'Opted Out', value: stats.optedOut, Icon: ShieldCheck },
            { label: 'Blocked', value: stats.blocked, Icon: Ban },
          ].map(({ label, value, Icon }) => (
            <div key={label} className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4">
              <div className="flex items-center justify-between gap-1 text-xs text-slate-500">
                <span className="truncate">{label}</span>
                <Icon className="h-4 w-4 text-slate-400 shrink-0" />
              </div>
              <p className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-semibold text-slate-900 tabular-nums">{value}</p>
            </div>
          ))}
        </div>

        {/* Multi-Filter Toolbar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center gap-3">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, phone, email, company, or notes..."
                className="w-full h-9 pl-9 pr-3 text-sm rounded-lg border border-slate-200 bg-slate-50 text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
              />
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
              <select
                value={leadStatusFilter}
                onChange={(e) => {
                  setLeadStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by lead status"
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
              >
                <option value="all">All Stages</option>
                {stages.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>

              <select
                value={tagFilter}
                onChange={(e) => {
                  setTagFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by tag"
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
              >
                <option value="">All Tags</option>
                {tags.map((t) => (
                  <option key={t.id} value={t.name}>
                    {t.name}
                  </option>
                ))}
              </select>

              <select
                value={sourceFilter}
                onChange={(e) => {
                  setSourceFilter(e.target.value as ContactSource | 'all');
                  setPage(1);
                }}
                aria-label="Filter by source"
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
              >
                <option value="all">All Sources</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="manual">Manual</option>
                <option value="csv_import">CSV Import</option>
                <option value="api">API</option>
              </select>

              <select
                value={agentFilter}
                onChange={(e) => {
                  setAgentFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by assigned agent"
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
              >
                <option value="all">All Owners</option>
                <option value="unassigned">Unassigned</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.fullName || m.email}
                  </option>
                ))}
              </select>

              <select
                value={optInFilter}
                onChange={(e) => {
                  setOptInFilter(e.target.value as ContactOptInStatus | 'all');
                  setPage(1);
                }}
                aria-label="Filter by WhatsApp opt-in status"
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
              >
                <option value="all">All Consent</option>
                <option value="opted_in">Opted In</option>
                <option value="unknown">Unknown</option>
                <option value="opted_out">Opted Out</option>
              </select>

              <select
                value={archivedFilter}
                onChange={(e) => {
                  setArchivedFilter(e.target.value as 'exclude' | 'only' | 'all');
                  setPage(1);
                }}
                aria-label="Archive visibility"
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
              >
                <option value="exclude">Active Only</option>
                <option value="only">Archived Only</option>
                <option value="all">Active + Archived</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ContactSortField)}
                aria-label="Sort contacts"
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
              >
                <option value="last_interaction">Last Interaction</option>
                <option value="newest">Newest Created</option>
                <option value="oldest">Oldest Created</option>
                <option value="name">Name (A-Z)</option>
                <option value="lead_status">Lead Status</option>
              </select>
            </div>
          </div>
        </div>

        {notice && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice('')} className="text-emerald-700 hover:underline">
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Contacts Directory Table */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {loading && contacts.length === 0 ? (
            <div className="p-12 flex items-center justify-center gap-2 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
              <span className="text-sm">Loading contacts...</span>
            </div>
          ) : contacts.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <Users className="h-9 w-9 text-slate-300 mx-auto" />
              <div>
                <p className="text-sm font-medium text-slate-900">No contacts match your filters</p>
                <p className="mt-1 text-xs text-slate-500">
                  Add a contact manually, import from CSV, or connect WhatsApp inbound messaging.
                </p>
              </div>
              <div className="flex justify-center gap-2">
                <Button size="sm" onClick={() => setShowCreateModal(true)}>
                  Add Contact
                </Button>
                {canManage && (
                  <Button variant="outline" size="sm" onClick={() => setShowImportModal(true)}>
                    Import CSV
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 pl-4 pr-2 w-9">
                      <input
                        type="checkbox"
                        checked={contacts.length > 0 && selectedIds.length === contacts.length}
                        onChange={toggleSelectAll}
                        aria-label="Select all contacts"
                        className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                      />
                    </th>
                    <th className="py-3 px-3">Contact</th>
                    <th className="py-3 px-3">Lead Stage</th>
                    <th className="py-3 px-3">Tags</th>
                    <th className="py-3 px-3">WhatsApp Consent</th>
                    <th className="py-3 px-3">Owner & Source</th>
                    <th className="py-3 pr-4 pl-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {contacts.map((contact) => {
                    const isBusy = busyId === contact.id;
                    const display =
                      contact.displayName || contact.profileName || contact.phoneNumber;
                    const stageColor = stageColorMap.get(contact.leadStatus || 'NEW') || '#475569';

                    return (
                      <tr key={contact.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 pl-4 pr-2 align-top">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(contact.id)}
                            onChange={() => toggleSelect(contact.id)}
                            aria-label={`Select ${display}`}
                            className="mt-1 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                          />
                        </td>
                        <td className="py-3.5 px-3 align-top">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Link
                                to={`/dashboard/contacts/${encodeURIComponent(contact.id)}`}
                                className="font-semibold text-slate-900 hover:text-emerald-700 hover:underline"
                              >
                                {display}
                              </Link>
                              {contact.blockedAt && (
                                <span className="text-[11px] font-medium text-red-700">
                                  Blocked
                                </span>
                              )}
                              {contact.archivedAt && (
                                <span className="text-[11px] font-medium text-slate-500">
                                  Archived
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-mono text-slate-600 flex items-center gap-1">
                              <Phone className="h-3 w-3 text-slate-400" />
                              <span>{contact.phoneNumber}</span>
                            </p>
                            {(contact.email || contact.companyName) && (
                              <p className="text-xs text-slate-500">
                                {[contact.companyName, contact.email].filter(Boolean).join(' · ')}
                              </p>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 align-top">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: stageColor }}
                            />
                            <select
                              value={contact.leadStatus || 'NEW'}
                              disabled={isBusy}
                              aria-label={`Lead stage for ${display}`}
                              onChange={(e) => void handleUpdateLeadStatus(contact, e.target.value)}
                              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800 focus:outline-none focus:border-emerald-600"
                            >
                              {stages.length === 0 ? (
                                <option value={contact.leadStatus || 'NEW'}>
                                  {contact.leadStatus || 'NEW'}
                                </option>
                              ) : (
                                stages.map((st) => (
                                  <option key={st.key} value={st.key}>
                                    {st.label}
                                  </option>
                                ))
                              )}
                            </select>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 align-top">
                          <div className="flex flex-wrap gap-1.5 max-w-[200px]">
                            {(contact.tags ?? []).length === 0 ? (
                              <span className="text-xs text-slate-400">—</span>
                            ) : (
                              (contact.tags ?? []).slice(0, 4).map((tag) => {
                                const dotColor =
                                  tagColorMap.get(tag.toLowerCase()) || '#475569';
                                return (
                                  <span
                                    key={tag}
                                    className="inline-flex items-center gap-1 text-xs text-slate-700 bg-slate-100 rounded px-2 py-0.5"
                                  >
                                    <span
                                      className="h-1.5 w-1.5 rounded-full"
                                      style={{ backgroundColor: dotColor }}
                                    />
                                    <span>{tag}</span>
                                  </span>
                                );
                              })
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 align-top">
                          <select
                            value={contact.optInStatus}
                            disabled={isBusy}
                            aria-label={`Opt-in status for ${display}`}
                            onChange={(e) =>
                              void handleUpdateOptIn(contact, e.target.value as ContactOptInStatus)
                            }
                            className={`h-8 rounded-lg border px-2 text-xs font-medium focus:outline-none ${
                              contact.optInStatus === 'opted_in'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : contact.optInStatus === 'opted_out'
                                  ? 'border-red-200 bg-red-50 text-red-700'
                                  : 'border-slate-200 bg-white text-slate-700'
                            }`}
                          >
                            <option value="opted_in">Opted In</option>
                            <option value="unknown">Unknown</option>
                            <option value="opted_out">Opted Out</option>
                          </select>
                        </td>
                        <td className="py-3.5 px-3 align-top text-xs text-slate-600">
                          <p className="font-medium text-slate-800">
                            {contact.assignedAgentName || 'Unassigned'}
                          </p>
                          <p className="text-slate-500 capitalize">
                            {(contact.source || 'whatsapp').replace('_', ' ')}
                          </p>
                        </td>
                        <td className="py-3.5 pr-4 pl-3 align-top text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Link
                              to={`/dashboard/contacts/${encodeURIComponent(contact.id)}`}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100"
                            >
                              Profile
                            </Link>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleArchiveToggle(contact)}
                              title={contact.archivedAt ? 'Restore contact' : 'Archive contact'}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                            >
                              {contact.archivedAt ? (
                                <ArchiveRestore className="h-3.5 w-3.5" />
                              ) : (
                                <Archive className="h-3.5 w-3.5" />
                              )}
                            </button>
                            {canManage && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDeleteContact(contact)}
                                title="Delete contact"
                                className="p-1.5 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination Footer */}
          {totalItems > 0 && (
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs text-slate-600">
              <span>
                Page {page} of {totalPages} ({totalItems} total contacts)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Create Contact Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={(e) => void handleCreateContact(e)}
            className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg max-h-[90dvh] flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">Create CRM Contact</h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 max-h-[75vh] overflow-y-auto">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Phone Number *
                  </label>
                  <input
                    required
                    type="text"
                    value={createForm.phoneNumber}
                    onChange={(e) =>
                      setCreateForm((p) => ({ ...p, phoneNumber: e.target.value }))
                    }
                    placeholder="+15551234567"
                    className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    value={createForm.displayName}
                    onChange={(e) =>
                      setCreateForm((p) => ({ ...p, displayName: e.target.value }))
                    }
                    placeholder="Jordan Taylor"
                    className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={createForm.email}
                    onChange={(e) => setCreateForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="jordan@acme.com"
                    className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Company</label>
                  <input
                    type="text"
                    value={createForm.companyName}
                    onChange={(e) =>
                      setCreateForm((p) => ({ ...p, companyName: e.target.value }))
                    }
                    placeholder="Acme Corp"
                    className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Lead Status
                  </label>
                  <select
                    value={createForm.leadStatus}
                    onChange={(e) =>
                      setCreateForm((p) => ({ ...p, leadStatus: e.target.value }))
                    }
                    className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs bg-white"
                  >
                    {stages.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Assign Owner
                  </label>
                  <select
                    value={createForm.assignedAgentId}
                    onChange={(e) =>
                      setCreateForm((p) => ({ ...p, assignedAgentId: e.target.value }))
                    }
                    className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs bg-white"
                  >
                    <option value="">Unassigned</option>
                    {members.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.fullName || m.email}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    WhatsApp Consent
                  </label>
                  <select
                    value={createForm.optInStatus}
                    onChange={(e) =>
                      setCreateForm((p) => ({
                        ...p,
                        optInStatus: e.target.value as ContactOptInStatus,
                      }))
                    }
                    className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs bg-white"
                  >
                    <option value="opted_in">Opted In</option>
                    <option value="unknown">Unknown</option>
                    <option value="opted_out">Opted Out</option>
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
                  <input
                    type="text"
                    value={createForm.location}
                    onChange={(e) =>
                      setCreateForm((p) => ({ ...p, location: e.target.value }))
                    }
                    placeholder="New York, US"
                    className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tags (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={createForm.tagsText}
                    onChange={(e) =>
                      setCreateForm((p) => ({ ...p, tagsText: e.target.value }))
                    }
                    placeholder="vip, enterprise"
                    className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={createForm.notes}
                  onChange={(e) => setCreateForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Initial CRM notes..."
                  className="w-full rounded-lg border border-slate-200 p-2.5 text-sm"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <Button variant="outline" size="sm" type="button" onClick={() => setShowCreateModal(false)}>
                Cancel
              </Button>
              <Button size="sm" type="submit" disabled={creating}>
                {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Create Contact</span>
              </Button>
            </div>
          </form>
        </div>
      )}

      {showImportModal && tenant?.id && (
        <CsvImportModal
          tenantId={tenant.id}
          stages={stages}
          customFields={customFields}
          onClose={() => setShowImportModal(false)}
          onImported={() => {
            void loadContacts();
            void loadMetadata();
          }}
        />
      )}
    </DashboardLayout>
  );
}
