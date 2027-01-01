import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Phone, Plus, Settings2, Trash2, X } from 'lucide-react';
import type {
  ContactPipelineColumn,
  LeadStatusStageConfig,
} from '../../../packages/shared/src/index.ts';
import { DashboardLayout } from '../../components/DashboardLayout.tsx';
import { CrmSubNav } from '../../components/contacts/CrmSubNav.tsx';
import { Button } from '../../components/ui/button.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';
import { ApiClientError, apiClient } from '../../services/api.ts';

export function ContactPipelinePage() {
  const { tenant, membership } = useAuth();
  const [stages, setStages] = useState<LeadStatusStageConfig[]>([]);
  const [columns, setColumns] = useState<ContactPipelineColumn[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  // Configure stages modal
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [draftStages, setDraftStages] = useState<LeadStatusStageConfig[]>([]);
  const [savingStages, setSavingStages] = useState(false);

  const canManage =
    membership?.role === 'owner' ||
    membership?.role === 'admin' ||
    membership?.role === 'manager';

  const loadPipeline = useCallback(async () => {
    if (!tenant?.id) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.getContactPipeline(tenant.id);
      setStages(res.stages);
      setColumns(res.columns);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load contact pipeline.');
    } finally {
      setLoading(false);
    }
  }, [tenant?.id]);

  useEffect(() => {
    void loadPipeline();
  }, [loadPipeline]);

  const handleMoveStage = async (contactId: string, nextStatus: string) => {
    if (!tenant?.id) return;
    setBusyId(contactId);
    setError('');
    try {
      await apiClient.updateContactLeadStatus(contactId, nextStatus, tenant.id);
      await loadPipeline();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to move contact stage.');
    } finally {
      setBusyId(null);
    }
  };

  const openStageConfig = () => {
    setDraftStages(stages.map((s) => ({ ...s })));
    setShowConfigModal(true);
  };

  const handleSaveStages = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant?.id) return;
    setSavingStages(true);
    setError('');
    try {
      const ordered = draftStages.map((s, idx) => ({
        ...s,
        key: s.key.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_'),
        order: idx,
      }));
      await apiClient.updatePipelineStages(ordered, tenant.id);
      setShowConfigModal(false);
      await loadPipeline();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save pipeline stages.');
    } finally {
      setSavingStages(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-4 sm:space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-slate-900 truncate">
              Lead Pipeline
            </h1>
            <p className="hidden sm:block mt-1 text-sm text-slate-600">
              Track customer progression across customizable CRM stages.
            </p>
          </div>
          {canManage && (
            <Button
              variant="outline"
              size="sm"
              onClick={openStageConfig}
              className="whitespace-nowrap shrink-0 h-9 px-3 text-xs sm:text-sm"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>Configure</span>
              <span className="hidden sm:inline"> Stages</span>
            </Button>
          )}
        </div>

        <CrmSubNav />

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="p-12 flex items-center justify-center gap-2 text-slate-500 bg-white border border-slate-200 rounded-xl">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
            <span className="text-sm">Loading pipeline...</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-4 items-start">
            {columns.map((col) => (
              <div
                key={col.stage.key}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
              >
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: col.stage.color }}
                    />
                    <span className="text-xs font-semibold text-slate-900">{col.stage.label}</span>
                  </div>
                  <span className="text-xs font-mono font-semibold text-slate-600">
                    {col.count}
                  </span>
                </div>

                <div className="p-3 space-y-2.5 min-h-[220px] max-h-[600px] overflow-y-auto">
                  {col.contacts.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-6">No contacts</p>
                  ) : (
                    col.contacts.map((contact) => {
                      const display =
                        contact.displayName || contact.profileName || contact.phoneNumber;
                      return (
                        <div
                          key={contact.id}
                          className="border border-slate-200 rounded-lg p-3 space-y-2 bg-white hover:border-slate-300"
                        >
                          <div className="space-y-0.5">
                            <Link
                              to={`/dashboard/contacts/${encodeURIComponent(contact.id)}`}
                              className="text-xs font-semibold text-slate-900 hover:text-emerald-700 hover:underline block truncate"
                            >
                              {display}
                            </Link>
                            <p className="text-[11px] font-mono text-slate-500 flex items-center gap-1">
                              <Phone className="h-3 w-3 text-slate-400" />
                              <span className="truncate">{contact.phoneNumber}</span>
                            </p>
                            {contact.companyName && (
                              <p className="text-[11px] text-slate-500 truncate">
                                {contact.companyName}
                              </p>
                            )}
                          </div>

                          <select
                            value={contact.leadStatus || 'NEW'}
                            disabled={busyId === contact.id}
                            aria-label={`Move stage for ${display}`}
                            onChange={(e) => void handleMoveStage(contact.id, e.target.value)}
                            className="w-full h-7 rounded border border-slate-200 bg-slate-50 px-2 text-[11px] text-slate-700"
                          >
                            {stages.map((s) => (
                              <option key={s.key} value={s.key}>
                                Move to: {s.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showConfigModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={(e) => void handleSaveStages(e)}
            className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">Configure Pipeline Stages</h2>
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3 flex-1 overflow-y-auto">
              {draftStages.map((st, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-center p-2.5 sm:p-0 rounded-lg sm:rounded-none border border-slate-200 sm:border-0 bg-slate-50/60 sm:bg-transparent"
                >
                  <input
                    required
                    type="text"
                    value={st.key}
                    onChange={(e) =>
                      setDraftStages((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, key: e.target.value.toUpperCase() } : item,
                        ),
                      )
                    }
                    placeholder="STAGE_KEY"
                    className="col-span-12 sm:col-span-4 h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-mono"
                  />
                  <input
                    required
                    type="text"
                    value={st.label}
                    onChange={(e) =>
                      setDraftStages((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, label: e.target.value } : item,
                        ),
                      )
                    }
                    placeholder="Stage Label"
                    className="col-span-8 sm:col-span-5 h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  />
                  <input
                    type="color"
                    value={st.color}
                    onChange={(e) =>
                      setDraftStages((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, color: e.target.value } : item,
                        ),
                      )
                    }
                    className="col-span-2 h-9 w-full rounded border border-slate-200 p-1 bg-white"
                  />
                  <button
                    type="button"
                    disabled={draftStages.length <= 1}
                    onClick={() =>
                      setDraftStages((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="col-span-2 sm:col-span-1 h-9 inline-flex items-center justify-center p-2 text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-40"
                    title="Remove stage"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setDraftStages((prev) => [
                    ...prev,
                    {
                      key: `STAGE_${prev.length + 1}`,
                      label: `Stage ${prev.length + 1}`,
                      color: '#0369a1',
                      order: prev.length,
                      isDefault: false,
                    },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Stage</span>
              </Button>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowConfigModal(false)}
              >
                Cancel
              </Button>
              <Button size="sm" type="submit" disabled={savingStages}>
                {savingStages && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Save Pipeline</span>
              </Button>
            </div>
          </form>
        </div>
      )}
    </DashboardLayout>
  );
}
