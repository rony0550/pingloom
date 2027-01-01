/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  FileText,
  Globe,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  KnowledgeBaseRecord,
  KnowledgeSearchResultItem,
  KnowledgeSourceRecord,
} from '../../packages/shared/src/index.ts';
import { DashboardLayout } from '../components/DashboardLayout.tsx';
import { Button } from '../components/ui/button.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { ApiClientError, apiClient } from '../services/api.ts';

export function KnowledgeBaseDetailPage() {
  const { tenant } = useAuth();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [kb, setKb] = useState<KnowledgeBaseRecord | null>(null);
  const [sources, setSources] = useState<KnowledgeSourceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Add Source Modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [sourceType, setSourceType] = useState<'txt' | 'url'>('txt');
  const [sourceTitle, setSourceTitle] = useState('');
  const [sourceContent, setSourceContent] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busySourceId, setBusySourceId] = useState<string | null>(null);
  const [confirmDeleteSourceId, setConfirmDeleteSourceId] = useState<string | null>(null);

  // Search Test Sandbox state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchThreshold, setSearchThreshold] = useState(0.2);
  const [searchResults, setSearchResults] = useState<KnowledgeSearchResultItem[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searching, setSearching] = useState(false);

  const loadKbDetails = useCallback(async () => {
    if (!tenant?.id || !id) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.getKnowledgeBase(id, tenant.id);
      setKb(res.knowledgeBase);
      setSources(res.sources);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load knowledge base details.');
    } finally {
      setLoading(false);
    }
  }, [tenant?.id, id]);

  useEffect(() => {
    void loadKbDetails();
  }, [loadKbDetails]);

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant?.id || !id || !sourceTitle.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      await apiClient.createKnowledgeSource(
        id,
        {
          title: sourceTitle.trim(),
          type: sourceType,
          rawContent: sourceType === 'txt' ? sourceContent : undefined,
          sourceUrl: sourceType === 'url' ? sourceUrl : undefined,
        },
        tenant.id,
      );
      setShowAddModal(false);
      setSourceTitle('');
      setSourceContent('');
      setSourceUrl('');
      await loadKbDetails();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to add knowledge source.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    if (!sourceTitle.trim()) {
      setSourceTitle(file.name.replace(/\.[^.]+$/, ''));
    }
    setSourceContent(text.slice(0, 120000));
  };

  const handleDeleteSource = async (sourceId: string) => {
    if (!tenant?.id || !id) return;
    setBusySourceId(sourceId);
    setError('');
    try {
      await apiClient.deleteKnowledgeSource(id, sourceId, tenant.id);
      setConfirmDeleteSourceId(null);
      await loadKbDetails();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to delete knowledge source.');
    } finally {
      setBusySourceId(null);
    }
  };

  const handleRunSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant?.id || !id || !searchQuery.trim()) return;
    setSearching(true);
    setError('');
    try {
      const res = await apiClient.searchKnowledge(
        id,
        {
          query: searchQuery.trim(),
          similarityThreshold: searchThreshold,
          topK: 5,
        },
        tenant.id,
      );
      setSearchResults(res.results);
      setHasSearched(true);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to perform vector search.');
    } finally {
      setSearching(false);
    }
  };

  if (loading && !kb) {
    return (
      <DashboardLayout>
        <div className="flex justify-center items-center py-24">
          <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
        </div>
      </DashboardLayout>
    );
  }

  if (!kb) {
    return (
      <DashboardLayout>
        <div className="text-center py-16 space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">Knowledge Base not found</h2>
          <Button onClick={() => navigate('/dashboard/knowledge-base')}>Back to Knowledge Bases</Button>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-4 sm:space-y-6">
        {/* Navigation & Title */}
        <div className="space-y-2">
          <Link
            to="/dashboard/knowledge-base"
            className="inline-flex items-center text-xs sm:text-sm font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4 mr-1" />
            Back to Knowledge Bases
          </Link>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
                  {kb.name}
                </h1>
                <span className="hidden sm:inline-flex items-center rounded-md bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-700 uppercase tracking-wide shrink-0">
                  {kb.category}
                </span>
              </div>
              <p className="hidden sm:block text-sm text-slate-500 mt-1">
                {kb.description || 'No description provided.'}
              </p>
            </div>
            <Button
              onClick={() => setShowAddModal(true)}
              className="whitespace-nowrap shrink-0 h-9 sm:h-10 px-3 sm:px-4 text-xs sm:text-sm"
            >
              <Plus className="h-4 w-4 sm:mr-2 shrink-0" />
              <span>Add Source</span>
            </Button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Main Grid: Sources List & Vector Search Test Sandbox */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Cols: Sources */}
          <div className="lg:col-span-2 space-y-6">
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="font-semibold text-slate-900 flex items-center gap-2">
                  <FileText className="h-5 w-5 text-teal-600" />
                  Knowledge Sources ({sources.length})
                </h2>
                <Button variant="outline" size="sm" onClick={() => void loadKbDetails()}>
                  <RefreshCw className="h-3.5 w-3.5 mr-1" />
                  Refresh
                </Button>
              </div>

              {sources.length === 0 ? (
                <div className="p-12 text-center text-slate-500 space-y-3">
                  <FileText className="mx-auto h-10 w-10 text-slate-300" />
                  <p className="text-sm">No sources added to this knowledge base yet.</p>
                  <Button size="sm" onClick={() => setShowAddModal(true)}>
                    Add First Source
                  </Button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {sources.map((src) => (
                    <div key={src.id} className="p-6 flex items-start justify-between gap-4 hover:bg-slate-50/50 transition">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">{src.fileName}</span>
                          <span className="inline-flex items-center rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 uppercase">
                            {src.sourceType}
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs text-teal-600 font-medium">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Ready ({src.chunkCount} chunks)
                          </span>
                        </div>
                        {src.sourceUrl && (
                          <a
                            href={src.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs text-teal-600 hover:underline flex items-center gap-1"
                          >
                            <Globe className="h-3 w-3" />
                            {src.sourceUrl}
                          </a>
                        )}
                        <p className="text-xs text-slate-500">
                          {src.extractedTextLength} characters parsed • Added{' '}
                          {new Date(src.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      {confirmDeleteSourceId === src.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDeleteSource(src.id)}
                            disabled={busySourceId === src.id}
                            className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                          >
                            {busySourceId === src.id ? 'Deleting...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSourceId(null)}
                            disabled={busySourceId === src.id}
                            className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSourceId(src.id)}
                          disabled={busySourceId === src.id}
                          className="text-slate-400 hover:text-red-600 p-1.5 rounded transition"
                          title="Delete source"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Col: Vector Search Test Sandbox */}
          <div className="space-y-6">
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <h2 className="font-semibold text-slate-900 flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-teal-600" />
                RAG Search Playground
              </h2>
              <p className="text-xs text-slate-500">
                Test how your AI bots will query this knowledge base for relevant context when answering customer messages.
              </p>

              <form onSubmit={handleRunSearch} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Test Query</label>
                  <input
                    type="text"
                    required
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="e.g. What is your return policy?"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Similarity Threshold: {searchThreshold}
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="0.8"
                    step="0.05"
                    value={searchThreshold}
                    onChange={(e) => setSearchThreshold(parseFloat(e.target.value))}
                    className="mt-1 w-full accent-teal-600"
                  />
                </div>
                <Button type="submit" disabled={searching || !searchQuery.trim()} className="w-full">
                  {searching && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                  Run Vector Search
                </Button>
              </form>

              {/* Search Results */}
              {hasSearched && searchResults.length === 0 && (
                <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                  No matching chunks found at similarity threshold {searchThreshold}. Try lowering the threshold or adding relevant source text.
                </div>
              )}
              {searchResults.length > 0 && (
                <div className="mt-4 space-y-3 pt-4 border-t border-slate-100">
                  <h3 className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
                    Retrieved Chunks ({searchResults.length})
                  </h3>
                  {searchResults.map((item) => (
                    <div key={item.chunkId} className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                      <div className="flex items-center justify-between text-xs font-medium text-slate-600">
                        <span>Score: {item.similarityScore}</span>
                        <span>{item.sourceName || 'Source'}</span>
                      </div>
                      <p className="text-xs text-slate-800 line-clamp-3">{item.content}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Add Source Modal */}
        {showAddModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl bg-white p-5 sm:p-6 shadow-xl space-y-4">
              <h2 className="text-lg font-semibold text-slate-900">Add Knowledge Source</h2>
              <div className="flex gap-2 border-b border-slate-200 pb-3 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setSourceType('txt')}
                  className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition whitespace-nowrap shrink-0 ${
                    sourceType === 'txt' ? 'bg-teal-50 text-teal-700 font-semibold' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Text / File Upload
                </button>
                <button
                  type="button"
                  onClick={() => setSourceType('url')}
                  className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition whitespace-nowrap shrink-0 ${
                    sourceType === 'url' ? 'bg-teal-50 text-teal-700 font-semibold' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Website URL Import
                </button>
              </div>

              <form onSubmit={handleAddSource} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700">Source Title / Document Name</label>
                  <input
                    type="text"
                    required
                    value={sourceTitle}
                    onChange={(e) => setSourceTitle(e.target.value)}
                    placeholder="e.g. Refund Policy FAQs"
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  />
                </div>

                {sourceType === 'txt' ? (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Optional: Load from `.txt`, `.md`, or `.csv` file
                      </label>
                      <input
                        type="file"
                        accept=".txt,.md,.csv,text/plain,text/markdown,text/csv"
                        onChange={(e) => void handleFileImport(e)}
                        className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-slate-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-700 hover:file:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700">Document Content / FAQ Text</label>
                      <textarea
                        rows={6}
                        required
                        value={sourceContent}
                        onChange={(e) => setSourceContent(e.target.value)}
                        placeholder="Paste your business FAQs, product specs, or policy text here..."
                        className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 shadow-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500 font-mono text-xs"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-sm font-medium text-slate-700">Target URL</label>
                    <input
                      type="url"
                      required
                      value={sourceUrl}
                      onChange={(e) => setSourceUrl(e.target.value)}
                      placeholder="https://yourbusiness.com/help/pricing"
                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                    />
                  </div>
                )}

                <div className="flex justify-end gap-3 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowAddModal(false)}
                    disabled={submitting}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={submitting}>
                    {submitting && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                    Process & Index Source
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
