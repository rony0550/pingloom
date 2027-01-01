import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Ban,
  Building2,
  Clock,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  Save,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  ContactCustomFieldRecord,
  ContactOptInStatus,
  ContactProfileBundle,
  LeadStatusStageConfig,
  TagRecord,
  TenantMembership,
} from '../../../packages/shared/src/index.ts';
import { DashboardLayout } from '../../components/DashboardLayout.tsx';
import { CrmSubNav } from '../../components/contacts/CrmSubNav.tsx';
import { Button } from '../../components/ui/button.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';
import { ApiClientError, apiClient } from '../../services/api.ts';

export function ContactDetailPage() {
  const { contactId } = useParams<{ contactId: string }>();
  const { tenant, membership } = useAuth();
  const navigate = useNavigate();

  const [bundle, setBundle] = useState<ContactProfileBundle | null>(null);
  const [stages, setStages] = useState<LeadStatusStageConfig[]>([]);
  const [allTags, setAllTags] = useState<TagRecord[]>([]);
  const [members, setMembers] = useState<TenantMembership[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Editable CRM fields
  const [form, setForm] = useState({
    displayName: '',
    email: '',
    companyName: '',
    location: '',
    notes: '',
  });
  const [customValues, setCustomValues] = useState<Record<string, unknown>>({});
  const [newTagInput, setNewTagInput] = useState('');
  const [newNoteContent, setNewNoteContent] = useState('');
  const [optOutReason, setOptOutReason] = useState('');

  const canDelete =
    membership?.role === 'owner' ||
    membership?.role === 'admin' ||
    membership?.role === 'manager';

  const loadProfile = useCallback(async () => {
    if (!tenant?.id || !contactId) return;
    setLoading(true);
    setError('');
    try {
      const [profileRes, pipelineRes, tagsRes, membersRes] = await Promise.all([
        apiClient.getContactProfile(contactId, tenant.id),
        apiClient.getContactPipeline(tenant.id),
        apiClient.listTags(tenant.id),
        apiClient.getTenantMembers(1, 50, tenant.id),
      ]);
      setBundle(profileRes);
      setStages(pipelineRes.stages);
      setAllTags(tagsRes.tags);
      setMembers(membersRes.items);
      setForm({
        displayName: profileRes.contact.displayName ?? profileRes.contact.profileName ?? '',
        email: profileRes.contact.email ?? '',
        companyName: profileRes.contact.companyName ?? '',
        location: profileRes.contact.location ?? '',
        notes: profileRes.contact.notes ?? '',
      });
      setCustomValues({ ...(profileRes.contact.customFields ?? {}) });
      setOptOutReason(profileRes.consent?.optOutReason ?? '');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load contact profile.');
    } finally {
      setLoading(false);
    }
  }, [tenant?.id, contactId]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleSaveBasicInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant?.id || !contactId) return;
    setSaving(true);
    setError('');
    try {
      await apiClient.updateContact(
        contactId,
        {
          displayName: form.displayName.trim() || null,
          email: form.email.trim() || null,
          companyName: form.companyName.trim() || null,
          location: form.location.trim() || null,
          notes: form.notes.trim() || null,
        },
        tenant.id,
      );
      setNotice('Contact details saved.');
      await loadProfile();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save contact details.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCustomFields = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant?.id || !contactId) return;
    setSaving(true);
    setError('');
    try {
      await apiClient.updateContact(contactId, { customFields: customValues }, tenant.id);
      setNotice('Custom fields updated.');
      await loadProfile();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Custom field validation failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleLeadStatusChange = async (leadStatus: string) => {
    if (!tenant?.id || !contactId) return;
    setSaving(true);
    setError('');
    try {
      await apiClient.updateContactLeadStatus(contactId, leadStatus, tenant.id);
      setNotice(`Lead stage updated to ${leadStatus}.`);
      await loadProfile();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update lead stage.');
    } finally {
      setSaving(false);
    }
  };

  const handleAssignAgent = async (assignedAgentId: string) => {
    if (!tenant?.id || !contactId) return;
    setSaving(true);
    setError('');
    try {
      await apiClient.updateContact(
        contactId,
        { assignedAgentId: assignedAgentId || null },
        tenant.id,
      );
      setNotice('Contact owner updated.');
      await loadProfile();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to assign contact owner.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddTag = async (tagNameOrId: { tagName?: string; tagId?: string }) => {
    if (!tenant?.id || !contactId) return;
    setSaving(true);
    setError('');
    try {
      await apiClient.assignContactTags(
        contactId,
        tagNameOrId.tagId ? { tagIds: [tagNameOrId.tagId] } : { tagNames: [tagNameOrId.tagName!] },
        tenant.id,
      );
      setNewTagInput('');
      await loadProfile();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to assign tag.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveTag = async (tagIdOrName: string) => {
    if (!tenant?.id || !contactId) return;
    setSaving(true);
    setError('');
    try {
      await apiClient.removeContactTag(contactId, tagIdOrName, tenant.id);
      await loadProfile();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to remove tag.');
    } finally {
      setSaving(false);
    }
  };

  const handleConsentUpdate = async (optInStatus: ContactOptInStatus) => {
    if (!tenant?.id || !contactId) return;
    setSaving(true);
    setError('');
    try {
      await apiClient.updateContactConsent(
        contactId,
        {
          optInStatus,
          optOutReason: optInStatus === 'opted_out' ? optOutReason.trim() || 'Manual opt-out' : null,
          suppressed: optInStatus === 'opted_out',
        },
        tenant.id,
      );
      setNotice(`WhatsApp consent updated to ${optInStatus}.`);
      await loadProfile();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update consent.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBlock = async () => {
    if (!tenant?.id || !contactId || !bundle) return;
    setSaving(true);
    setError('');
    try {
      await apiClient.updateContact(
        contactId,
        { blocked: !bundle.contact.blockedAt },
        tenant.id,
      );
      await loadProfile();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update block state.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant?.id || !contactId || !newNoteContent.trim()) return;
    setSaving(true);
    setError('');
    try {
      await apiClient.createContactNote(contactId, newNoteContent.trim(), tenant.id);
      setNewNoteContent('');
      await loadProfile();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to add note.');
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveToggle = async () => {
    if (!tenant?.id || !contactId || !bundle) return;
    setSaving(true);
    setError('');
    try {
      if (bundle.contact.archivedAt) {
        await apiClient.restoreContact(contactId, tenant.id);
      } else {
        await apiClient.archiveContact(contactId, tenant.id);
      }
      await loadProfile();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to archive contact.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!tenant?.id || !contactId) return;
    setSaving(true);
    setError('');
    try {
      await apiClient.deleteContact(contactId, tenant.id);
      navigate('/dashboard/contacts');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to delete contact.');
      setSaving(false);
    }
  };

  const renderCustomFieldInput = (field: ContactCustomFieldRecord) => {
    const val = customValues[field.fieldKey];

    if (field.fieldType === 'boolean') {
      return (
        <label className="flex items-center gap-2 text-xs text-slate-700 pt-1">
          <input
            type="checkbox"
            checked={Boolean(val)}
            onChange={(e) =>
              setCustomValues((prev) => ({ ...prev, [field.fieldKey]: e.target.checked }))
            }
            className="rounded border-slate-300 text-emerald-700"
          />
          <span>{val ? 'Yes / Enabled' : 'No / Disabled'}</span>
        </label>
      );
    }

    if (field.fieldType === 'single_select') {
      return (
        <select
          value={String(val ?? '')}
          onChange={(e) =>
            setCustomValues((prev) => ({ ...prev, [field.fieldKey]: e.target.value || null }))
          }
          className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-sm bg-white"
        >
          <option value="">Select option...</option>
          {field.options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      );
    }

    if (field.fieldType === 'multi_select') {
      const selected = Array.isArray(val) ? val.map(String) : [];
      return (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {field.options.map((opt) => {
            const active = selected.includes(opt);
            return (
              <button
                key={opt}
                type="button"
                onClick={() => {
                  const next = active
                    ? selected.filter((s) => s !== opt)
                    : [...selected, opt];
                  setCustomValues((prev) => ({ ...prev, [field.fieldKey]: next }));
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                  active
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {opt}
              </button>
            );
          })}
        </div>
      );
    }

    return (
      <input
        type={
          field.fieldType === 'number'
            ? 'number'
            : field.fieldType === 'date'
              ? 'date'
              : field.fieldType === 'email'
                ? 'email'
                : field.fieldType === 'url'
                  ? 'url'
                  : 'text'
        }
        value={val === null || val === undefined ? '' : String(val)}
        onChange={(e) =>
          setCustomValues((prev) => ({
            ...prev,
            [field.fieldKey]: e.target.value === '' ? null : e.target.value,
          }))
        }
        className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
      />
    );
  };

  if (loading && !bundle) {
    return (
      <DashboardLayout>
        <div className="p-12 flex items-center justify-center gap-2 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
          <span className="text-sm">Loading contact profile...</span>
        </div>
      </DashboardLayout>
    );
  }

  if (!bundle) {
    return (
      <DashboardLayout>
        <div className="space-y-4">
          <Link
            to="/dashboard/contacts"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Contacts</span>
          </Link>
          <div className="p-6 bg-white border border-slate-200 rounded-xl text-sm text-red-700">
            {error || 'Contact not found.'}
          </div>
        </div>
      </DashboardLayout>
    );
  }

  const { contact, tags, customFieldDefinitions, notes, activities, conversations, consent } = bundle;
  const display = contact.displayName || contact.profileName || contact.phoneNumber;

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <CrmSubNav />

        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 bg-white border border-slate-200 rounded-xl p-5">
          <div className="space-y-1">
            <Link
              to="/dashboard/contacts"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline mb-1"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>All Contacts</span>
            </Link>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl font-display font-bold text-slate-900">{display}</h1>
              {contact.blockedAt && (
                <span className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded px-2 py-0.5">
                  Blocked
                </span>
              )}
              {contact.archivedAt && (
                <span className="text-xs font-semibold text-slate-600 bg-slate-100 border border-slate-200 rounded px-2 py-0.5">
                  Archived
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <span className="font-mono flex items-center gap-1">
                <Phone className="h-3.5 w-3.5 text-slate-400" />
                {contact.phoneNumber}
              </span>
              {contact.email && (
                <span className="flex items-center gap-1">
                  <Mail className="h-3.5 w-3.5 text-slate-400" />
                  {contact.email}
                </span>
              )}
              {contact.companyName && (
                <span className="flex items-center gap-1">
                  <Building2 className="h-3.5 w-3.5 text-slate-400" />
                  {contact.companyName}
                </span>
              )}
              {contact.location && (
                <span className="flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" />
                  {contact.location}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={contact.leadStatus || 'NEW'}
              disabled={saving}
              onChange={(e) => void handleLeadStatusChange(e.target.value)}
              aria-label="Lead Status"
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800"
            >
              {stages.map((s) => (
                <option key={s.key} value={s.key}>
                  Stage: {s.label}
                </option>
              ))}
            </select>

            <Button variant="outline" size="sm" disabled={saving} onClick={() => void handleArchiveToggle()}>
              {contact.archivedAt ? (
                <>
                  <ArchiveRestore className="h-3.5 w-3.5" />
                  <span>Restore</span>
                </>
              ) : (
                <>
                  <Archive className="h-3.5 w-3.5" />
                  <span>Archive</span>
                </>
              )}
            </Button>

            {canDelete && (
              <Button variant="destructive" size="sm" disabled={saving} onClick={() => void handleDelete()}>
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </Button>
            )}
          </div>
        </div>

        {notice && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice('')} className="hover:underline">
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        {/* Main 3-Column CRM Grid */}
        <div className="grid lg:grid-cols-12 gap-5">
          {/* Left Column: Profile Details, Tags, Custom Fields */}
          <div className="lg:col-span-5 space-y-5">
            <form
              onSubmit={(e) => void handleSaveBasicInfo(e)}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Contact Attributes</h2>
                <Button size="sm" type="submit" disabled={saving}>
                  <Save className="h-3.5 w-3.5" />
                  <span>Save</span>
                </Button>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
                  <input
                    type="text"
                    value={form.displayName}
                    onChange={(e) => setForm((p) => ({ ...p, displayName: e.target.value }))}
                    className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Company</label>
                  <input
                    type="text"
                    value={form.companyName}
                    onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))}
                    className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Location</label>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                    className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Assigned Agent / Owner
                </label>
                <div className="flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-slate-400 shrink-0" />
                  <select
                    value={contact.assignedAgentId ?? ''}
                    disabled={saving}
                    onChange={(e) => void handleAssignAgent(e.target.value)}
                    className="flex-1 h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
                  >
                    <option value="">Unassigned</option>
                    {members.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.fullName || m.email} ({m.role})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Summary Notes</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 p-2.5 text-sm"
                />
              </div>
            </form>

            {/* Tags Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <Tag className="h-4 w-4 text-slate-500" />
                  <span>Tags</span>
                </h2>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {tags.length === 0 ? (
                  <p className="text-xs text-slate-500">No tags assigned yet.</p>
                ) : (
                  tags.map((t) => (
                    <span
                      key={t.id}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1"
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: t.color }}
                      />
                      <span>{t.name}</span>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleRemoveTag(t.id)}
                        aria-label={`Remove tag ${t.name}`}
                        className="text-slate-400 hover:text-red-600"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))
                )}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  placeholder="Add tag by name..."
                  className="flex-1 h-8 rounded-lg border border-slate-200 px-2.5 text-xs"
                />
                <Button
                  size="sm"
                  type="button"
                  disabled={saving || !newTagInput.trim()}
                  onClick={() => void handleAddTag({ tagName: newTagInput.trim() })}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </Button>
              </div>

              {allTags.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {allTags
                    .filter((t) => !tags.some((assigned) => assigned.id === t.id))
                    .slice(0, 8)
                    .map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => void handleAddTag({ tagId: t.id })}
                        className="text-[11px] text-slate-600 hover:text-emerald-700 border border-dashed border-slate-300 rounded px-2 py-0.5"
                      >
                        + {t.name}
                      </button>
                    ))}
                </div>
              )}
            </div>

            {/* Custom Fields Card */}
            <form
              onSubmit={(e) => void handleSaveCustomFields(e)}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Custom Fields</h2>
                {customFieldDefinitions.length > 0 && (
                  <Button size="sm" type="submit" disabled={saving}>
                    Save Fields
                  </Button>
                )}
              </div>
              {customFieldDefinitions.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No custom fields defined yet.{' '}
                  <Link
                    to="/dashboard/contacts/custom-fields"
                    className="text-emerald-700 font-medium hover:underline"
                  >
                    Configure custom fields
                  </Link>
                </p>
              ) : (
                <div className="space-y-3">
                  {customFieldDefinitions.map((field) => (
                    <div key={field.id}>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {field.label}
                        {field.required && <span className="text-red-600 ml-0.5">*</span>}
                        <span className="ml-1.5 text-[10px] font-mono text-slate-400">
                          {field.fieldKey}
                        </span>
                      </label>
                      {renderCustomFieldInput(field)}
                    </div>
                  ))}
                </div>
              )}
            </form>
          </div>

          {/* Right Column: Consent, Notes, Timeline, Conversations */}
          <div className="lg:col-span-7 space-y-5">
            {/* WhatsApp Consent & Suppression Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  {contact.optInStatus === 'opted_in' ? (
                    <ShieldCheck className="h-5 w-5 text-emerald-700" />
                  ) : (
                    <ShieldAlert className="h-5 w-5 text-amber-600" />
                  )}
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      WhatsApp Consent & Messaging Policy
                    </h2>
                    <p className="text-xs text-slate-500">
                      Opt-out or blocked status automatically suppresses automated WhatsApp replies.
                    </p>
                  </div>
                </div>
                <Button
                  variant={contact.blockedAt ? 'outline' : 'destructive'}
                  size="sm"
                  disabled={saving}
                  onClick={() => void handleToggleBlock()}
                >
                  <Ban className="h-3.5 w-3.5" />
                  <span>{contact.blockedAt ? 'Unblock Contact' : 'Block Contact'}</span>
                </Button>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Opt-In Status
                  </label>
                  <select
                    value={contact.optInStatus}
                    disabled={saving}
                    onChange={(e) =>
                      void handleConsentUpdate(e.target.value as ContactOptInStatus)
                    }
                    className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
                  >
                    <option value="opted_in">Opted In (Messaging Allowed)</option>
                    <option value="unknown">Unknown</option>
                    <option value="opted_out">Opted Out (Suppressed)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Opt-Out Reason (if suppressed)
                  </label>
                  <input
                    type="text"
                    value={optOutReason}
                    onChange={(e) => setOptOutReason(e.target.value)}
                    placeholder="Customer replied STOP"
                    className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
              </div>

              {consent && (
                <div className="text-[11px] text-slate-500 flex flex-wrap gap-3 pt-1">
                  <span>Source: {consent.optInSource || contact.source || 'whatsapp'}</span>
                  {consent.optInTimestamp && (
                    <span>Opted in: {new Date(consent.optInTimestamp).toLocaleString()}</span>
                  )}
                  {consent.optOutTimestamp && (
                    <span>Opted out: {new Date(consent.optOutTimestamp).toLocaleString()}</span>
                  )}
                </div>
              )}
            </div>

            {/* Notes Section */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">Team Notes</h2>
              <form onSubmit={(e) => void handleAddNote(e)} className="flex gap-2">
                <input
                  type="text"
                  value={newNoteContent}
                  onChange={(e) => setNewNoteContent(e.target.value)}
                  placeholder="Write an internal team note..."
                  className="flex-1 h-9 rounded-lg border border-slate-200 px-3 text-sm"
                />
                <Button size="sm" type="submit" disabled={saving || !newNoteContent.trim()}>
                  Add Note
                </Button>
              </form>

              {notes.length === 0 ? (
                <p className="text-xs text-slate-500">No notes recorded yet.</p>
              ) : (
                <div className="space-y-2 max-h-52 overflow-y-auto">
                  {notes.map((n) => (
                    <div key={n.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <p className="text-xs text-slate-800 whitespace-pre-wrap">{n.content}</p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {n.authorName} · {new Date(n.createdAt).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* WhatsApp Conversations History */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <MessageSquare className="h-4 w-4 text-slate-500" />
                <span>WhatsApp Conversations ({conversations.length})</span>
              </h2>
              {conversations.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No WhatsApp conversation threads found for this contact yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {conversations.map(({ conversation, messages }) => (
                    <div
                      key={conversation.id}
                      className="border border-slate-200 rounded-lg p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-900">
                          Status: {conversation.status} · Mode: {conversation.handlingMode}
                        </span>
                        <Link
                          to={`/dashboard/conversations?id=${encodeURIComponent(conversation.id)}`}
                          className="text-emerald-700 font-medium hover:underline"
                        >
                          Open in Inbox
                        </Link>
                      </div>
                      {messages.slice(-3).map((msg) => (
                        <div
                          key={msg.id}
                          className="text-xs text-slate-600 bg-slate-50 rounded px-2.5 py-1.5 flex justify-between gap-2"
                        >
                          <span className="truncate">
                            <strong>{msg.direction === 'inbound' ? 'Customer' : 'Workspace'}:</strong>{' '}
                            {msg.content}
                          </span>
                          <span className="text-[11px] text-slate-400 shrink-0">
                            {new Date(msg.createdAt).toLocaleTimeString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Chronological Activity Timeline */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-slate-500" />
                <span>CRM Activity Timeline</span>
              </h2>
              {activities.length === 0 ? (
                <p className="text-xs text-slate-500">No activities recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                  {activities.map((act) => (
                    <div key={act.id} className="py-2.5 flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium text-slate-900">{act.summary}</p>
                        <p className="text-[11px] text-slate-500">
                          {act.actorName} ({act.actorType}) ·{' '}
                          <span className="font-mono">{act.activityType}</span>
                        </p>
                      </div>
                      <span className="text-[11px] text-slate-400 shrink-0">
                        {new Date(act.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
