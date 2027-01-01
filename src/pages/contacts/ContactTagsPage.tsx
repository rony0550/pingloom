import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, Tag, Trash2 } from 'lucide-react';
import { TAG_COLOR_OPTIONS, type TagRecord } from '../../../packages/shared/src/index.ts';
import { DashboardLayout } from '../../components/DashboardLayout.tsx';
import { CrmSubNav } from '../../components/contacts/CrmSubNav.tsx';
import { Button } from '../../components/ui/button.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';
import { ApiClientError, apiClient } from '../../services/api.ts';

export function ContactTagsPage() {
  const { tenant, membership } = useAuth();
  const [tags, setTags] = useState<TagRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(TAG_COLOR_OPTIONS[0]);
  const [description, setDescription] = useState('');

  const canDelete =
    membership?.role === 'owner' ||
    membership?.role === 'admin' ||
    membership?.role === 'manager';

  const loadTags = useCallback(async () => {
    if (!tenant?.id) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.listTags(tenant.id);
      setTags(res.tags);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load tags.');
    } finally {
      setLoading(false);
    }
  }, [tenant?.id]);

  useEffect(() => {
    void loadTags();
  }, [loadTags]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant?.id || !name.trim()) return;
    setSaving(true);
    setError('');
    try {
      await apiClient.createTag(
        { name: name.trim(), color, description: description.trim() || null },
        tenant.id,
      );
      setName('');
      setDescription('');
      await loadTags();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create tag.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (tagId: string) => {
    if (!tenant?.id) return;
    setSaving(true);
    setError('');
    try {
      await apiClient.deleteTag(tagId, tenant.id);
      await loadTags();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to delete tag.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-4 sm:space-y-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-slate-900 truncate">
            Contact Tags
          </h1>
          <p className="hidden sm:block mt-1 text-sm text-slate-600">
            Organize contacts using color-coded tags synced across CRM filters and segments.
          </p>
        </div>

        <CrmSubNav />

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => void handleCreate(e)}
          className="bg-white border border-slate-200 rounded-xl p-5 grid sm:grid-cols-12 gap-3 items-end"
        >
          <div className="sm:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1">Tag Name *</label>
            <input
              required
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VIP Enterprise"
              className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="High-value accounts"
              className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Color</label>
            <div className="flex items-center gap-1.5 h-9">
              {TAG_COLOR_OPTIONS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColor(hex)}
                  aria-label={`Select color ${hex}`}
                  className={`h-5 w-5 rounded-full border-2 ${
                    color === hex ? 'border-slate-900 scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>
          <div className="sm:col-span-2">
            <Button size="sm" type="submit" disabled={saving || !name.trim()} className="w-full">
              <Plus className="h-3.5 w-3.5" />
              <span>Create Tag</span>
            </Button>
          </div>
        </form>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-10 flex items-center justify-center gap-2 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
              <span className="text-sm">Loading tags...</span>
            </div>
          ) : tags.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Tag className="h-8 w-8 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-900">No tags created yet</p>
              <p className="text-xs text-slate-500">
                Create your first tag above to organize and segment contacts.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {tags.map((tag) => (
                <div
                  key={tag.id}
                  className="p-4 flex items-center justify-between gap-4 hover:bg-slate-50"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className="h-3 w-3 rounded-full shrink-0"
                      style={{ backgroundColor: tag.color }}
                    />
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {tag.name}{' '}
                        <span className="ml-1.5 text-xs font-mono font-normal text-slate-400">
                          {tag.slug}
                        </span>
                      </p>
                      {tag.description && (
                        <p className="text-xs text-slate-500">{tag.description}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-medium text-slate-600 tabular-nums">
                      {tag.contactCount ?? 0} contacts
                    </span>
                    {canDelete && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleDelete(tag.id)}
                        className="p-1.5 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50"
                        title="Delete tag"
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
      </div>
    </DashboardLayout>
  );
}
