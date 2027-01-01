import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import {
  CUSTOM_FIELD_TYPES,
  type ContactCustomFieldRecord,
  type CustomFieldType,
} from '../../../packages/shared/src/index.ts';
import { DashboardLayout } from '../../components/DashboardLayout.tsx';
import { CrmSubNav } from '../../components/contacts/CrmSubNav.tsx';
import { Button } from '../../components/ui/button.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';
import { ApiClientError, apiClient } from '../../services/api.ts';

export function ContactCustomFieldsPage() {
  const { tenant, membership } = useAuth();
  const [fields, setFields] = useState<ContactCustomFieldRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [label, setLabel] = useState('');
  const [fieldKey, setFieldKey] = useState('');
  const [fieldType, setFieldType] = useState<CustomFieldType>('text');
  const [required, setRequired] = useState(false);
  const [optionsText, setOptionsText] = useState('');
  const [defaultValue, setDefaultValue] = useState('');

  const canManage =
    membership?.role === 'owner' ||
    membership?.role === 'admin' ||
    membership?.role === 'manager';

  const loadFields = useCallback(async () => {
    if (!tenant?.id) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.listCustomFields(tenant.id);
      setFields(res.fields);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load custom fields.');
    } finally {
      setLoading(false);
    }
  }, [tenant?.id]);

  useEffect(() => {
    void loadFields();
  }, [loadFields]);

  const handleLabelChange = (value: string) => {
    setLabel(value);
    if (!fieldKey || fieldKey === toSuggestedKey(label)) {
      setFieldKey(toSuggestedKey(value));
    }
  };

  function toSuggestedKey(text: string): string {
    const clean = text
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!clean) return '';
    return /^[a-z]/.test(clean) ? clean : `cf_${clean}`;
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant?.id) return;
    setSaving(true);
    setError('');
    try {
      await apiClient.createCustomField(
        {
          label: label.trim(),
          fieldKey: fieldKey.trim(),
          fieldType,
          required,
          defaultValue: defaultValue.trim() || null,
          options:
            fieldType === 'single_select' || fieldType === 'multi_select'
              ? optionsText
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
              : [],
          displayOrder: fields.length,
        },
        tenant.id,
      );
      setLabel('');
      setFieldKey('');
      setOptionsText('');
      setDefaultValue('');
      setRequired(false);
      await loadFields();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create custom field.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (fieldId: string) => {
    if (!tenant?.id) return;
    setSaving(true);
    setError('');
    try {
      await apiClient.deleteCustomField(fieldId, tenant.id);
      await loadFields();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to delete custom field.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-4 sm:space-y-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-slate-900 truncate">
            Custom Contact Fields
          </h1>
          <p className="hidden sm:block mt-1 text-sm text-slate-600">
            Define tenant-specific CRM attributes usable in contact profiles, segments, and CSV imports.
          </p>
        </div>

        <CrmSubNav />

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        {canManage && (
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <div className="grid sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Field Label *</label>
                <input
                  required
                  type="text"
                  value={label}
                  onChange={(e) => handleLabelChange(e.target.value)}
                  placeholder="Account Tier"
                  className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Field Key *</label>
                <input
                  required
                  type="text"
                  value={fieldKey}
                  onChange={(e) => setFieldKey(e.target.value)}
                  placeholder="account_tier"
                  className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Data Type</label>
                <select
                  value={fieldType}
                  onChange={(e) => setFieldType(e.target.value as CustomFieldType)}
                  className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
                >
                  {CUSTOM_FIELD_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t.replace('_', ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Default Value</label>
                <input
                  type="text"
                  value={defaultValue}
                  onChange={(e) => setDefaultValue(e.target.value)}
                  placeholder="optional"
                  className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
            </div>

            {(fieldType === 'single_select' || fieldType === 'multi_select') && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Dropdown Options (comma-separated)
                </label>
                <input
                  required
                  type="text"
                  value={optionsText}
                  onChange={(e) => setOptionsText(e.target.value)}
                  placeholder="Starter, Growth, Enterprise"
                  className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={required}
                  onChange={(e) => setRequired(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700"
                />
                <span>Required when creating new contacts</span>
              </label>

              <Button size="sm" type="submit" disabled={saving || !label.trim() || !fieldKey.trim()}>
                <Plus className="h-3.5 w-3.5" />
                <span>Add Custom Field</span>
              </Button>
            </div>
          </form>
        )}

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-10 flex items-center justify-center gap-2 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
              <span className="text-sm">Loading custom fields...</span>
            </div>
          ) : fields.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <SlidersHorizontal className="h-8 w-8 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-900">No custom fields configured</p>
              <p className="text-xs text-slate-500">
                Create structured fields like order ID, budget, renewal date, or plan tier.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {fields.map((field) => (
                <div
                  key={field.id}
                  className="p-4 flex items-center justify-between gap-4 hover:bg-slate-50"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900">{field.label}</p>
                      <span className="text-xs font-mono text-slate-500 bg-slate-100 rounded px-2 py-0.5">
                        {field.fieldKey}
                      </span>
                      <span className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5">
                        {field.fieldType}
                      </span>
                      {field.required && (
                        <span className="text-[11px] font-medium text-red-700">Required</span>
                      )}
                    </div>
                    {field.options.length > 0 && (
                      <p className="mt-1 text-xs text-slate-500">
                        Options: {field.options.join(', ')}
                      </p>
                    )}
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleDelete(field.id)}
                      className="p-1.5 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50"
                      title="Delete custom field"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
