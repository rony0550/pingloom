/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Database,
  FileText,
  FolderPlus,
  HardDrive,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  KnowledgeBaseRecord,
  KnowledgeBaseUsageSummary,
} from '../../packages/shared/src/index.ts';
import { DashboardLayout } from '../components/DashboardLayout.tsx';
import { Button } from '../components/ui/button.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { ApiClientError, apiClient } from '../services/api.ts';

export function KnowledgeBasePage() {
  const { tenant } = useAuth();
  const navigate = useNavigate();
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBaseRecord[]>([]);
  const [usage, setUsage] = useState<KnowledgeBaseUsageSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newKbName, setNewKbName] = useState('');
  const [newKbDescription, setNewKbDescription] = useState('');
  const [newKbCategory, setNewKbCategory] = useState('faqs');
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadKnowledgeBases = useCallback(async () => {
    if (!tenant?.id) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.listKnowledgeBases(tenant.id);
      setKnowledgeBases(res.knowledgeBases);
      setUsage(res.usage);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load knowledge bases.');
    } finally {
      setLoading(false);
    }
  }, [tenant?.id]);

  useEffect(() => {
    void loadKnowledgeBases();
  }, [loadKnowledgeBases]);

  const handleCreateKb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant?.id || !newKbName.trim()) return;
    setCreating(true);
    setError('');
    try {
      const res = await apiClient.createKnowledgeBase(
        {
          name: newKbName.trim(),
          description: newKbDescription.trim(),
          category: newKbCategory,
        },
        tenant.id,
      );
      setShowCreateModal(false);
      setNewKbName('');
      setNewKbDescription('');
      navigate(`/dashboard/knowledge-base/${res.knowledgeBase.id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create knowledge base.');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteKb = async (kbId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!tenant?.id) return;
    setBusyId(kbId);
    setError('');
    try {
      await apiClient.deleteKnowledgeBase(kbId, tenant.id);
      setConfirmDeleteId(null);
      await loadKnowledgeBases();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to delete knowledge base.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-4 sm:space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-2.5 sm:gap-4">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2 truncate">
              <BookOpen className="h-5 w-5 sm:h-7 sm:w-7 text-teal-600 shrink-0" />
              <span className="truncate">Knowledge Base</span>
              <span className="hidden sm:inline">&amp; RAG</span>
            </h1>
            <p className="hidden sm:block text-sm text-slate-500 mt-1">
              Organize business documents, FAQs, and product catalogs to power grounded, accurate AI bot replies.
            </p>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <Button
              variant="outline"
              aria-label="Refresh knowledge bases"
              onClick={() => void loadKnowledgeBases()}
              disabled={loading}
              className="h-9 sm:h-10 px-2.5 sm:px-3"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''} sm:mr-2`} />
              <span className="hidden sm:inline">Refresh</span>
            </Button>
            <Button
              onClick={() => setShowCreateModal(true)}
              className="whitespace-nowrap h-9 sm:h-10 px-3 sm:px-4 text-xs sm:text-sm"
            >
              <Plus className="h-4 w-4 sm:mr-2 shrink-0" />
              <span>New</span>
              <span className="hidden sm:inline"> Knowledge Base</span>
            </Button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Usage Summary Cards */}
        {usage && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-sm">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs sm:text-sm font-medium text-slate-500 truncate">Knowledge Bases</span>
                <Database className="h-4 w-4 sm:h-5 sm:w-5 text-teal-600 shrink-0" />
              </div>
              <div className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">{usage.totalKnowledgeBases}</div>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 sm:mt-1 truncate">Isolated vector stores</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-sm">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs sm:text-sm font-medium text-slate-500 truncate">Total Sources</span>
                <FileText className="h-4 w-4 sm:h-5 sm:w-5 text-indigo-600 shrink-0" />
              </div>
              <div className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">{usage.totalDocuments}</div>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 sm:mt-1 truncate">{usage.completedDocuments} ready</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-sm">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs sm:text-sm font-medium text-slate-500 truncate">Storage Used</span>
                <HardDrive className="h-4 w-4 sm:h-5 sm:w-5 text-amber-600 shrink-0" />
              </div>
              <div className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
                {(usage.totalStorageBytes / 1024).toFixed(1)} KB
              </div>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 sm:mt-1 truncate">Parsed &amp; chunked</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-sm">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs sm:text-sm font-medium text-slate-500 truncate">RAG Engine</span>
                <Sparkles className="h-4 w-4 sm:h-5 sm:w-5 text-teal-600 shrink-0" />
              </div>
              <div className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-bold text-teal-600">Active</div>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 sm:mt-1 truncate">Grounded replies</p>
            </div>
          </div>
        )}

        {/* KB Grid */}
        {loading && knowledgeBases.length === 0 ? (
          <div className="flex justify-center items-center py-16">
            <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
          </div>
        ) : knowledgeBases.length === 0 ? (
          <div className="text-center rounded-2xl border-2 border-dashed border-slate-200 bg-white p-12 shadow-sm">
            <BookOpen className="mx-auto h-12 w-12 text-slate-400" />
            <h3 className="mt-4 text-base font-semibold text-slate-900">No knowledge bases yet</h3>
            <p className="mt-1 text-sm text-slate-500">
              Create your first knowledge base to upload FAQs, pricing sheets, or product documents.
            </p>
            <div className="mt-6">
              <Button onClick={() => setShowCreateModal(true)}>
                <Plus className="h-4 w-4 mr-2" />
                Create Knowledge Base
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {knowledgeBases.map((kb) => (
              <div
                key={kb.id}
                onClick={() => navigate(`/dashboard/knowledge-base/${kb.id}`)}
                className="group relative rounded-xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm hover:shadow-md transition cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="inline-flex items-center rounded-md bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-700 uppercase tracking-wide">
                        {kb.category}
                      </span>
                      <span className="ml-2 inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 uppercase">
                        {kb.status}
                      </span>
                    </div>
                    {confirmDeleteId === kb.id ? (
                      <div
                        className="flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={(e) => void handleDeleteKb(kb.id, e)}
                          disabled={busyId === kb.id}
                          className="rounded-md bg-red-600 px-2 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          {busyId === kb.id ? 'Deleting...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(null);
                          }}
                          disabled={busyId === kb.id}
                          className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteId(kb.id);
                        }}
                        disabled={busyId === kb.id}
                        className="text-slate-400 hover:text-red-600 p-1 rounded transition"
                        title="Delete knowledge base"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <h3 className="mt-3 text-lg font-semibold text-slate-900 group-hover:text-teal-600 transition">
                    {kb.name}
                  </h3>
                  <p className="mt-1 text-sm text-slate-500 line-clamp-2">
                    {kb.description || 'No description provided.'}
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span className="flex items-center gap-1 font-medium text-slate-700">
                    <FileText className="h-4 w-4 text-teal-600" />
                    {kb.documentCount ?? 0} sources
                  </span>
                  <span>{kb.completedDocumentCount ?? 0} ready</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Create Knowledge Base Modal */}
        {showCreateModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl bg-white p-5 sm:p-6 shadow-xl space-y-4">
              <h2 className="text-lg font-semibold text-slate-900">Create Knowledge Base</h2>
              <form onSubmit={handleCreateKb} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700">Name</label>
                  <input
                    type="text"
                    required
                    value={newKbName}
                    onChange={(e) => setNewKbName(e.target.value)}
                    placeholder="e.g. Product Catalog & Pricing 2026"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Category</label>
                  <select
                    value={newKbCategory}
                    onChange={(e) => setNewKbCategory(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  >
                    <option value="faqs">FAQs</option>
                    <option value="products">Products</option>
                    <option value="services">Services</option>
                    <option value="pricing">Pricing</option>
                    <option value="policies">Policies & Guidelines</option>
                    <option value="company_info">Company Info</option>
                    <option value="support">Support Procedures</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Description (Optional)</label>
                  <textarea
                    rows={3}
                    value={newKbDescription}
                    onChange={(e) => setNewKbDescription(e.target.value)}
                    placeholder="Briefly describe what information this knowledge base contains..."
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  />
                </div>
                <div className="flex justify-end gap-3 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowCreateModal(false)}
                    disabled={creating}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={creating}>
                    {creating && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                    Create Knowledge Base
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
