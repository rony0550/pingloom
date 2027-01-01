import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Filter, Loader2, Plus, Trash2, Users } from 'lucide-react';
import {
  SEGMENT_CONDITION_FIELDS,
  SEGMENT_OPERATORS,
  type ContactCustomFieldRecord,
  type ContactRecord,
  type ContactSegmentRecord,
  type SegmentConditionField,
  type SegmentOperator,
  type SegmentRuleCondition,
} from '../../../packages/shared/src/index.ts';
import { DashboardLayout } from '../../components/DashboardLayout.tsx';
import { CrmSubNav } from '../../components/contacts/CrmSubNav.tsx';
import { Button } from '../../components/ui/button.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';
import { ApiClientError, apiClient } from '../../services/api.ts';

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

export function ContactSegmentsPage() {
  const { tenant, membership } = useAuth();
  const [segments, setSegments] = useState<ContactSegmentRecord[]>([]);
  const [customFields, setCustomFields] = useState<ContactCustomFieldRecord[]>([]);
  const [selectedSegment, setSelectedSegment] = useState<ContactSegmentRecord | null>(null);
  const [segmentContacts, setSegmentContacts] = useState<ContactRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Segment builder state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [logic, setLogic] = useState<'AND' | 'OR'>('AND');
  const [conditions, setConditions] = useState<SegmentRuleCondition[]>([
    { id: 'cond_1', field: 'leadStatus', operator: 'equals', value: 'QUALIFIED' },
  ]);

  const canDelete =
    membership?.role === 'owner' ||
    membership?.role === 'admin' ||
    membership?.role === 'manager';

  const loadData = useCallback(async () => {
    if (!tenant?.id) return;
    setLoading(true);
    setError('');
    try {
      const [segRes, cfRes] = await Promise.all([
        apiClient.listSegments(tenant.id),
        apiClient.listCustomFields(tenant.id),
      ]);
      setSegments(segRes.segments);
      setCustomFields(cfRes.fields);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load segments.');
    } finally {
      setLoading(false);
    }
  }, [tenant?.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const inspectSegment = async (seg: ContactSegmentRecord) => {
    if (!tenant?.id) return;
    setSelectedSegment(seg);
    setLoadingContacts(true);
    try {
      const res = await apiClient.listSegmentContacts(seg.id, 1, 50, tenant.id);
      setSegmentContacts(res.result.items);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to evaluate segment.');
    } finally {
      setLoadingContacts(false);
    }
  };

  const handleCreateSegment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant?.id || !name.trim()) return;
    setSaving(true);
    setError('');
    try {
      const res = await apiClient.createSegment(
        {
          name: name.trim(),
          description: description.trim() || null,
          filterRules: {
            logic,
            conditions,
          },
        },
        tenant.id,
      );
      setName('');
      setDescription('');
      await loadData();
      void inspectSegment(res.segment);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save segment.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSegment = async (segmentId: string) => {
    if (!tenant?.id) return;
    setSaving(true);
    setError('');
    try {
      await apiClient.deleteSegment(segmentId, tenant.id);
      if (selectedSegment?.id === segmentId) {
        setSelectedSegment(null);
        setSegmentContacts([]);
      }
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to delete segment.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportSegment = async () => {
    if (!tenant?.id || !selectedSegment || segmentContacts.length === 0) return;
    const res = await apiClient.exportContactsCsv(
      { ids: segmentContacts.map((c) => c.id), archived: 'all' },
      tenant.id,
    );
    downloadCsvFile(`${selectedSegment.name.toLowerCase().replace(/\s+/g, '-')}.csv`, res.csv);
  };

  return (
    <DashboardLayout>
      <div className="space-y-4 sm:space-y-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-slate-900 truncate">
            Dynamic Segments
          </h1>
          <p className="hidden sm:block mt-1 text-sm text-slate-600">
            Build rule-based audience views that automatically re-evaluate as contacts change tags, stages, or custom fields.
          </p>
        </div>

        <CrmSubNav />

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        {/* Segment Builder Form */}
        <form
          onSubmit={(e) => void handleCreateSegment(e)}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Segment Name *
              </label>
              <input
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VIP Opted-In Leads"
                className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional summary"
                className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Rule Match</label>
              <select
                value={logic}
                onChange={(e) => setLogic(e.target.value as 'AND' | 'OR')}
                className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
              >
                <option value="AND">Match ALL rules (AND)</option>
                <option value="OR">Match ANY rule (OR)</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            {conditions.map((cond, idx) => (
              <div
                key={cond.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-stretch sm:items-center p-3 sm:p-0 rounded-lg sm:rounded-none border border-slate-200 sm:border-0 bg-slate-50/60 sm:bg-transparent"
              >
                <select
                  value={cond.field}
                  onChange={(e) =>
                    setConditions((prev) =>
                      prev.map((c, i) =>
                        i === idx
                          ? { ...c, field: e.target.value as SegmentConditionField }
                          : c,
                      ),
                    )
                  }
                  className="sm:col-span-3 h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                >
                  {SEGMENT_CONDITION_FIELDS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>

                {cond.field === 'customField' && (
                  <select
                    value={cond.customFieldKey ?? ''}
                    onChange={(e) =>
                      setConditions((prev) =>
                        prev.map((c, i) =>
                          i === idx ? { ...c, customFieldKey: e.target.value } : c,
                        ),
                      )
                    }
                    className="sm:col-span-2 h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs font-mono"
                  >
                    <option value="">Field key...</option>
                    {customFields.map((cf) => (
                      <option key={cf.id} value={cf.fieldKey}>
                        {cf.fieldKey}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  value={cond.operator}
                  onChange={(e) =>
                    setConditions((prev) =>
                      prev.map((c, i) =>
                        i === idx ? { ...c, operator: e.target.value as SegmentOperator } : c,
                      ),
                    )
                  }
                  className={`${
                    cond.field === 'customField' ? 'sm:col-span-3' : 'sm:col-span-4'
                  } h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs`}
                >
                  {SEGMENT_OPERATORS.map((op) => (
                    <option key={op} value={op}>
                      {op}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  value={cond.value === null || cond.value === undefined ? '' : String(cond.value)}
                  onChange={(e) =>
                    setConditions((prev) =>
                      prev.map((c, i) => (i === idx ? { ...c, value: e.target.value } : c)),
                    )
                  }
                  disabled={cond.operator === 'is_set' || cond.operator === 'is_empty'}
                  placeholder="Value (e.g., QUALIFIED or vip)"
                  className={`${
                    cond.field === 'customField' ? 'sm:col-span-3' : 'sm:col-span-4'
                  } h-9 rounded-lg border border-slate-200 px-2.5 text-xs bg-white`}
                />

                <button
                  type="button"
                  disabled={conditions.length <= 1}
                  onClick={() =>
                    setConditions((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="sm:col-span-1 h-9 px-3 sm:px-2 inline-flex items-center justify-center gap-1.5 text-xs text-red-600 hover:bg-red-50 rounded-lg border border-red-200 sm:border-0 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span className="sm:hidden">Remove condition</span>
                </button>
              </div>
            ))}

            <div className="flex items-center justify-between pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setConditions((prev) => [
                    ...prev,
                    {
                      id: `cond_${Date.now()}_${prev.length}`,
                      field: 'tag',
                      operator: 'equals',
                      value: '',
                    },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Condition</span>
              </Button>

              <Button size="sm" type="submit" disabled={saving || !name.trim()}>
                <span>Save Segment</span>
              </Button>
            </div>
          </div>
        </form>

        {/* Segments List + Live Preview */}
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800">
              Saved Segments ({segments.length})
            </div>
            {loading ? (
              <div className="p-8 flex items-center justify-center gap-2 text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
                <span className="text-xs">Loading segments...</span>
              </div>
            ) : segments.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <Filter className="h-7 w-7 text-slate-300 mx-auto" />
                <p className="text-xs text-slate-500">No dynamic segments created yet.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {segments.map((seg) => (
                  <div
                    key={seg.id}
                    className={`p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50 ${
                      selectedSegment?.id === seg.id ? 'bg-emerald-50/50' : ''
                    }`}
                    onClick={() => void inspectSegment(seg)}
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{seg.name}</p>
                      <p className="text-xs text-slate-500">
                        {seg.filterRules.logic} · {seg.filterRules.conditions.length} rule(s)
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5 tabular-nums">
                        {seg.contactCount ?? 0}
                      </span>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteSegment(seg.id);
                          }}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                {selectedSegment
                  ? `Matching Contacts — ${selectedSegment.name}`
                  : 'Select a segment to view matching contacts'}
              </span>
              {selectedSegment && segmentContacts.length > 0 && (
                <Button variant="outline" size="sm" onClick={() => void handleExportSegment()}>
                  <Download className="h-3.5 w-3.5" />
                  <span>Export Segment CSV</span>
                </Button>
              )}
            </div>
            {loadingContacts ? (
              <div className="p-10 flex items-center justify-center gap-2 text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
                <span className="text-xs">Evaluating rules...</span>
              </div>
            ) : !selectedSegment ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Click any saved segment on the left to preview live matching contacts.
              </div>
            ) : segmentContacts.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Users className="h-7 w-7 text-slate-300 mx-auto" />
                <p className="text-xs text-slate-500">No contacts currently match this segment.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {segmentContacts.map((c) => (
                  <div key={c.id} className="p-3.5 flex items-center justify-between text-xs">
                    <div>
                      <Link
                        to={`/dashboard/contacts/${encodeURIComponent(c.id)}`}
                        className="font-semibold text-slate-900 hover:text-emerald-700 hover:underline"
                      >
                        {c.displayName || c.profileName || c.phoneNumber}
                      </Link>
                      <p className="font-mono text-slate-500">{c.phoneNumber}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="bg-slate-100 text-slate-700 rounded px-2 py-0.5 font-medium">
                        {c.leadStatus || 'NEW'}
                      </span>
                      <span className="text-slate-500">{c.optInStatus}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
