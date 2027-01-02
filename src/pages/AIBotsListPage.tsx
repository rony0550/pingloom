import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  Bot,
  Copy,
  Pause,
  Play,
  Plus,
  Search,
  Settings2,
  Trash2,
} from 'lucide-react';
import type {
  AIBotStatus,
  AIBotSummary,
  AIBotType,
  AIProviderPublicSummary,
} from '../../packages/shared/src/index.ts';
import { DashboardLayout } from '../components/DashboardLayout.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { Input } from '../components/ui/input.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiClient, ApiClientError } from '../services/api.ts';

const BOT_TYPE_LABELS: Record<AIBotType, string> = {
  customer_support: 'Customer Support',
  sales_assistant: 'Sales Assistant',
  lead_generation: 'Lead Generation',
  appointment_assistant: 'Appointment Assistant',
  general_assistant: 'General Assistant',
  custom: 'Custom',
};

const STATUS_DOT: Record<AIBotStatus, { label: string; dotClass: string; textClass: string }> = {
  active: { label: 'Active', dotClass: 'bg-emerald-500', textClass: 'text-emerald-700' },
  paused: { label: 'Paused', dotClass: 'bg-amber-500', textClass: 'text-amber-700' },
  draft: { label: 'Draft', dotClass: 'bg-slate-400', textClass: 'text-slate-600' },
  error: { label: 'Error', dotClass: 'bg-red-500', textClass: 'text-red-700' },
  archived: { label: 'Archived', dotClass: 'bg-slate-300', textClass: 'text-slate-500' },
};

const STATUS_FILTERS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'All Bots' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'draft', label: 'Draft' },
  { value: 'archived', label: 'Archived' },
];

export function AIBotsListPage() {
  const { tenant, membership } = useAuth();
  const [bots, setBots] = useState<AIBotSummary[]>([]);
  const [stats, setStats] = useState({ total: 0, active: 0, paused: 0, draft: 0, archived: 0 });
  const [providers, setProviders] = useState<AIProviderPublicSummary[]>([]);
  const [providersLoaded, setProvidersLoaded] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyBotId, setBusyBotId] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<AIBotSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AIBotSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canManageBots = useMemo(
    () =>
      membership?.role === 'owner' ||
      membership?.role === 'admin' ||
      membership?.role === 'manager',
    [membership?.role],
  );

  const loadData = useCallback(async () => {
    if (!tenant?.id) return;
    setLoading(true);
    setError(null);
    const errors: string[] = [];
    try {
      const [botsResult, providersResult] = await Promise.allSettled([
        apiClient.getAiBots(
          { status: statusFilter, search: searchQuery.trim() || undefined },
          tenant.id,
        ),
        apiClient.getAiProviders(tenant.id),
      ]);

      if (botsResult.status === 'fulfilled') {
        setBots(botsResult.value.bots);
        setStats(botsResult.value.stats);
      } else {
        errors.push(
          botsResult.reason instanceof Error
            ? botsResult.reason.message
            : 'Unable to load AI bots.',
        );
      }

      if (providersResult.status === 'fulfilled') {
        setProviders(providersResult.value.providers);
        setProvidersLoaded(true);
      } else {
        setProvidersLoaded(false);
        errors.push(
          providersResult.reason instanceof Error
            ? providersResult.reason.message
            : 'Unable to load AI provider status.',
        );
      }

      if (errors.length > 0) {
        setError(errors.join(' '));
      }
    } finally {
      setLoading(false);
    }
  }, [tenant?.id, statusFilter, searchQuery]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const anyProviderConfigured = useMemo(
    () => providers.some((p) => p.configured),
    [providers],
  );

  const handleToggleStatus = async (bot: AIBotSummary) => {
    if (!tenant?.id) return;
    setBusyBotId(bot.id);
    setError(null);
    setNotice(null);
    try {
      if (bot.status === 'active') {
        await apiClient.pauseAiBot(bot.id, tenant.id);
        setNotice(`Paused "${bot.name}".`);
      } else {
        await apiClient.activateAiBot(bot.id, tenant.id);
        setNotice(`Activated "${bot.name}".`);
      }
      await loadData();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to update bot status.',
      );
    } finally {
      setBusyBotId(null);
    }
  };

  const handleDuplicate = async (bot: AIBotSummary) => {
    if (!tenant?.id) return;
    setBusyBotId(bot.id);
    setError(null);
    setNotice(null);
    try {
      const res = await apiClient.duplicateAiBot(bot.id, tenant.id);
      setNotice(`Duplicated "${bot.name}" as draft "${res.bot.name}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to duplicate bot.');
    } finally {
      setBusyBotId(null);
    }
  };

  const handleArchiveConfirm = async () => {
    if (!tenant?.id || !archiveTarget) return;
    setBusyBotId(archiveTarget.id);
    setError(null);
    setNotice(null);
    try {
      await apiClient.archiveAiBot(archiveTarget.id, tenant.id);
      setNotice(`Archived "${archiveTarget.name}". Historical usage and conversation records are preserved.`);
      setArchiveTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to archive bot.');
    } finally {
      setBusyBotId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!tenant?.id || !deleteTarget) return;
    setBusyBotId(deleteTarget.id);
    setError(null);
    setNotice(null);
    try {
      await apiClient.deleteAiBot(deleteTarget.id, tenant.id);
      setNotice(`Deleted "${deleteTarget.name}" permanently.`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete bot.');
    } finally {
      setBusyBotId(null);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-4 sm:space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
              AI Bots
            </h1>
            <p className="hidden sm:block mt-1 text-sm text-slate-600">
              Create, configure, and assign tenant-isolated AI assistants to your connected WhatsApp Business numbers.
            </p>
          </div>
          {canManageBots && (
            <Link to="/dashboard/ai-bots/new" className="shrink-0">
              <Button className="whitespace-nowrap h-9 sm:h-10 px-3 sm:px-4 text-xs sm:text-sm gap-1.5">
                <Plus className="h-4 w-4 shrink-0" />
                <span>Create New Bot</span>
              </Button>
            </Link>
          )}
        </div>

        {!loading && providersLoaded && !anyProviderConfigured && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">No AI provider API key is configured on the backend</p>
              <p className="mt-0.5 text-amber-800">
                Configure at least one provider secret (<span className="font-mono">GEMINI_API_KEY</span>,{' '}
                <span className="font-mono">OPENAI_API_KEY</span>,{' '}
                <span className="font-mono">ANTHROPIC_API_KEY</span>, or{' '}
                <span className="font-mono">OPENROUTER_API_KEY</span>) on the server to test prompts in the Playground and activate live bots.
              </p>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            {notice}
          </div>
        )}

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <Card>
            <CardHeader className="p-3.5 sm:p-6 pb-3 sm:pb-4 space-y-1">
              <CardDescription className="text-xs sm:text-sm">Total Bots</CardDescription>
              <CardTitle className="text-xl sm:text-2xl font-mono tabular-nums">
                {stats.total}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="p-3.5 sm:p-6 pb-3 sm:pb-4 space-y-1">
              <CardDescription className="text-xs sm:text-sm">Active Bots</CardDescription>
              <CardTitle className="text-xl sm:text-2xl font-mono tabular-nums text-emerald-700">
                {stats.active}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="p-3.5 sm:p-6 pb-3 sm:pb-4 space-y-1">
              <CardDescription className="text-xs sm:text-sm">Paused Bots</CardDescription>
              <CardTitle className="text-xl sm:text-2xl font-mono tabular-nums text-amber-700">
                {stats.paused}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="p-3.5 sm:p-6 pb-3 sm:pb-4 space-y-1">
              <CardDescription className="text-xs sm:text-sm">Draft Bots</CardDescription>
              <CardTitle className="text-xl sm:text-2xl font-mono tabular-nums text-slate-700">
                {stats.draft}
              </CardTitle>
            </CardHeader>
          </Card>
        </div>

        {/* Filters and Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div
            className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-0.5 px-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="group"
            aria-label="Filter bots by status"
          >
            {STATUS_FILTERS.map((filter) => {
              const active = statusFilter === filter.value;
              return (
                <button
                  key={filter.value}
                  type="button"
                  onClick={() => setStatusFilter(filter.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>
          <div className="relative w-full md:w-72">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search bots by name or model..."
              className="pl-9 text-base sm:text-sm"
              aria-label="Search AI bots"
            />
          </div>
        </div>

        {/* Bot List */}
        {loading ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-slate-500">
              Loading AI bots...
            </CardContent>
          </Card>
        ) : bots.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center space-y-3">
              <div className="mx-auto h-11 w-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600">
                <Bot className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {statusFilter === 'all' && !searchQuery.trim()
                    ? 'No AI bots created yet'
                    : 'No AI bots match the current filter'}
                </h2>
                <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
                  {statusFilter === 'all' && !searchQuery.trim()
                    ? 'Create your first AI assistant, customize its system prompt, test it in the Playground, and assign it to a connected WhatsApp number.'
                    : 'Adjust your search query or status filter to view other bots in this workspace.'}
                </p>
              </div>
              {canManageBots && statusFilter === 'all' && !searchQuery.trim() && (
                <div className="pt-1">
                  <Link to="/dashboard/ai-bots/new">
                    <Button>
                      <Plus className="h-4 w-4" />
                      Create Your First AI Bot
                    </Button>
                  </Link>
                </div>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {bots.map((bot) => {
              const statusMeta = STATUS_DOT[bot.status] || STATUS_DOT.draft;
              const isBusy = busyBotId === bot.id;
              return (
                <Card key={bot.id}>
                  <CardContent className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5 sm:gap-4">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-3">
                        <Link
                          to={`/dashboard/ai-bots/${bot.id}`}
                          className="text-base font-semibold text-slate-900 hover:text-emerald-700 transition-colors truncate"
                        >
                          {bot.name}
                        </Link>
                        <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusMeta.textClass}`}>
                          <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} />
                          {statusMeta.label}
                        </span>
                      </div>

                      {bot.description && (
                        <p className="text-sm text-slate-600 line-clamp-2">{bot.description}</p>
                      )}

                      <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>{BOT_TYPE_LABELS[bot.botType] || bot.botType}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-700">
                          {bot.provider}/{bot.modelId}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{bot.language}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {bot.assignedDisplayPhoneNumber
                            ? `WhatsApp: ${bot.assignedDisplayPhoneNumber}`
                            : 'No phone number assigned'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Updated {new Date(bot.updatedAt).toLocaleDateString()}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Link to={`/dashboard/ai-bots/${bot.id}`}>
                        <Button variant="outline" size="sm" className="whitespace-nowrap">
                          <Settings2 className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                      </Link>

                      {canManageBots && bot.status !== 'archived' && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => void handleToggleStatus(bot)}
                            className="whitespace-nowrap"
                          >
                            {bot.status === 'active' ? (
                              <>
                                <Pause className="h-3.5 w-3.5" />
                                Pause
                              </>
                            ) : (
                              <>
                                <Play className="h-3.5 w-3.5" />
                                Activate
                              </>
                            )}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => void handleDuplicate(bot)}
                            className="whitespace-nowrap"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            Duplicate
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => setArchiveTarget(bot)}
                            className="whitespace-nowrap text-red-700 hover:bg-red-50 hover:border-red-200"
                          >
                            <Archive className="h-3.5 w-3.5" />
                            Archive
                          </Button>
                        </>
                      )}
                      {canManageBots && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => setDeleteTarget(bot)}
                          className="whitespace-nowrap text-red-700 hover:bg-red-50 hover:border-red-200"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Archive Confirmation Modal */}
      {archiveTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="archive-bot-title"
        >
          <Card className="w-full max-w-md max-h-[90dvh] overflow-y-auto shadow-lg">
            <CardHeader>
              <CardTitle id="archive-bot-title">Archive AI Bot</CardTitle>
              <CardDescription>
                Archiving <span className="font-semibold text-slate-900">{archiveTarget.name}</span>{' '}
                will deactivate any WhatsApp phone assignments and stop automated replies.
                Historical token usage and conversation records will remain intact.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex items-center justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setArchiveTarget(null)}
                disabled={busyBotId === archiveTarget.id}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => void handleArchiveConfirm()}
                disabled={busyBotId === archiveTarget.id}
              >
                {busyBotId === archiveTarget.id ? 'Archiving...' : 'Archive Bot'}
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-bot-title"
        >
          <Card className="w-full max-w-md max-h-[90dvh] overflow-y-auto shadow-lg">
            <CardHeader>
              <CardTitle id="delete-bot-title">Delete AI Bot</CardTitle>
              <CardDescription>
                Permanently delete{' '}
                <span className="font-semibold text-slate-900">{deleteTarget.name}</span>? This
                removes the bot along with its settings, phone assignments, and usage records. This
                action cannot be undone.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex items-center justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setDeleteTarget(null)}
                disabled={busyBotId === deleteTarget.id}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => void handleDeleteConfirm()}
                disabled={busyBotId === deleteTarget.id}
              >
                {busyBotId === deleteTarget.id ? 'Deleting...' : 'Delete Bot'}
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
    </DashboardLayout>
  );
}
