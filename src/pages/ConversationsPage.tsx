import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  Check,
  CheckCheck,
  Clock,
  Info,
  Loader2,
  MessagesSquare,
  PauseCircle,
  Phone,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  ContactRecord,
  ConversationHandlingMode,
  ConversationMessageRecord,
  ConversationRecord,
  DeliveryStatus,
  MessagingStatusSummary,
} from '../../packages/shared/src/index.ts';
import { DashboardLayout } from '../components/DashboardLayout.tsx';
import { Button } from '../components/ui/button.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { ApiClientError, apiClient } from '../services/api.ts';

type InboxFilter = 'all' | 'unread' | 'open' | 'closed' | 'ai' | 'human';

function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const diffMs = Date.now() - d.getTime();
  if (diffMs < 60_000) return 'Now';
  if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)}m`;
  if (diffMs < 86_400_000) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatMessageTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatRemainingWindow(remainingMs: number): string {
  if (remainingMs <= 0) return 'Expired';
  const hours = Math.floor(remainingMs / 3_600_000);
  const mins = Math.floor((remainingMs % 3_600_000) / 60_000);
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}

function handlingModeLabel(mode: ConversationHandlingMode): string {
  switch (mode) {
    case 'AI_ACTIVE':
      return 'AI Active';
    case 'AI_PAUSED':
      return 'AI Paused';
    case 'HUMAN_HANDLING':
      return 'Human';
  }
}

function DeliveryReceipt({
  status,
  failureCode,
}: {
  status: DeliveryStatus | null;
  failureCode: string | null;
}) {
  if (!status) return null;
  if (status === 'PENDING') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500" title="Queued for Meta Cloud API">
        <Clock className="h-3 w-3" />
        <span>Sending</span>
      </span>
    );
  }
  if (status === 'SENT') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500" title="Accepted by Meta Cloud API">
        <Check className="h-3 w-3" />
        <span>Sent</span>
      </span>
    );
  }
  if (status === 'DELIVERED') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-slate-600" title="Delivered to recipient">
        <CheckCheck className="h-3 w-3" />
        <span>Delivered</span>
      </span>
    );
  }
  if (status === 'READ') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium" title="Read by customer">
        <CheckCheck className="h-3 w-3" />
        <span>Read</span>
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 text-[11px] text-red-600 font-medium"
      title={failureCode ? `Delivery failed (${failureCode})` : 'Delivery failed'}
    >
      <AlertCircle className="h-3 w-3" />
      <span>{failureCode || 'Failed'}</span>
    </span>
  );
}

export function ConversationsPage() {
  const { tenant } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [filter, setFilter] = useState<InboxFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState('');
  const [engineStatus, setEngineStatus] = useState<MessagingStatusSummary | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(() => searchParams.get('id'));
  const [mobileDetailsOpen, setMobileDetailsOpen] = useState(false);
  const [businessAvatarUrl, setBusinessAvatarUrl] = useState<string | null>(null);

  const [activeConversation, setActiveConversation] = useState<ConversationRecord | null>(null);
  const [activeContact, setActiveContact] = useState<ContactRecord | null>(null);
  const [messages, setMessages] = useState<ConversationMessageRecord[]>([]);
  const [serviceWindow, setServiceWindow] = useState<{
    active: boolean;
    expiresAt: string | null;
    remainingMs: number;
  }>({ active: false, expiresAt: null, remainingMs: 0 });
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState('');

  const [composerMode, setComposerMode] = useState<'text' | 'template'>('text');
  const [textDraft, setTextDraft] = useState('');
  const [templateName, setTemplateName] = useState('');
  const [templateLang, setTemplateLang] = useState('en_US');
  const [templateParams, setTemplateParams] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (!tenant?.id) return;
    let cancelled = false;
    const loadBusinessAvatar = async () => {
      try {
        const { accounts } = await apiClient.getWhatsAppAccounts(tenant.id);
        const account = accounts.find((a) => a.status === 'connected') ?? accounts[0];
        if (!account) return;
        const { profilePictureUrl } = await apiClient.getWhatsAppProfilePicture(
          account.id,
          tenant.id,
        );
        if (!cancelled) setBusinessAvatarUrl(profilePictureUrl);
      } catch {
        // Non-fatal: keep the default avatar icon if the profile picture cannot be loaded.
      }
    };
    void loadBusinessAvatar();
    return () => {
      cancelled = true;
    };
  }, [tenant?.id]);

  const loadConversations = useCallback(async () => {
    if (!tenant?.id) return;
    setLoadingList(true);
    setListError('');
    try {
      const query: {
        page: number;
        limit: number;
        status?: 'open' | 'closed' | 'all';
        handlingMode?: ConversationHandlingMode | 'all';
        unreadOnly?: boolean;
        search?: string;
      } = { page: 1, limit: 50, search: debouncedSearch };

      if (filter === 'unread') query.unreadOnly = true;
      if (filter === 'open') query.status = 'open';
      if (filter === 'closed') query.status = 'closed';
      if (filter === 'ai') query.handlingMode = 'AI_ACTIVE';
      if (filter === 'human') query.handlingMode = 'HUMAN_HANDLING';

      const [convRes, statusRes] = await Promise.all([
        apiClient.getConversations(query, tenant.id),
        apiClient.getMessagingStatus(tenant.id).catch(() => null),
      ]);
      setConversations(convRes.items);
      if (statusRes) setEngineStatus(statusRes);
    } catch (err) {
      setListError(
        err instanceof ApiClientError ? err.message : 'Unable to load WhatsApp conversations.',
      );
    } finally {
      setLoadingList(false);
    }
  }, [tenant?.id, filter, debouncedSearch]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  const loadDetail = useCallback(
    async (convId: string, clearUnread = true) => {
      if (!tenant?.id) return;
      setLoadingDetail(true);
      setDetailError('');
      setSendError('');
      try {
        const res = await apiClient.getConversationDetail(convId, tenant.id);
        setActiveConversation(res.conversation);
        setActiveContact(res.contact);
        setMessages(res.messages);
        setServiceWindow(res.serviceWindow);
        setComposerMode(res.serviceWindow.active ? 'text' : 'template');

        if (clearUnread && res.conversation.unreadCount > 0) {
          const updated = await apiClient.updateConversation(
            convId,
            { markRead: true },
            tenant.id,
          );
          setActiveConversation(updated.conversation);
          setConversations((prev) =>
            prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c)),
          );
        }
      } catch (err) {
        setDetailError(
          err instanceof ApiClientError ? err.message : 'Unable to load conversation messages.',
        );
      } finally {
        setLoadingDetail(false);
      }
    },
    [tenant?.id],
  );

  useEffect(() => {
    if (selectedId) {
      void loadDetail(selectedId, true);
    } else {
      setActiveConversation(null);
      setActiveContact(null);
      setMessages([]);
    }
  }, [selectedId, loadDetail]);

  const selectConversation = (convId: string) => {
    setSelectedId(convId);
    setMobileDetailsOpen(false);
    setSearchParams({ id: convId });
  };

  const clearSelection = () => {
    setSelectedId(null);
    setMobileDetailsOpen(false);
    setSearchParams({});
  };

  const handleModeChange = async (mode: ConversationHandlingMode) => {
    if (!tenant?.id || !activeConversation) return;
    setActionBusy(true);
    setSendError('');
    try {
      const res = await apiClient.updateConversationHandlingMode(
        activeConversation.id,
        mode,
        tenant.id,
      );
      setActiveConversation(res.conversation);
      setConversations((prev) =>
        prev.map((c) => (c.id === res.conversation.id ? res.conversation : c)),
      );
    } catch (err) {
      setSendError(
        err instanceof ApiClientError ? err.message : 'Failed to switch conversation mode.',
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleClose = async () => {
    if (!tenant?.id || !activeConversation) return;
    setActionBusy(true);
    setSendError('');
    try {
      const res =
        activeConversation.status === 'closed'
          ? await apiClient.reopenConversation(activeConversation.id, tenant.id)
          : await apiClient.closeConversation(activeConversation.id, tenant.id);
      setActiveConversation(res.conversation);
      setConversations((prev) =>
        prev.map((c) => (c.id === res.conversation.id ? res.conversation : c)),
      );
    } catch (err) {
      setSendError(
        err instanceof ApiClientError ? err.message : 'Failed to update conversation status.',
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleContactBlock = async () => {
    if (!tenant?.id || !activeContact) return;
    setActionBusy(true);
    setSendError('');
    try {
      const res = await apiClient.updateContact(
        activeContact.id,
        { blocked: !activeContact.blockedAt },
        tenant.id,
      );
      setActiveContact(res.contact);
    } catch (err) {
      setSendError(
        err instanceof ApiClientError ? err.message : 'Failed to update contact block state.',
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant?.id || !activeConversation) return;

    setSending(true);
    setSendError('');
    try {
      const payload =
        composerMode === 'text'
          ? { type: 'text' as const, content: textDraft.trim() }
          : {
              type: 'template' as const,
              templateName: templateName.trim(),
              languageCode: templateLang.trim() || 'en_US',
              bodyParameters: templateParams
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            };

      const res = await apiClient.sendConversationMessage(
        activeConversation.id,
        payload,
        tenant.id,
      );

      setMessages((prev) => [...prev, res.message]);
      setActiveConversation(res.conversation);
      setConversations((prev) =>
        prev.map((c) => (c.id === res.conversation.id ? res.conversation : c)),
      );

      if (composerMode === 'text') {
        setTextDraft('');
      } else {
        setTemplateParams('');
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'META_TEMPLATE_REQUIRED') {
        setComposerMode('template');
      }
      setSendError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to send message via WhatsApp Cloud API.',
      );
    } finally {
      setSending(false);
    }
  };

  const totalUnread = useMemo(
    () => conversations.reduce((acc, c) => acc + c.unreadCount, 0),
    [conversations],
  );

  const contactRestrictedReason = activeContact?.blockedAt
    ? 'This contact is blocked. Unblock the contact before sending messages.'
    : activeContact?.optInStatus === 'opted_out'
      ? 'This contact has opted out of WhatsApp messages.'
      : null;

  return (
    <DashboardLayout>
      <div className="space-y-3 sm:space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-slate-900 truncate">
              Conversations
            </h1>
            <p className="hidden sm:block mt-1 text-sm text-slate-600">
              Live WhatsApp Cloud API threads, AI auto-replies, and human agent takeover.
            </p>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 text-xs text-slate-600 shrink-0">
            {engineStatus && (
              <span className="hidden md:inline-block font-mono bg-white border border-slate-200 rounded-md px-2.5 py-1.5 tabular-nums">
                {engineStatus.queueBackend === 'bullmq_redis' ? 'BullMQ Redis' : 'Async Queue'} ·{' '}
                {engineStatus.activeBots} active bots · {engineStatus.metaCloudApiVersion}
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              aria-label="Refresh conversations"
              onClick={() => {
                void loadConversations();
                if (selectedId) void loadDetail(selectedId, false);
              }}
              disabled={loadingList}
              className="h-9 px-2.5 sm:px-3"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </Button>
          </div>
        </div>

        {/* 3-Column WhatsApp Inbox Shell */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-[320px_1fr] xl:grid-cols-[320px_1fr_280px] h-[calc(100dvh-9rem)] min-h-[480px] lg:h-[calc(100dvh-12.5rem)] relative">
          {/* Column 1: Conversation List */}
          <section
            className={`${
              selectedId ? 'hidden lg:flex' : 'flex'
            } flex-col border-b lg:border-b-0 lg:border-r border-slate-200 min-h-0`}
            aria-label="Conversation list"
          >
            <div className="p-3 border-b border-slate-200 space-y-2.5">
              <div className="relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search contact or phone..."
                  aria-label="Search conversations"
                  className="w-full h-10 sm:h-9 pl-9 pr-3 text-base sm:text-sm rounded-lg border border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-emerald-600"
                />
              </div>

              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'unread', label: totalUnread > 0 ? `Unread (${totalUnread})` : 'Unread' },
                    { id: 'open', label: 'Open' },
                    { id: 'closed', label: 'Closed' },
                    { id: 'ai', label: 'AI Handled' },
                    { id: 'human', label: 'Human' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                      filter === tab.id
                        ? 'bg-emerald-700 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {listError && (
                <div className="p-4 text-sm text-red-700 bg-red-50 border-b border-red-200">
                  {listError}
                </div>
              )}

              {loadingList && conversations.length === 0 ? (
                <div className="p-8 flex flex-col items-center justify-center text-slate-500 gap-2">
                  <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
                  <span className="text-xs">Loading inbox...</span>
                </div>
              ) : conversations.length === 0 ? (
                <div className="p-6 text-center space-y-3">
                  <MessagesSquare className="h-8 w-8 text-slate-300 mx-auto" />
                  <div>
                    <p className="text-sm font-medium text-slate-900">No conversations yet</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Customer threads appear here automatically when WhatsApp webhooks arrive on a
                      connected number.
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    <Link
                      to="/dashboard/whatsapp-accounts"
                      className="text-xs font-medium text-emerald-700 hover:underline"
                    >
                      Check WhatsApp Accounts
                    </Link>
                    <span className="text-slate-300">·</span>
                    <Link
                      to="/dashboard/ai-bots"
                      className="text-xs font-medium text-emerald-700 hover:underline"
                    >
                      Configure AI Bots
                    </Link>
                  </div>
                </div>
              ) : (
                conversations.map((conv) => {
                  const isSelected = conv.id === selectedId;
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => selectConversation(conv.id)}
                      className={`w-full text-left px-3.5 py-3 transition-colors hover:bg-slate-50 flex gap-3 ${
                        isSelected ? 'bg-emerald-50/70 border-l-2 border-l-emerald-700' : ''
                      }`}
                    >
                      <div className="h-9 w-9 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 shrink-0 overflow-hidden">
                        {businessAvatarUrl ? (
                          <img
                            src={businessAvatarUrl}
                            alt=""
                            className="h-full w-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <User className="h-[18px] w-[18px]" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {conv.contactName || conv.contactPhoneNumber}
                          </p>
                          {conv.contactName && (
                            <p className="text-[11px] font-mono text-slate-500 truncate">
                              {conv.contactPhoneNumber}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-col items-end shrink-0 gap-1">
                          <span className="text-[11px] font-mono tabular-nums text-slate-500">
                            {formatShortTime(conv.lastMessageAt)}
                          </span>
                          {conv.unreadCount > 0 && (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-700 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                              {conv.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>

                      <p className="mt-1 text-xs text-slate-600 truncate">
                        {conv.lastMessagePreview || 'No messages recorded yet'}
                      </p>

                      <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                        <span
                          className={`font-medium ${
                            conv.handlingMode === 'HUMAN_HANDLING'
                              ? 'text-amber-700'
                              : conv.handlingMode === 'AI_PAUSED'
                                ? 'text-slate-600'
                                : 'text-emerald-700'
                          }`}
                        >
                          {handlingModeLabel(conv.handlingMode)}
                        </span>
                        {conv.botName && (
                          <>
                            <span>·</span>
                            <span className="truncate">{conv.botName}</span>
                          </>
                        )}
                        {conv.status === 'closed' && (
                          <>
                            <span>·</span>
                            <span className="text-slate-500">Closed</span>
                          </>
                        )}
                      </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>

          {/* Column 2: Message Thread & Reply Composer */}
          <section
            className={`${
              selectedId ? 'flex' : 'hidden lg:flex'
            } flex-col min-h-0 bg-slate-50/40 relative`}
            aria-label="Conversation thread"
          >
            {!selectedId ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <MessagesSquare className="h-10 w-10 text-slate-300" />
                <h2 className="mt-3 text-base font-semibold text-slate-900">
                  Select a WhatsApp conversation
                </h2>
                <p className="mt-1 text-sm text-slate-500 max-w-sm">
                  Review inbound messages, AI-generated replies, delivery status receipts, or take
                  over manually as a human agent.
                </p>
              </div>
            ) : loadingDetail && !activeConversation ? (
              <div className="flex-1 flex items-center justify-center gap-2 text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
                <span className="text-sm">Loading conversation...</span>
              </div>
            ) : detailError ? (
              <div className="p-6">
                <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                  {detailError}
                </div>
              </div>
            ) : activeConversation ? (
              <>
                {/* Thread Header */}
                <div className="px-4 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={clearSelection}
                      className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                      aria-label="Back to conversations"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 shrink-0 overflow-hidden">
                      {businessAvatarUrl ? (
                        <img
                          src={businessAvatarUrl}
                          alt="WhatsApp business avatar"
                          className="h-full w-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <User className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-slate-900 truncate">
                        {activeConversation.contactName || activeConversation.contactPhoneNumber}
                      </h2>
                      <p className="text-xs text-slate-500 font-mono truncate">
                        {activeConversation.contactPhoneNumber}
                        {activeConversation.displayPhoneNumber
                          ? ` -> ${activeConversation.displayPhoneNumber}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-nowrap items-center gap-2 w-full sm:w-auto overflow-x-auto pb-0.5 -mx-4 px-4 sm:mx-0 sm:px-0">
                    <div
                      className="inline-flex shrink-0 rounded-lg border border-slate-200 bg-slate-50 p-0.5"
                      role="group"
                      aria-label="Conversation handling mode"
                    >
                      {(
                        [
                          { mode: 'AI_ACTIVE', label: 'AI Active', Icon: Bot },
                          { mode: 'AI_PAUSED', label: 'AI Paused', Icon: PauseCircle },
                          { mode: 'HUMAN_HANDLING', label: 'Human', Icon: UserCheck },
                        ] as const
                      ).map(({ mode, label, Icon }) => {
                        const active = activeConversation.handlingMode === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handleModeChange(mode)}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                              active
                                ? mode === 'HUMAN_HANDLING'
                                  ? 'bg-amber-600 text-white'
                                  : 'bg-emerald-700 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      disabled={actionBusy}
                      onClick={() => void handleToggleClose()}
                      className="shrink-0"
                    >
                      {activeConversation.status === 'closed' ? 'Reopen' : 'Close'}
                    </Button>

                    <button
                      type="button"
                      onClick={() => setMobileDetailsOpen((v) => !v)}
                      className="xl:hidden inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
                      aria-label="Toggle conversation details"
                    >
                      <Info className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Messages Scroll Area */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {messages.length === 0 ? (
                    <p className="text-center text-xs text-slate-500 py-8">
                      No messages recorded in this thread yet.
                    </p>
                  ) : (
                    messages.map((msg) => {
                      if (msg.direction === 'system') {
                        return (
                          <div key={msg.id} className="text-center py-1">
                            <span className="text-xs text-slate-500 bg-slate-100 px-3 py-1 rounded-md">
                              {msg.content}
                            </span>
                          </div>
                        );
                      }

                      const isOutbound = msg.direction === 'outbound';
                      return (
                        <div
                          key={msg.id}
                          className={`flex ${isOutbound ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[85%] sm:max-w-[75%] rounded-xl px-3.5 py-2.5 border ${
                              isOutbound
                                ? 'bg-emerald-50 border-emerald-200 text-slate-900'
                                : 'bg-white border-slate-200 text-slate-900'
                            }`}
                          >
                            {msg.messageType !== 'text' && (
                              <p className="text-[11px] font-mono uppercase tracking-wide text-slate-500 mb-1">
                                {msg.messageType}
                              </p>
                            )}
                            <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                              {msg.content}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center justify-end gap-2 text-[11px] text-slate-500">
                              {isOutbound && msg.modelId && (
                                <span className="font-mono text-slate-500">{msg.modelId}</span>
                              )}
                              {isOutbound && !msg.modelId && (
                                <span className="font-medium text-slate-600">Agent</span>
                              )}
                              <span className="font-mono tabular-nums">
                                {formatMessageTime(msg.createdAt)}
                              </span>
                              {isOutbound && (
                                <DeliveryReceipt
                                  status={msg.deliveryStatus}
                                  failureCode={msg.failureCode}
                                />
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* 24h Customer Service Window & Reply Composer */}
                <div className="bg-white border-t border-slate-200 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    {serviceWindow.active ? (
                      <span className="text-emerald-700 font-medium tabular-nums">
                        24h Customer Service Window active · {formatRemainingWindow(serviceWindow.remainingMs)}
                      </span>
                    ) : (
                      <span className="text-amber-700 font-medium">
                        24h Window expired — WhatsApp requires an approved Template Message
                      </span>
                    )}

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setComposerMode('text')}
                        disabled={!serviceWindow.active}
                        className={`px-2 py-1 rounded text-xs font-medium ${
                          composerMode === 'text'
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 disabled:opacity-40'
                        }`}
                      >
                        Text Reply
                      </button>
                      <button
                        type="button"
                        onClick={() => setComposerMode('template')}
                        className={`px-2 py-1 rounded text-xs font-medium ${
                          composerMode === 'template'
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        Template Message
                      </button>
                    </div>
                  </div>

                  {contactRestrictedReason && (
                    <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                      <span>{contactRestrictedReason}</span>
                    </div>
                  )}

                  {sendError && (
                    <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                      {sendError}
                    </div>
                  )}

                  <form onSubmit={(e) => void handleSendMessage(e)} className="space-y-2">
                    {composerMode === 'text' ? (
                      <div className="flex items-end gap-2">
                        <textarea
                          rows={2}
                          value={textDraft}
                          onChange={(e) => setTextDraft(e.target.value)}
                          disabled={!serviceWindow.active || Boolean(contactRestrictedReason) || sending}
                          placeholder={
                            serviceWindow.active
                              ? 'Type a WhatsApp reply as a human agent...'
                              : '24h window expired. Switch to Template Message.'
                          }
                          className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-emerald-600 resize-none disabled:opacity-60"
                        />
                        <Button
                          type="submit"
                          disabled={
                            !serviceWindow.active ||
                            Boolean(contactRestrictedReason) ||
                            sending ||
                            !textDraft.trim()
                          }
                        >
                          {sending ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Send className="h-4 w-4" />
                          )}
                          <span>Send</span>
                        </Button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={templateName}
                          onChange={(e) => setTemplateName(e.target.value)}
                          disabled={Boolean(contactRestrictedReason) || sending}
                          placeholder="Template name (e.g. hello_world)"
                          className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                          required
                        />
                        <input
                          type="text"
                          value={templateLang}
                          onChange={(e) => setTemplateLang(e.target.value)}
                          disabled={Boolean(contactRestrictedReason) || sending}
                          placeholder="Language (en_US)"
                          className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                        />
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={templateParams}
                            onChange={(e) => setTemplateParams(e.target.value)}
                            disabled={Boolean(contactRestrictedReason) || sending}
                            placeholder="Params (comma separated)"
                            className="flex-1 min-w-0 h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                          />
                          <Button
                            type="submit"
                            disabled={
                              Boolean(contactRestrictedReason) || sending || !templateName.trim()
                            }
                          >
                            {sending ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Send className="h-4 w-4" />
                            )}
                            <span>Send</span>
                          </Button>
                        </div>
                      </div>
                    )}
                  </form>
                </div>
              </>
            ) : null}
          </section>

          {/* Mobile Details Backdrop */}
          {mobileDetailsOpen && (
            <div
              className="fixed inset-0 z-30 bg-slate-900/40 xl:hidden"
              onClick={() => setMobileDetailsOpen(false)}
              aria-hidden="true"
            />
          )}

          {/* Column 3: Contact & Bot Context Panel */}
          <aside
            className={`${
              mobileDetailsOpen
                ? 'fixed inset-y-0 right-0 z-40 w-[min(20rem,88vw)] h-[100dvh] bg-white shadow-2xl flex flex-col border-l border-slate-200 xl:static xl:h-auto xl:w-auto xl:shadow-none'
                : 'hidden xl:flex xl:flex-col border-l border-slate-200 bg-white'
            } min-h-0 overflow-y-auto`}
            aria-label="Conversation details"
          >
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Contact & Context</h3>
              {mobileDetailsOpen && (
                <button
                  type="button"
                  onClick={() => setMobileDetailsOpen(false)}
                  className="xl:hidden p-1 rounded text-slate-500 hover:bg-slate-100"
                  aria-label="Close details panel"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {!activeConversation ? (
              <div className="p-4 text-xs text-slate-500">
                Select a conversation to view contact profile, assigned AI bot, and window rules.
              </div>
            ) : (
              <div className="p-4 space-y-5 text-sm">
                <div className="space-y-2">
                  <p className="text-xs font-medium text-slate-500">Customer Contact</p>
                  <p className="font-semibold text-slate-900">
                    {activeContact?.displayName ||
                      activeContact?.profileName ||
                      activeConversation.contactPhoneNumber}
                  </p>
                  <p className="text-xs font-mono text-slate-600 flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-slate-400" />
                    <span>{activeConversation.contactPhoneNumber}</span>
                  </p>
                  <div className="pt-1 flex items-center justify-between text-xs">
                    <span className="text-slate-500">Opt-in Status</span>
                    <span className="font-medium capitalize text-slate-900">
                      {(activeContact?.optInStatus || 'unknown').replace('_', ' ')}
                    </span>
                  </div>
                  {activeContact && (
                    <div className="pt-2 flex items-center gap-2">
                      <Button
                        variant={activeContact.blockedAt ? 'outline' : 'destructive'}
                        size="sm"
                        className="w-full"
                        disabled={actionBusy}
                        onClick={() => void handleToggleContactBlock()}
                      >
                        {activeContact.blockedAt ? 'Unblock Contact' : 'Block Contact'}
                      </Button>
                    </div>
                  )}
                </div>

                <div className="border-t border-slate-100 pt-4 space-y-2">
                  <p className="text-xs font-medium text-slate-500">WhatsApp Channel</p>
                  <p className="text-xs font-mono text-slate-900">
                    {activeConversation.displayPhoneNumber || activeConversation.whatsappPhoneNumberId}
                  </p>
                </div>

                <div className="border-t border-slate-100 pt-4 space-y-2">
                  <p className="text-xs font-medium text-slate-500">Assigned AI Bot</p>
                  {activeConversation.botId ? (
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-slate-900">
                        {activeConversation.botName || activeConversation.botId}
                      </p>
                      <Link
                        to={`/dashboard/ai-bots/${encodeURIComponent(activeConversation.botId)}`}
                        className="text-xs font-medium text-emerald-700 hover:underline"
                      >
                        Open Bot Configuration
                      </Link>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      No active AI bot assigned to this number.
                    </p>
                  )}
                </div>

                <div className="border-t border-slate-100 pt-4 space-y-1.5 text-xs">
                  <p className="font-medium text-slate-500">24h Service Window</p>
                  <p className="text-slate-700">
                    Status:{' '}
                    <span className="font-medium text-slate-900">
                      {serviceWindow.active ? 'Open' : 'Expired'}
                    </span>
                  </p>
                  {activeConversation.lastInboundMessageAt && (
                    <p className="text-slate-500 font-mono">
                      Last inbound:{' '}
                      {new Date(activeConversation.lastInboundMessageAt).toLocaleString()}
                    </p>
                  )}
                  {activeConversation.serviceWindowExpiresAt && (
                    <p className="text-slate-500 font-mono">
                      Expires:{' '}
                      {new Date(activeConversation.serviceWindowExpiresAt).toLocaleString()}
                    </p>
                  )}
                </div>

                <div className="border-t border-slate-100 pt-4 flex items-center justify-between gap-2">
                  {activeContact ? (
                    <Link
                      to={`/dashboard/contacts/${encodeURIComponent(activeContact.id)}`}
                      className="text-xs font-medium text-emerald-700 hover:underline"
                    >
                      Open CRM Profile
                    </Link>
                  ) : (
                    <span />
                  )}
                  <Link
                    to="/dashboard/contacts"
                    className="text-xs font-medium text-slate-600 hover:underline"
                  >
                    All contacts
                  </Link>
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    </DashboardLayout>
  );
}
