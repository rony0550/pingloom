import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  BookOpen,
  Copy,
  Eraser,
  Pause,
  Phone,
  Play,
  Plus,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  Trash2,
  Unplug,
} from 'lucide-react';
import {
  AI_BOT_PERSONALITIES,
  AI_BOT_TYPES,
  AI_SUPPORTED_LANGUAGES,
  DEFAULT_BOT_SYSTEM_PROMPT,
  type AIBotKnowledgeBaseRecord,
  type AIBotPersonality,
  type AIBotPhoneAssignmentRecord,
  type AIBotSettingsRecord,
  type AIBotStatus,
  type AIBotSummary,
  type AIBotType,
  type AIBotUsageRecord,
  type AIBotUsageSummary,
  type AIModelDescriptor,
  type AIProviderId,
  type AIProviderPublicSummary,
  type AISupportedLanguage,
  type KnowledgeBaseRecord,
  type PlaygroundTestResult,
} from '../../packages/shared/src/index.ts';
import { DashboardLayout } from '../components/DashboardLayout.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { Input } from '../components/ui/input.tsx';
import { Label } from '../components/ui/label.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiClient, type AvailableBotPhoneNumber } from '../services/api.ts';

type EditorTab = 'overview' | 'prompt' | 'knowledge' | 'settings' | 'playground' | 'usage';

interface PlaygroundMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  meta?: {
    modelId: string;
    latencyMs: number;
    totalTokens: number;
    estimatedCost: number;
  };
}

const STATUS_DOT: Record<AIBotStatus, { label: string; dotClass: string; textClass: string }> = {
  active: { label: 'Active', dotClass: 'bg-emerald-500', textClass: 'text-emerald-700' },
  paused: { label: 'Paused', dotClass: 'bg-amber-500', textClass: 'text-amber-700' },
  draft: { label: 'Draft', dotClass: 'bg-slate-400', textClass: 'text-slate-600' },
  error: { label: 'Error', dotClass: 'bg-red-500', textClass: 'text-red-700' },
  archived: { label: 'Archived', dotClass: 'bg-slate-300', textClass: 'text-slate-500' },
};

export function AIBotEditorPage() {
  const { botId } = useParams<{ botId: string }>();
  const { tenant, membership } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<EditorTab>('overview');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [bot, setBot] = useState<AIBotSummary | null>(null);
  const [settings, setSettings] = useState<AIBotSettingsRecord | null>(null);
  const [assignments, setAssignments] = useState<AIBotPhoneAssignmentRecord[]>([]);
  const [usageSummary, setUsageSummary] = useState<AIBotUsageSummary | null>(null);
  const [usageHistory, setUsageHistory] = useState<AIBotUsageRecord[]>([]);
  const [providers, setProviders] = useState<AIProviderPublicSummary[]>([]);
  const [models, setModels] = useState<AIModelDescriptor[]>([]);
  const [availablePhones, setAvailablePhones] = useState<AvailableBotPhoneNumber[]>([]);

  // Editable bot fields
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [botType, setBotType] = useState<AIBotType>('customer_support');
  const [provider, setProvider] = useState<AIProviderId>('gemini');
  const [modelId, setModelId] = useState('');
  const [language, setLanguage] = useState<AISupportedLanguage>('English');
  const [personality, setPersonality] = useState<AIBotPersonality>('professional');
  const [temperature, setTemperature] = useState(0.4);
  const [maxOutputTokens, setMaxOutputTokens] = useState(1024);
  const [systemPrompt, setSystemPrompt] = useState('');
  const [welcomeMessage, setWelcomeMessage] = useState('');
  const [fallbackMessage, setFallbackMessage] = useState('');
  const [responseEnabled, setResponseEnabled] = useState(true);

  // Editable settings fields
  const [responseLanguage, setResponseLanguage] = useState<AISupportedLanguage>('English');
  const [detectUserLanguage, setDetectUserLanguage] = useState(false);
  const [useConversationHistory, setUseConversationHistory] = useState(true);
  const [conversationHistoryLimit, setConversationHistoryLimit] = useState(10);
  const [responseDelaySeconds, setResponseDelaySeconds] = useState(0);
  const [typingIndicatorEnabled, setTypingIndicatorEnabled] = useState(true);
  const [welcomeMessageEnabled, setWelcomeMessageEnabled] = useState(true);
  const [fallbackEnabled, setFallbackEnabled] = useState(true);
  const [maximumResponseLength, setMaximumResponseLength] = useState(1200);

  // Phone assignment selection
  const [selectedPhoneId, setSelectedPhoneId] = useState('');
  const [assignBusy, setAssignBusy] = useState(false);

  // Knowledge Base (RAG) linking state
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBaseRecord[]>([]);
  const [botKbAssignments, setBotKbAssignments] = useState<AIBotKnowledgeBaseRecord[]>([]);
  const [selectedKbId, setSelectedKbId] = useState('');
  const [kbThreshold, setKbThreshold] = useState(0.25);
  const [kbTopK, setKbTopK] = useState(5);
  const [kbBusy, setKbBusy] = useState(false);

  // Playground test state
  const [playgroundInput, setPlaygroundInput] = useState('');
  const [playgroundMessages, setPlaygroundMessages] = useState<PlaygroundMessage[]>([]);
  const [playgroundBusy, setPlaygroundBusy] = useState(false);
  const [playgroundError, setPlaygroundError] = useState<string | null>(null);
  const [lastTestResult, setLastTestResult] = useState<PlaygroundTestResult | null>(null);

  const canManage = useMemo(
    () =>
      membership?.role === 'owner' ||
      membership?.role === 'admin' ||
      membership?.role === 'manager',
    [membership?.role],
  );

  const hydrateFromServer = useCallback(
    (detail: {
      bot: AIBotSummary;
      settings: AIBotSettingsRecord;
      assignments: AIBotPhoneAssignmentRecord[];
      usageSummary: AIBotUsageSummary;
      usageHistory: AIBotUsageRecord[];
    }) => {
      setBot(detail.bot);
      setSettings(detail.settings);
      setAssignments(detail.assignments);
      setUsageSummary(detail.usageSummary);
      setUsageHistory(detail.usageHistory);

      setName(detail.bot.name);
      setDescription(detail.bot.description);
      setBotType(detail.bot.botType);
      setProvider(detail.bot.provider);
      setModelId(detail.bot.modelId);
      setLanguage(detail.bot.language);
      setPersonality(detail.bot.personality);
      setTemperature(detail.bot.temperature);
      setMaxOutputTokens(detail.bot.maxOutputTokens);
      setSystemPrompt(detail.bot.systemPrompt);
      setWelcomeMessage(detail.bot.welcomeMessage);
      setFallbackMessage(detail.bot.fallbackMessage);
      setResponseEnabled(detail.bot.responseEnabled);

      setResponseLanguage(detail.settings.responseLanguage);
      setDetectUserLanguage(detail.settings.detectUserLanguage);
      setUseConversationHistory(detail.settings.useConversationHistory);
      setConversationHistoryLimit(detail.settings.conversationHistoryLimit);
      setResponseDelaySeconds(detail.settings.responseDelaySeconds);
      setTypingIndicatorEnabled(detail.settings.typingIndicatorEnabled);
      setWelcomeMessageEnabled(detail.settings.welcomeMessageEnabled);
      setFallbackEnabled(detail.settings.fallbackEnabled);
      setMaximumResponseLength(detail.settings.maximumResponseLength);
    },
    [],
  );

  const loadAll = useCallback(async () => {
    if (!tenant?.id || !botId) return;
    setLoading(true);
    setError(null);
    try {
      const [detail, provRes, modelRes, phoneRes, kbListRes, botKbRes] = await Promise.all([
        apiClient.getAiBotDetail(botId, tenant.id),
        apiClient.getAiProviders(tenant.id),
        apiClient.getAiModels(undefined, tenant.id),
        apiClient.getAvailableBotPhones(tenant.id),
        apiClient.listKnowledgeBases(tenant.id),
        apiClient.listBotKnowledgeBases(botId, tenant.id),
      ]);
      hydrateFromServer(detail);
      setProviders(provRes.providers);
      setModels(modelRes.models);
      setAvailablePhones(phoneRes.phoneNumbers);
      setKnowledgeBases(kbListRes.knowledgeBases);
      setBotKbAssignments(botKbRes.assignments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load AI bot.');
    } finally {
      setLoading(false);
    }
  }, [tenant?.id, botId, hydrateFromServer]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const promptDirty = useMemo(
    () => Boolean(bot && systemPrompt !== bot.systemPrompt),
    [bot, systemPrompt],
  );

  const modelsForSelectedProvider = useMemo(
    () => models.filter((m) => m.provider === provider),
    [models, provider],
  );

  const selectedModel = useMemo(
    () => modelsForSelectedProvider.find((m) => m.modelId === modelId) ?? null,
    [modelsForSelectedProvider, modelId],
  );

  const activeAssignments = useMemo(
    () => assignments.filter((a) => a.status === 'active'),
    [assignments],
  );

  const eligiblePhones = useMemo(
    () => availablePhones.filter((p) => p.eligible),
    [availablePhones],
  );

  const handleSaveBotAndSettings = async (customSuccessMessage?: string) => {
    if (!tenant?.id || !bot) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const [botRes, settingsRes] = await Promise.all([
        apiClient.updateAiBot(
          bot.id,
          {
            name: name.trim(),
            description: description.trim(),
            botType,
            provider,
            modelId,
            language,
            personality,
            temperature,
            maxOutputTokens,
            systemPrompt: systemPrompt.trim(),
            welcomeMessage: welcomeMessage.trim(),
            fallbackMessage: fallbackMessage.trim(),
            responseEnabled,
          },
          tenant.id,
        ),
        apiClient.updateAiBotSettings(
          bot.id,
          {
            responseLanguage,
            detectUserLanguage,
            useConversationHistory,
            conversationHistoryLimit,
            responseDelaySeconds,
            typingIndicatorEnabled,
            welcomeMessageEnabled,
            fallbackEnabled,
            maximumResponseLength,
          },
          tenant.id,
        ),
      ]);
      setBot(botRes.bot);
      setSettings(settingsRes.settings);
      setNotice(customSuccessMessage || 'Bot configuration saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save bot configuration.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!tenant?.id || !bot) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      if (bot.status === 'active') {
        const res = await apiClient.pauseAiBot(bot.id, tenant.id);
        setBot(res.bot);
        setNotice('Bot paused. Inbound messages will not trigger this bot until reactivated.');
      } else {
        const res = await apiClient.activateAiBot(bot.id, tenant.id);
        setBot(res.bot);
        setNotice('Bot activated and ready on its assigned WhatsApp Business phone number.');
      }
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change bot status.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async () => {
    if (!tenant?.id || !bot) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiClient.duplicateAiBot(bot.id, tenant.id);
      navigate(`/dashboard/ai-bots/${res.bot.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to duplicate bot.');
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async () => {
    if (!tenant?.id || !bot) return;
    setSaving(true);
    setError(null);
    try {
      await apiClient.archiveAiBot(bot.id, tenant.id);
      navigate('/dashboard/ai-bots');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to archive bot.');
    } finally {
      setSaving(false);
    }
  };

  const handleAssignPhone = async () => {
    if (!tenant?.id || !bot || !selectedPhoneId) return;
    setAssignBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiClient.assignAiBotPhone(bot.id, selectedPhoneId, true, tenant.id);
      setSelectedPhoneId('');
      setNotice('WhatsApp phone number assigned to this bot.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign WhatsApp phone number.');
    } finally {
      setAssignBusy(false);
    }
  };

  const handleUnassignPhone = async (phoneId: string) => {
    if (!tenant?.id || !bot) return;
    setAssignBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiClient.unassignAiBotPhone(bot.id, phoneId, tenant.id);
      setNotice('WhatsApp phone number unassigned.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unassign WhatsApp phone number.');
    } finally {
      setAssignBusy(false);
    }
  };

  const handleAssignKnowledgeBase = async () => {
    if (!tenant?.id || !bot || !selectedKbId) return;
    setKbBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiClient.assignBotKnowledgeBase(
        bot.id,
        {
          knowledgeBaseId: selectedKbId,
          enabled: true,
          similarityThreshold: kbThreshold,
          topK: kbTopK,
        },
        tenant.id,
      );
      setSelectedKbId('');
      setNotice('Knowledge Base linked to this AI bot for RAG grounding.');
      const res = await apiClient.listBotKnowledgeBases(bot.id, tenant.id);
      setBotKbAssignments(res.assignments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to link knowledge base.');
    } finally {
      setKbBusy(false);
    }
  };

  const handleToggleBotKnowledgeBase = async (assignment: AIBotKnowledgeBaseRecord) => {
    if (!tenant?.id || !bot) return;
    setKbBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiClient.assignBotKnowledgeBase(
        bot.id,
        {
          knowledgeBaseId: assignment.knowledgeBaseId,
          enabled: !assignment.enabled,
          similarityThreshold: assignment.similarityThreshold,
          topK: assignment.topK,
        },
        tenant.id,
      );
      const res = await apiClient.listBotKnowledgeBases(bot.id, tenant.id);
      setBotKbAssignments(res.assignments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update knowledge base link.');
    } finally {
      setKbBusy(false);
    }
  };

  const handleUnassignKnowledgeBase = async (knowledgeBaseId: string) => {
    if (!tenant?.id || !bot) return;
    setKbBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiClient.unassignBotKnowledgeBase(bot.id, knowledgeBaseId, tenant.id);
      setNotice('Knowledge Base unlinked from this AI bot.');
      const res = await apiClient.listBotKnowledgeBases(bot.id, tenant.id);
      setBotKbAssignments(res.assignments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unlink knowledge base.');
    } finally {
      setKbBusy(false);
    }
  };

  const handleSendTestMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant?.id || !bot || !playgroundInput.trim()) return;

    const userText = playgroundInput.trim();
    const historyPayload = playgroundMessages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const userTurn: PlaygroundMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: userText,
    };

    setPlaygroundMessages((prev) => [...prev, userTurn]);
    setPlaygroundInput('');
    setPlaygroundError(null);
    setPlaygroundBusy(true);

    try {
      const { result } = await apiClient.testAiBot(
        bot.id,
        { message: userText, history: historyPayload },
        tenant.id,
      );
      setLastTestResult(result);
      setPlaygroundMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: result.reply,
          meta: {
            modelId: `${result.provider}/${result.modelId}`,
            latencyMs: result.latencyMs,
            totalTokens: result.usage.totalTokens,
            estimatedCost: result.usage.estimatedCost,
          },
        },
      ]);
      const usageRes = await apiClient.getAiBotUsage(bot.id, tenant.id);
      setUsageSummary(usageRes.summary);
      setUsageHistory(usageRes.records);
    } catch (err) {
      setPlaygroundError(
        err instanceof Error ? err.message : 'Playground test failed.',
      );
    } finally {
      setPlaygroundBusy(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout>
        <Card>
          <CardContent className="py-12 text-center text-sm text-slate-500">
            Loading AI bot configuration...
          </CardContent>
        </Card>
      </DashboardLayout>
    );
  }

  if (!bot || !settings) {
    return (
      <DashboardLayout>
        <Card>
          <CardContent className="py-12 text-center space-y-3">
            <p className="text-sm text-red-700">{error || 'AI bot not found.'}</p>
            <Link to="/dashboard/ai-bots">
              <Button variant="outline">Back to AI Bots</Button>
            </Link>
          </CardContent>
        </Card>
      </DashboardLayout>
    );
  }

  const statusMeta = STATUS_DOT[bot.status] || STATUS_DOT.draft;
  const isArchived = bot.status === 'archived';

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* Top Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <Link
              to="/dashboard/ai-bots"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to AI Bots
            </Link>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 truncate">
                {bot.name}
              </h1>
              <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusMeta.textClass}`}>
                <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} />
                {statusMeta.label}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500 flex flex-wrap items-center gap-2">
              <span className="font-mono text-slate-700">
                {bot.provider}/{bot.modelId}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {bot.assignedDisplayPhoneNumber
                  ? `Assigned to ${bot.assignedDisplayPhoneNumber}`
                  : 'No WhatsApp phone assigned'}
              </span>
              {promptDirty && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-amber-700">Unsaved prompt changes</span>
                </>
              )}
            </p>
          </div>

          {canManage && !isArchived && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                variant="outline"
                onClick={() => void handleToggleStatus()}
                disabled={saving}
                className="whitespace-nowrap"
              >
                {bot.status === 'active' ? (
                  <>
                    <Pause className="h-4 w-4" />
                    Pause Bot
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    Activate Bot
                  </>
                )}
              </Button>
              <Button
                variant="outline"
                onClick={() => void handleDuplicate()}
                disabled={saving}
                className="whitespace-nowrap"
              >
                <Copy className="h-4 w-4" />
                Duplicate
              </Button>
              <Button
                variant="outline"
                onClick={() => void handleArchive()}
                disabled={saving}
                className="whitespace-nowrap text-red-700 hover:bg-red-50 hover:border-red-200"
              >
                <Archive className="h-4 w-4" />
                Archive
              </Button>
              <Button
                onClick={() => void handleSaveBotAndSettings()}
                disabled={saving}
                className="whitespace-nowrap"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          )}
        </div>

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

        {/* Section Tabs */}
        <div
          className="flex items-center gap-1.5 border-b border-slate-200 pb-3 overflow-x-auto sm:flex-wrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="tablist"
          aria-label="AI Bot Editor Sections"
        >
          {(
            [
              { id: 'overview', label: 'Overview & Phone' },
              { id: 'prompt', label: promptDirty ? 'System Prompt *' : 'System Prompt' },
              { id: 'knowledge', label: `Knowledge Base (${botKbAssignments.length})` },
              { id: 'settings', label: 'Bot Settings' },
              { id: 'playground', label: 'Bot Playground (Test)' },
              { id: 'usage', label: 'Usage & Tokens' },
            ] as Array<{ id: EditorTab; label: string }>
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 sm:px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Overview & Phone Assignment */}
        {activeTab === 'overview' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Bot Identity</CardTitle>
                <CardDescription>Basic metadata shown across your workspace.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-bot-name">Bot Name</Label>
                  <Input
                    id="edit-bot-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={!canManage || isArchived}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-bot-type">Bot Type</Label>
                  <select
                    id="edit-bot-type"
                    value={botType}
                    onChange={(e) => setBotType(e.target.value as AIBotType)}
                    disabled={!canManage || isArchived}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  >
                    {AI_BOT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-bot-desc">Description</Label>
                  <textarea
                    id="edit-bot-desc"
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    disabled={!canManage || isArchived}
                    maxLength={500}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>WhatsApp Phone Number Assignment</CardTitle>
                <CardDescription>
                  Each connected WhatsApp Business phone number can have one active primary AI bot at a time.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {activeAssignments.length === 0 ? (
                  <p className="text-sm text-slate-600 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
                    No WhatsApp phone number is currently assigned to this bot. Assign an eligible number before activating.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {activeAssignments.map((asg) => (
                      <div
                        key={asg.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                            <Phone className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                            <span className="truncate">
                              {asg.displayPhoneNumber || asg.whatsappPhoneNumberId}
                            </span>
                          </p>
                          <p className="text-xs text-slate-500">
                            {asg.verifiedName || 'Verified Business Number'} ·{' '}
                            {asg.isPrimary ? 'Primary Bot' : 'Secondary'}
                          </p>
                        </div>
                        {canManage && !isArchived && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={assignBusy}
                            onClick={() => void handleUnassignPhone(asg.whatsappPhoneNumberId)}
                            className="shrink-0"
                          >
                            <Unplug className="h-3.5 w-3.5" />
                            Unassign
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {canManage && !isArchived && (
                  <div className="pt-2 border-t border-slate-100 space-y-2.5">
                    <Label htmlFor="assign-phone-select">Assign Connected Phone Number</Label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        id="assign-phone-select"
                        value={selectedPhoneId}
                        onChange={(e) => setSelectedPhoneId(e.target.value)}
                        className="flex h-10 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                      >
                        <option value="">Select a connected WhatsApp number...</option>
                        {eligiblePhones.map((phone) => (
                          <option key={phone.id} value={phone.id}>
                            {phone.displayPhoneNumber} — {phone.verifiedName}
                            {phone.activeBotId && phone.activeBotId !== bot.id
                              ? ` (In use by ${phone.activeBotName})`
                              : ''}
                          </option>
                        ))}
                      </select>
                      <Button
                        type="button"
                        disabled={!selectedPhoneId || assignBusy}
                        onClick={() => void handleAssignPhone()}
                        className="whitespace-nowrap shrink-0"
                      >
                        {assignBusy ? 'Assigning...' : 'Assign Number'}
                      </Button>
                    </div>
                    {eligiblePhones.length === 0 && (
                      <p className="text-xs text-slate-500">
                        Connect a WhatsApp Business Account on{' '}
                        <Link to="/dashboard/whatsapp-accounts" className="text-emerald-700 underline">
                          WhatsApp Accounts
                        </Link>{' '}
                        to see eligible phone numbers here.
                      </p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* Tab 2: Dedicated System Prompt Editor */}
        {activeTab === 'prompt' && (
          <Card>
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle>System Prompt Editor</CardTitle>
                  <CardDescription>
                    Define business identity, response rules, escalation triggers, and strict truthfulness guardrails.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {canManage && !isArchived && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSystemPrompt(DEFAULT_BOT_SYSTEM_PROMPT)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reset to Default
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={saving || systemPrompt.trim().length < 10}
                        onClick={() => void handleSaveBotAndSettings('System prompt saved.')}
                      >
                        <Save className="h-3.5 w-3.5" />
                        {saving ? 'Saving...' : 'Save Prompt'}
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {promptDirty && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
                  You have unsaved prompt edits. Save before running Playground tests or activating this bot.
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="prompt-editor-textarea">Instructions</Label>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {systemPrompt.length} / 12,000 characters
                  </span>
                </div>
                <textarea
                  id="prompt-editor-textarea"
                  rows={12}
                  value={systemPrompt}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                  disabled={!canManage || isArchived}
                  maxLength={12000}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 font-mono focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5 text-xs text-slate-600">
                <p className="font-semibold text-slate-900">Prompt Guidance</p>
                <p>· Specify your business hours, pricing policies, and supported services clearly.</p>
                <p>· Instruct the bot never to invent order statuses, policies, or unsupported discounts.</p>
                <p>· Include when to hand off to a human team member using the configured fallback message.</p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Tab 3: Bot Settings */}
        {activeTab === 'settings' && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>AI Model &amp; Generation Settings</CardTitle>
                <CardDescription>
                  Switch between configured providers and tune output length or sampling behavior.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="settings-provider">AI Provider</Label>
                    <select
                      id="settings-provider"
                      value={provider}
                      disabled={!canManage || isArchived}
                      onChange={(e) => {
                        const nextP = e.target.value as AIProviderId;
                        setProvider(nextP);
                        const first = models.find((m) => m.provider === nextP);
                        if (first) setModelId(first.modelId);
                      }}
                      className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    >
                      {providers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} {p.configured ? '(Configured)' : '(Not Configured)'}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="settings-model">AI Model</Label>
                    <select
                      id="settings-model"
                      value={modelId}
                      disabled={!canManage || isArchived || modelsForSelectedProvider.length === 0}
                      onChange={(e) => setModelId(e.target.value)}
                      className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100"
                    >
                      {modelsForSelectedProvider.length === 0 ? (
                        <option value={modelId}>{modelId} (Server key required)</option>
                      ) : (
                        modelsForSelectedProvider.map((m) => (
                          <option key={m.modelId} value={m.modelId}>
                            {m.displayName}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="settings-temp">
                      Temperature {selectedModel && !selectedModel.supportsTemperature ? '(Auto)' : ''}
                    </Label>
                    <Input
                      id="settings-temp"
                      type="number"
                      step="0.1"
                      min={0}
                      max={2}
                      disabled={
                        !canManage ||
                        isArchived ||
                        Boolean(selectedModel && !selectedModel.supportsTemperature)
                      }
                      value={temperature}
                      onChange={(e) => setTemperature(Number(e.target.value))}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="settings-max-tokens">Max Output Tokens</Label>
                    <Input
                      id="settings-max-tokens"
                      type="number"
                      min={64}
                      max={8192}
                      step={64}
                      disabled={!canManage || isArchived}
                      value={maxOutputTokens}
                      onChange={(e) => setMaxOutputTokens(Number(e.target.value))}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Language &amp; Conversation Settings</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="settings-lang">Primary Language</Label>
                      <select
                        id="settings-lang"
                        value={responseLanguage}
                        disabled={!canManage || isArchived}
                        onChange={(e) => {
                          const v = e.target.value as AISupportedLanguage;
                          setResponseLanguage(v);
                          setLanguage(v);
                        }}
                        className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      >
                        {AI_SUPPORTED_LANGUAGES.map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="settings-personality">Personality</Label>
                      <select
                        id="settings-personality"
                        value={personality}
                        disabled={!canManage || isArchived}
                        onChange={(e) => setPersonality(e.target.value as AIBotPersonality)}
                        className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 capitalize"
                      >
                        {AI_BOT_PERSONALITIES.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5 cursor-pointer">
                    <span className="text-sm text-slate-800">Detect user language automatically</span>
                    <input
                      type="checkbox"
                      checked={detectUserLanguage}
                      disabled={!canManage || isArchived}
                      onChange={(e) => setDetectUserLanguage(e.target.checked)}
                      className="h-4 w-4 accent-emerald-700"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5 cursor-pointer">
                    <span className="text-sm text-slate-800">Use conversation history context</span>
                    <input
                      type="checkbox"
                      checked={useConversationHistory}
                      disabled={!canManage || isArchived}
                      onChange={(e) => setUseConversationHistory(e.target.checked)}
                      className="h-4 w-4 accent-emerald-700"
                    />
                  </label>

                  <div className="space-y-1.5">
                    <Label htmlFor="settings-history-limit">Conversation History Limit (turns)</Label>
                    <Input
                      id="settings-history-limit"
                      type="number"
                      min={1}
                      max={50}
                      disabled={!canManage || isArchived || !useConversationHistory}
                      value={conversationHistoryLimit}
                      onChange={(e) => setConversationHistoryLimit(Number(e.target.value))}
                    />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>General &amp; Response Settings</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5 cursor-pointer">
                    <span className="text-sm text-slate-800">Automated replies enabled</span>
                    <input
                      type="checkbox"
                      checked={responseEnabled}
                      disabled={!canManage || isArchived}
                      onChange={(e) => setResponseEnabled(e.target.checked)}
                      className="h-4 w-4 accent-emerald-700"
                    />
                  </label>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="settings-delay">Response Delay (seconds)</Label>
                      <Input
                        id="settings-delay"
                        type="number"
                        min={0}
                        max={30}
                        disabled={!canManage || isArchived}
                        value={responseDelaySeconds}
                        onChange={(e) => setResponseDelaySeconds(Number(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="settings-max-chars">Maximum Response Characters</Label>
                      <Input
                        id="settings-max-chars"
                        type="number"
                        min={50}
                        max={4096}
                        disabled={!canManage || isArchived}
                        value={maximumResponseLength}
                        onChange={(e) => setMaximumResponseLength(Number(e.target.value))}
                      />
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5 cursor-pointer">
                    <span className="text-sm text-slate-800">Typing indicator enabled</span>
                    <input
                      type="checkbox"
                      checked={typingIndicatorEnabled}
                      disabled={!canManage || isArchived}
                      onChange={(e) => setTypingIndicatorEnabled(e.target.checked)}
                      className="h-4 w-4 accent-emerald-700"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5 cursor-pointer">
                    <span className="text-sm text-slate-800">Welcome message enabled</span>
                    <input
                      type="checkbox"
                      checked={welcomeMessageEnabled}
                      disabled={!canManage || isArchived}
                      onChange={(e) => setWelcomeMessageEnabled(e.target.checked)}
                      className="h-4 w-4 accent-emerald-700"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5 cursor-pointer">
                    <span className="text-sm text-slate-800">Fallback message enabled</span>
                    <input
                      type="checkbox"
                      checked={fallbackEnabled}
                      disabled={!canManage || isArchived}
                      onChange={(e) => setFallbackEnabled(e.target.checked)}
                      className="h-4 w-4 accent-emerald-700"
                    />
                  </label>

                  <div className="space-y-1.5">
                    <Label htmlFor="settings-welcome">Welcome Message</Label>
                    <Input
                      id="settings-welcome"
                      value={welcomeMessage}
                      disabled={!canManage || isArchived}
                      onChange={(e) => setWelcomeMessage(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="settings-fallback">Fallback Message</Label>
                    <Input
                      id="settings-fallback"
                      value={fallbackMessage}
                      disabled={!canManage || isArchived}
                      onChange={(e) => setFallbackMessage(e.target.value)}
                    />
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* Tab 4: Bot Playground / Test Mode */}
        {activeTab === 'playground' && (
          <Card>
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-emerald-700" />
                    Bot Playground
                  </CardTitle>
                  <CardDescription>
                    Test Mode · Executes the real configured AI provider using your saved bot instructions. Messages here are NOT sent to WhatsApp.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setPlaygroundMessages([]);
                    setLastTestResult(null);
                    setPlaygroundError(null);
                  }}
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Clear Conversation
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {playgroundError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800 flex items-start gap-2.5">
                  <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{playgroundError}</span>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 min-h-[260px] max-h-[420px] overflow-y-auto space-y-3">
                {playgroundMessages.length === 0 ? (
                  <p className="text-sm text-slate-500 text-center py-12">
                    Send a test customer message below to verify how this bot responds.
                  </p>
                ) : (
                  playgroundMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[82%] rounded-xl px-3.5 py-2.5 text-sm ${
                          msg.role === 'user'
                            ? 'bg-slate-900 text-white'
                            : 'bg-white border border-slate-200 text-slate-900'
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                        {msg.meta && (
                          <p className="mt-1.5 text-[11px] font-mono tabular-nums text-slate-500">
                            {msg.meta.modelId} · {msg.meta.latencyMs}ms · {msg.meta.totalTokens} tokens
                          </p>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {lastTestResult && (
                <div className="grid gap-3 sm:grid-cols-4 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs">
                  <div>
                    <span className="text-slate-500 block">Selected Model</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {lastTestResult.provider}/{lastTestResult.modelId}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Response Latency</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {lastTestResult.latencyMs} ms
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Token Usage</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {lastTestResult.usage.inputTokens} in / {lastTestResult.usage.outputTokens} out
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Estimated Cost</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      ${lastTestResult.usage.estimatedCost.toFixed(6)}
                    </span>
                  </div>
                </div>
              )}

              <form onSubmit={(e) => void handleSendTestMessage(e)} className="flex gap-2">
                <Input
                  value={playgroundInput}
                  onChange={(e) => setPlaygroundInput(e.target.value)}
                  placeholder="Type a simulated customer WhatsApp message..."
                  disabled={playgroundBusy || isArchived}
                  maxLength={4000}
                />
                <Button
                  type="submit"
                  disabled={playgroundBusy || isArchived || !playgroundInput.trim()}
                  className="whitespace-nowrap shrink-0"
                >
                  <Send className="h-4 w-4" />
                  {playgroundBusy ? 'Generating...' : 'Send Test'}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        {/* Tab: Knowledge Base (RAG) */}
        {activeTab === 'knowledge' && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <BookOpen className="h-5 w-5 text-teal-600" />
                      Connected Knowledge Bases (RAG)
                    </CardTitle>
                    <CardDescription>
                      Link business knowledge bases so this bot retrieves grounded facts before answering WhatsApp messages.
                    </CardDescription>
                  </div>
                  <Link to="/dashboard/knowledge-base">
                    <Button variant="outline" size="sm">
                      Manage Knowledge Bases
                    </Button>
                  </Link>
                </div>
              </CardHeader>
              <CardContent className="space-y-6">
                {canManage && !isArchived && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
                    <div className="grid gap-4 sm:grid-cols-3">
                      <div className="sm:col-span-1 space-y-1.5">
                        <Label htmlFor="select-kb">Select Knowledge Base</Label>
                        <select
                          id="select-kb"
                          value={selectedKbId}
                          onChange={(e) => setSelectedKbId(e.target.value)}
                          className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                        >
                          <option value="">Choose a knowledge base...</option>
                          {knowledgeBases
                            .filter((kb) => kb.status === 'active')
                            .map((kb) => (
                              <option key={kb.id} value={kb.id}>
                                {kb.name} ({kb.documentCount ?? 0} sources)
                              </option>
                            ))}
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="kb-threshold">Similarity Threshold ({kbThreshold})</Label>
                        <input
                          id="kb-threshold"
                          type="range"
                          min="0.05"
                          max="0.8"
                          step="0.05"
                          value={kbThreshold}
                          onChange={(e) => setKbThreshold(parseFloat(e.target.value))}
                          className="mt-2.5 w-full accent-teal-600"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="kb-topk">Max Retrieved Chunks (Top K)</Label>
                        <Input
                          id="kb-topk"
                          type="number"
                          min={1}
                          max={20}
                          value={kbTopK}
                          onChange={(e) => setKbTopK(Math.max(1, Math.min(20, Number(e.target.value) || 5)))}
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        onClick={() => void handleAssignKnowledgeBase()}
                        disabled={!selectedKbId || kbBusy}
                      >
                        <Plus className="h-4 w-4 mr-1.5" />
                        {kbBusy ? 'Linking...' : 'Link Knowledge Base'}
                      </Button>
                    </div>
                  </div>
                )}

                {botKbAssignments.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center space-y-2">
                    <BookOpen className="mx-auto h-8 w-8 text-slate-400" />
                    <p className="text-sm font-medium text-slate-800">No knowledge bases linked to this bot</p>
                    <p className="text-xs text-slate-500">
                      Link a knowledge base above so customer questions pull real product, policy, or FAQ context automatically.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                    {botKbAssignments.map((assignment) => {
                      const matchedKb = knowledgeBases.find((k) => k.id === assignment.knowledgeBaseId);
                      return (
                        <div
                          key={assignment.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <Link
                                to={`/dashboard/knowledge-base/${assignment.knowledgeBaseId}`}
                                className="font-semibold text-sm text-slate-900 hover:text-teal-600"
                              >
                                {matchedKb?.name || assignment.knowledgeBaseName || assignment.knowledgeBaseId}
                              </Link>
                              <span
                                className={`rounded px-2 py-0.5 text-xs font-medium ${
                                  assignment.enabled
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {assignment.enabled ? 'Enabled' : 'Disabled'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500">
                              Threshold: {assignment.similarityThreshold} • Top K: {assignment.topK} chunks • Max context:{' '}
                              {assignment.maxContextChars} chars
                            </p>
                          </div>
                          {canManage && !isArchived && (
                            <div className="flex items-center gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={kbBusy}
                                onClick={() => void handleToggleBotKnowledgeBase(assignment)}
                              >
                                {assignment.enabled ? 'Disable' : 'Enable'}
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={kbBusy}
                                onClick={() => void handleUnassignKnowledgeBase(assignment.knowledgeBaseId)}
                                className="text-red-600 hover:text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5 mr-1" />
                                Remove
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* Tab 5: Usage & Tokens */}
        {activeTab === 'usage' && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Total Requests</CardDescription>
                  <CardTitle className="text-2xl font-mono tabular-nums">
                    {usageSummary?.totalRequests ?? 0}
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Input Tokens</CardDescription>
                  <CardTitle className="text-2xl font-mono tabular-nums">
                    {usageSummary?.totalInputTokens ?? 0}
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Output Tokens</CardDescription>
                  <CardTitle className="text-2xl font-mono tabular-nums">
                    {usageSummary?.totalOutputTokens ?? 0}
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Estimated Cost (USD)</CardDescription>
                  <CardTitle className="text-2xl font-mono tabular-nums">
                    ${(usageSummary?.estimatedCost ?? 0).toFixed(5)}
                  </CardTitle>
                </CardHeader>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Recent AI Execution History</CardTitle>
                <CardDescription>Immutable request and token accounting ledger for this bot.</CardDescription>
              </CardHeader>
              <CardContent>
                {usageHistory.length === 0 ? (
                  <p className="text-sm text-slate-500 py-6 text-center">
                    No AI requests have been recorded for this bot yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="py-2 pr-4">Timestamp</th>
                          <th className="py-2 pr-4">Provider / Model</th>
                          <th className="py-2 pr-4">Input</th>
                          <th className="py-2 pr-4">Output</th>
                          <th className="py-2 pr-4">Cost</th>
                          <th className="py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {usageHistory.map((row) => (
                          <tr key={row.id}>
                            <td className="py-2.5 pr-4 text-xs text-slate-600 whitespace-nowrap">
                              {new Date(row.createdAt).toLocaleString()}
                            </td>
                            <td className="py-2.5 pr-4 font-mono text-xs text-slate-800">
                              {row.provider}/{row.modelId}
                            </td>
                            <td className="py-2.5 pr-4 font-mono tabular-nums text-xs text-slate-700">
                              {row.inputTokens}
                            </td>
                            <td className="py-2.5 pr-4 font-mono tabular-nums text-xs text-slate-700">
                              {row.outputTokens}
                            </td>
                            <td className="py-2.5 pr-4 font-mono tabular-nums text-xs text-slate-700">
                              ${row.estimatedCost.toFixed(6)}
                            </td>
                            <td className="py-2.5 text-xs font-semibold">
                              <span
                                className={
                                  row.status === 'success' ? 'text-emerald-700' : 'text-red-700'
                                }
                              >
                                {row.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
