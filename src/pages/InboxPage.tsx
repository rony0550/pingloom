import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  Bot,
  Building2,
  CheckCheck,
  Clock,
  ExternalLink,
  FileText,
  History,
  Info,
  Lock,
  Mail,
  MessageSquare,
  Phone,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  User,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import type {
  AgentNotificationRecord,
  AgentPresenceRecord,
  ContactRecord,
  ConversationAssignmentHistoryRecord,
  ConversationHandoverRecord,
  ConversationInternalNoteRecord,
  ConversationMessageRecord,
  ConversationRecord,
  ConversationStatus,
  TenantMembership,
} from '../../packages/shared/src/index.ts';
import { DashboardLayout } from '../components/DashboardLayout.tsx';
import { Button } from '../components/ui/button.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiClient } from '../services/api.ts';

type FilterTab = 'all' | 'mine' | 'open' | 'pending' | 'resolved' | 'unassigned';

export function InboxPage() {
  const { conversationId: routeConversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();
  const { tenant, membership, authUser } = useAuth();
  const isViewer = membership?.role === 'viewer';

  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [selectedConversation, setSelectedConversation] = useState<ConversationRecord | null>(null);
  const [selectedContact, setSelectedContact] = useState<ContactRecord | null>(null);
  const [serviceWindowActive, setServiceWindowActive] = useState(true);
  const [messages, setMessages] = useState<ConversationMessageRecord[]>([]);
  const [notes, setNotes] = useState<ConversationInternalNoteRecord[]>([]);
  const [assignmentHistory, setAssignmentHistory] = useState<ConversationAssignmentHistoryRecord[]>([]);
  const [handovers, setHandovers] = useState<ConversationHandoverRecord[]>([]);
  const [teamMembers, setTeamMembers] = useState<TenantMembership[]>([]);
  const [presenceList, setPresenceList] = useState<AgentPresenceRecord[]>([]);
  const [notifications, setNotifications] = useState<AgentNotificationRecord[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [mobileContextOpen, setMobileContextOpen] = useState(false);
  const [businessAvatarUrl, setBusinessAvatarUrl] = useState<string | null>(null);

  const [loadingConv, setLoadingConv] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const [messageInput, setMessageInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [activeTab, setActiveTab] = useState<'messages' | 'notes' | 'audit'>('messages');
  const [sending, setSending] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const fetchConversations = useCallback(async () => {
    if (!tenant) return;
    try {
      setLoadingConv(true);
      const statusParam: ConversationStatus | 'all' =
        filterTab === 'open' || filterTab === 'pending' || filterTab === 'resolved'
          ? filterTab
          : 'all';

      const data = await apiClient.getConversations({
        limit: 50,
        status: statusParam,
        assignedAgentId: filterTab === 'mine' ? authUser?.uid : undefined,
        unassignedOnly: filterTab === 'unassigned' ? true : undefined,
        search: searchTerm.trim() || undefined,
      });
      setConversations(data.items);

      if (routeConversationId) {
        const match = data.items.find((c) => c.id === routeConversationId);
        if (match) {
          setSelectedConversation(match);
        }
      } else if (data.items.length > 0) {
        setSelectedConversation((prev) =>
          prev && data.items.some((item) => item.id === prev.id)
            ? data.items.find((item) => item.id === prev.id) ?? data.items[0]
            : data.items[0],
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load conversations');
    } finally {
      setLoadingConv(false);
    }
  }, [tenant, filterTab, searchTerm, authUser?.uid, routeConversationId]);

  const fetchTeamMeta = useCallback(async () => {
    if (!tenant) return;
    try {
      const [mRes, pRes, nRes] = await Promise.all([
        apiClient.listTeamMembers(),
        apiClient.getTeamPresence(),
        apiClient.listAgentNotifications(),
      ]);
      setTeamMembers(mRes.members.filter((m) => m.invitationStatus === 'active'));
      setPresenceList(pRes.presence);
      setNotifications(nRes.notifications);
    } catch {
      // ignore background meta error
    }
  }, [tenant]);

  const fetchConversationDetails = useCallback(async (convId: string) => {
    try {
      setLoadingDetail(true);
      const [detailRes, notesRes, historyRes, handoverRes] = await Promise.all([
        apiClient.getConversationDetail(convId),
        apiClient.listInboxNotes(convId),
        apiClient.listInboxAssignmentHistory(convId),
        apiClient.listInboxHandovers(convId),
      ]);
      setSelectedConversation(detailRes.conversation);
      setSelectedContact(detailRes.contact);
      setServiceWindowActive(detailRes.serviceWindow.active);
      setMessages(detailRes.messages);
      setNotes(notesRes.notes);
      setAssignmentHistory(historyRes.history);
      setHandovers(handoverRes.handovers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load conversation thread');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    void fetchConversations();
    void fetchTeamMeta();
  }, [fetchConversations, fetchTeamMeta]);

  useEffect(() => {
    if (!tenant) return;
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
  }, [tenant]);

  useEffect(() => {
    if (routeConversationId) {
      void fetchConversationDetails(routeConversationId);
    } else if (selectedConversation?.id) {
      void fetchConversationDetails(selectedConversation.id);
    }
  }, [routeConversationId, selectedConversation?.id, fetchConversationDetails]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, notes.length]);

  const handleSelectConversation = (conv: ConversationRecord) => {
    setSelectedConversation(conv);
    setMobileContextOpen(false);
    navigate(`/dashboard/inbox/${conv.id}`);
  };

  const isMobileThreadOpen = Boolean(routeConversationId);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewer || !messageInput.trim() || !selectedConversation) return;
    try {
      setSending(true);
      setError(null);
      await apiClient.sendConversationMessage(selectedConversation.id, {
        type: 'text',
        content: messageInput.trim(),
      });
      setMessageInput('');
      await Promise.all([
        fetchConversationDetails(selectedConversation.id),
        fetchConversations(),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send WhatsApp message');
    } finally {
      setSending(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewer || !noteInput.trim() || !selectedConversation) return;
    try {
      setSending(true);
      setError(null);
      await apiClient.createInboxNote(selectedConversation.id, {
        content: noteInput.trim(),
      });
      setNoteInput('');
      await Promise.all([fetchConversationDetails(selectedConversation.id), fetchTeamMeta()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add internal note');
    } finally {
      setSending(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!selectedConversation) return;
    try {
      setError(null);
      await apiClient.deleteInboxNote(noteId);
      await fetchConversationDetails(selectedConversation.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete internal note');
    }
  };

  const handleStatusChange = async (newStatus: ConversationStatus) => {
    if (isViewer || !selectedConversation) return;
    try {
      setError(null);
      const { conversation } = await apiClient.updateInboxConversationStatus(
        selectedConversation.id,
        newStatus,
      );
      setSelectedConversation(conversation);
      await fetchConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update conversation status');
    }
  };

  const handleAssign = async (payload: {
    agentId?: string | null;
    mode: 'manual' | 'round_robin' | 'least_active';
  }) => {
    if (isViewer || !selectedConversation) return;
    try {
      setAssigning(true);
      setError(null);
      const result =
        payload.mode === 'manual' && !payload.agentId
          ? await apiClient.unassignInboxConversation(selectedConversation.id)
          : await apiClient.assignInboxConversation(selectedConversation.id, payload);
      setSelectedConversation(result.conversation);
      await Promise.all([
        fetchConversationDetails(selectedConversation.id),
        fetchConversations(),
        fetchTeamMeta(),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update assignment');
    } finally {
      setAssigning(false);
    }
  };

  const handleHandover = async (action: 'take_over' | 'resume_ai') => {
    if (isViewer || !selectedConversation) return;
    try {
      setError(null);
      if (action === 'take_over') {
        await apiClient.handoverInboxConversation(
          selectedConversation.id,
          'Agent took over conversation from Shared Inbox',
        );
      } else {
        await apiClient.resumeInboxAi(
          selectedConversation.id,
          'Agent returned conversation to AI bot',
        );
      }
      await Promise.all([
        fetchConversationDetails(selectedConversation.id),
        fetchConversations(),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to switch handling mode');
    }
  };

  const handleNotificationClick = async (notif: AgentNotificationRecord) => {
    try {
      if (!notif.read) {
        await apiClient.markAgentNotificationRead(notif.id);
      }
      setShowNotifications(false);
      await fetchTeamMeta();
      if (notif.referenceId) {
        navigate(`/dashboard/inbox/${notif.referenceId}`);
      }
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiClient.markAllAgentNotificationsRead();
      await fetchTeamMeta();
    } catch {
      // ignore
    }
  };

  const unreadNotifCount = notifications.filter((n) => !n.read).length;

  const insertMention = (fullName: string) => {
    const token = `@${fullName} `;
    setNoteInput((prev) => (prev ? `${prev.trimEnd()} ${token}` : token));
  };

  return (
    <DashboardLayout>
      <div className="h-[calc(100dvh-5.75rem)] sm:h-[calc(100dvh-8.5rem)] min-h-[480px] flex flex-col bg-white rounded-xl sm:rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Header Bar */}
        <div className="px-3.5 sm:px-5 py-3 sm:py-3.5 border-b border-slate-200 flex flex-row items-center justify-between gap-2 sm:gap-3 bg-slate-50 relative shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-lg font-bold tracking-tight text-slate-900 truncate">
                Shared Customer Inbox
              </h1>
              {isViewer && (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-200 text-slate-700">
                  Read-only Viewer
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 hidden sm:block">
              Assign WhatsApp threads, collaborate via private team notes, and manage AI handovers.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="relative">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowNotifications((p) => !p)}
                className="gap-1.5"
              >
                <Bell className="h-3.5 w-3.5" />
                Alerts
                {unreadNotifCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                    {unreadNotifCount}
                  </span>
                )}
              </Button>
              {showNotifications && (
                <>
                  <div
                    className="fixed inset-0 z-30 sm:hidden"
                    onClick={() => setShowNotifications(false)}
                    aria-hidden="true"
                  />
                  <div className="fixed left-3 right-3 top-16 sm:inset-auto sm:absolute sm:right-0 sm:mt-2 sm:w-80 bg-white rounded-xl border border-slate-200 shadow-xl z-40 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                    <span className="text-xs font-semibold text-slate-900">Team Notifications</span>
                    {unreadNotifCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleMarkAllRead()}
                        className="text-[11px] font-medium text-emerald-700 hover:underline flex items-center gap-1"
                      >
                        <CheckCheck className="h-3 w-3" />
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-500">No notifications yet.</p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => void handleNotificationClick(n)}
                          className={`w-full text-left p-3 hover:bg-slate-50 transition-colors ${
                            !n.read ? 'bg-emerald-50/40' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900">{n.title}</span>
                            {!n.read && <span className="h-2 w-2 rounded-full bg-emerald-600 shrink-0" />}
                          </div>
                          <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{n.message}</p>
                        </button>
                      ))
                    )}
                  </div>
                  </div>
                </>
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void fetchConversations();
                void fetchTeamMeta();
              }}
              className="gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>
        </div>

        {error && (
          <div className="mx-3.5 sm:mx-5 mt-3 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 min-w-0">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span className="break-words">{error}</span>
            </span>
            <button type="button" onClick={() => setError(null)} className="font-semibold underline shrink-0">
              Dismiss
            </button>
          </div>
        )}

        {/* Main Split Layout */}
        <div className="flex-1 flex min-h-0 overflow-hidden relative">
          {/* Left Column: Conversations List */}
          <div
            className={`${
              isMobileThreadOpen ? 'hidden lg:flex' : 'flex'
            } w-full lg:w-80 lg:border-r border-slate-200 flex-col bg-slate-50/50 shrink-0 min-h-0`}
          >
            <div className="p-3 border-b border-slate-200 space-y-2.5">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 sm:h-3.5 sm:w-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search contact or message..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 sm:pl-8 pr-3 py-2 text-base sm:text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5 text-xs">
                {(['all', 'mine', 'open', 'pending', 'resolved', 'unassigned'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilterTab(tab)}
                    className={`px-2.5 py-1.5 sm:py-1 rounded-md font-medium whitespace-nowrap shrink-0 capitalize transition-colors ${
                      filterTab === tab
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {loadingConv ? (
                <div className="p-8 text-center text-xs text-slate-500">Loading conversations...</div>
              ) : conversations.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No conversations match this filter.
                </div>
              ) : (
                conversations.map((c) => {
                  const isSelected = selectedConversation?.id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleSelectConversation(c)}
                      className={`w-full text-left p-3.5 transition-colors flex gap-3 ${
                        isSelected
                          ? 'bg-emerald-50/70 border-l-4 border-emerald-600'
                          : 'hover:bg-white bg-transparent'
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
                      <div className="flex-1 min-w-0 flex flex-col gap-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {c.contactName || c.contactPhoneNumber}
                          </span>
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full font-medium capitalize shrink-0 ${
                              c.status === 'open'
                                ? 'bg-emerald-100 text-emerald-800'
                                : c.status === 'pending'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {c.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 truncate">
                          {c.lastMessagePreview || c.contactPhoneNumber}
                        </p>
                        <div className="flex items-center justify-between text-[10px] text-slate-500 pt-0.5">
                          <span className="truncate">
                            {c.handlingMode === 'AI_ACTIVE' ? 'AI Active' : 'Human Handling'}
                            {c.assignedAgentName ? ` · ${c.assignedAgentName}` : ' · Unassigned'}
                          </span>
                          <span className="shrink-0">
                            {c.lastMessageAt
                              ? new Date(c.lastMessageAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : ''}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Center Column: Thread, Notes & Controls */}
          {selectedConversation ? (
            <>
              <div
                className={`${
                  isMobileThreadOpen ? 'flex' : 'hidden lg:flex'
                } flex-1 flex-col bg-white min-w-0 overflow-hidden`}
              >
                {/* Thread Toolbar */}
                <div className="px-3.5 sm:px-5 py-2.5 sm:py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 sm:gap-3 bg-white shrink-0">
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 sm:flex-initial">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileContextOpen(false);
                        navigate('/dashboard/inbox');
                      }}
                      aria-label="Back to inbox list"
                      className="lg:hidden inline-flex items-center justify-center p-2 -ml-1.5 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0 min-h-[40px] min-w-[40px]"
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
                    <div className="min-w-0 flex-1">
                      <h2 className="text-sm font-bold text-slate-900 truncate">
                        {selectedConversation.contactName || selectedConversation.contactPhoneNumber}
                      </h2>
                      <p className="text-[11px] sm:text-xs text-slate-500 font-mono truncate">
                        {selectedConversation.contactPhoneNumber}
                        {!serviceWindowActive && (
                          <span className="ml-1.5 text-amber-700 font-sans">
                            · 24h closed
                          </span>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMobileContextOpen(true)}
                      aria-label="View contact context"
                      className="xl:hidden inline-flex items-center justify-center p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 shrink-0 min-h-[38px] min-w-[38px]"
                    >
                      <Info className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex flex-nowrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto overflow-x-auto pb-0.5 -mx-3.5 px-3.5 sm:mx-0 sm:px-0">
                    {!isViewer &&
                      (selectedConversation.handlingMode === 'AI_ACTIVE' ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => void handleHandover('take_over')}
                          className="gap-1 text-xs h-8 px-2.5 shrink-0"
                        >
                          <UserCheck className="h-3.5 w-3.5 text-amber-600" />
                          Take Over
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => void handleHandover('resume_ai')}
                          className="gap-1 text-xs h-8 px-2.5 shrink-0"
                        >
                          <Bot className="h-3.5 w-3.5 text-emerald-600" />
                          Resume AI
                        </Button>
                      ))}

                    <select
                      value={selectedConversation.status}
                      disabled={isViewer}
                      onChange={(e) => void handleStatusChange(e.target.value as ConversationStatus)}
                      aria-label="Conversation status"
                      className="text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white font-medium text-slate-800 h-8 shrink-0"
                    >
                      <option value="open">Open</option>
                      <option value="pending">Pending</option>
                      <option value="resolved">Resolved</option>
                      <option value="closed">Closed</option>
                    </select>

                    <select
                      value={selectedConversation.assignedAgentId || ''}
                      disabled={isViewer || assigning}
                      onChange={(e) =>
                        void handleAssign({
                          agentId: e.target.value || null,
                          mode: 'manual',
                        })
                      }
                      aria-label="Assigned agent"
                      className="text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white font-medium text-slate-800 max-w-[140px] sm:max-w-[160px] h-8 shrink-0"
                    >
                      <option value="">Unassigned</option>
                      {teamMembers
                        .filter((m) => m.role !== 'viewer')
                        .map((m) => {
                          const p = presenceList.find((pr) => pr.userId === m.userId);
                          return (
                            <option key={m.userId} value={m.userId}>
                              {m.fullName} ({p?.status ?? 'offline'})
                            </option>
                          );
                        })}
                    </select>

                    {!isViewer && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={assigning}
                          title="Auto-assign using round-robin"
                          onClick={() => void handleAssign({ mode: 'round_robin' })}
                          className="text-xs gap-1 shrink-0"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                          Round Robin
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={assigning}
                          title="Auto-assign to least active agent"
                          onClick={() => void handleAssign({ mode: 'least_active' })}
                          className="text-xs gap-1 shrink-0"
                        >
                          <Users className="h-3.5 w-3.5 text-sky-600" />
                          Least Active
                        </Button>
                        {selectedConversation.assignedAgentId && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={assigning}
                            title="Unassign conversation"
                            onClick={() => void handleAssign({ agentId: null, mode: 'manual' })}
                            className="text-xs shrink-0"
                          >
                            <UserMinus className="h-3.5 w-3.5 text-slate-500" />
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Thread Sub-tabs */}
                <div className="flex border-b border-slate-200 bg-slate-50 px-3.5 sm:px-5 gap-4 sm:gap-5 text-xs font-medium shrink-0 overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setActiveTab('messages')}
                    className={`py-2.5 border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      activeTab === 'messages'
                        ? 'border-emerald-600 text-emerald-700 font-semibold'
                        : 'border-transparent text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Customer Chat ({messages.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('notes')}
                    className={`py-2.5 border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      activeTab === 'notes'
                        ? 'border-amber-600 text-amber-800 font-semibold'
                        : 'border-transparent text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Internal Notes ({notes.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('audit')}
                    className={`py-2.5 border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      activeTab === 'audit'
                        ? 'border-slate-700 text-slate-900 font-semibold'
                        : 'border-transparent text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <History className="h-3.5 w-3.5" />
                    Log ({assignmentHistory.length + handovers.length})
                  </button>
                </div>

                {/* Main Thread Body */}
                <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-3.5 sm:space-y-4 bg-slate-50/40">
                  {loadingDetail ? (
                    <div className="text-center py-12 text-xs text-slate-500">Loading thread...</div>
                  ) : activeTab === 'messages' ? (
                    messages.length === 0 ? (
                      <div className="text-center py-12 text-xs text-slate-500">
                        No WhatsApp messages recorded in this thread yet.
                      </div>
                    ) : (
                      messages.map((m) => {
                        const isInbound = m.direction === 'inbound';
                        const isSystem = m.direction === 'system';
                        if (isSystem) {
                          return (
                            <div key={m.id} className="flex justify-center">
                              <span className="px-3 py-1 rounded-full bg-slate-200/70 text-[11px] text-slate-600">
                                {m.content}
                              </span>
                            </div>
                          );
                        }
                        const isAiMessage = Boolean(m.provider || m.modelId);
                        return (
                          <div
                            key={m.id}
                            className={`flex flex-col ${isInbound ? 'items-start' : 'items-end'}`}
                          >
                            <div className="flex items-center gap-1.5 text-[10px] text-slate-500 mb-1 px-1">
                              <span>
                                {isInbound
                                  ? selectedConversation.contactName ||
                                    selectedConversation.contactPhoneNumber
                                  : isAiMessage
                                  ? 'AI Bot'
                                  : 'Agent'}
                              </span>
                              <span>·</span>
                              <span>
                                {new Date(m.createdAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                              {!isInbound && (
                                <span className="capitalize text-slate-400">· {m.deliveryStatus}</span>
                              )}
                            </div>
                            <div
                              className={`max-w-[85%] sm:max-w-md rounded-2xl px-3.5 sm:px-4 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                                isInbound
                                  ? 'bg-white border border-slate-200 text-slate-800'
                                  : isAiMessage
                                  ? 'bg-slate-800 text-white'
                                  : 'bg-emerald-600 text-white'
                              }`}
                            >
                              {m.content}
                            </div>
                          </div>
                        );
                      })
                    )
                  ) : activeTab === 'notes' ? (
                    <div className="space-y-3">
                      <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-center gap-2">
                        <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                        <span>
                          Internal notes are strictly private to your workspace team and are never sent on WhatsApp.
                        </span>
                      </div>
                      {notes.length === 0 ? (
                        <div className="text-center py-8 text-xs text-slate-500">
                          No internal team notes yet.
                        </div>
                      ) : (
                        notes.map((n) => {
                          const canDelete =
                            n.authorId === authUser?.uid ||
                            ['owner', 'admin', 'manager'].includes(membership?.role || '');
                          return (
                            <div
                              key={n.id}
                              className="p-3.5 bg-white border border-amber-200/70 rounded-xl shadow-sm space-y-1.5"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs text-slate-500">
                                <span className="font-semibold text-slate-900">{n.authorName}</span>
                                <div className="flex items-center justify-between sm:justify-end gap-2">
                                  <span className="text-[11px]">{new Date(n.createdAt).toLocaleString()}</span>
                                  {canDelete && !isViewer && (
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteNote(n.id)}
                                      className="text-slate-400 hover:text-red-600"
                                      title="Delete note"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                              <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                                {n.content}
                              </p>
                            </div>
                          );
                        })
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div>
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                          AI / Human Handover Log
                        </h3>
                        {handovers.length === 0 ? (
                          <p className="text-xs text-slate-500">No handover events recorded.</p>
                        ) : (
                          <div className="space-y-2">
                            {handovers.map((h) => (
                              <div
                                key={h.id}
                                className="p-3 bg-white rounded-lg border border-slate-200 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2"
                              >
                                <div>
                                  <span className="font-semibold text-slate-900 capitalize">
                                    {h.action.replace('_', ' ')}
                                  </span>{' '}
                                  by <span className="font-medium">{h.actorName}</span>
                                  {h.reason && (
                                    <p className="text-slate-500 mt-0.5">{h.reason}</p>
                                  )}
                                </div>
                                <span className="text-[11px] text-slate-400 shrink-0">
                                  {new Date(h.createdAt).toLocaleString()}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      <div>
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                          Assignment History
                        </h3>
                        {assignmentHistory.length === 0 ? (
                          <p className="text-xs text-slate-500">No assignment changes recorded.</p>
                        ) : (
                          <div className="space-y-2">
                            {assignmentHistory.map((item) => (
                              <div
                                key={item.id}
                                className="p-3 bg-white rounded-lg border border-slate-200 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2"
                              >
                                <div>
                                  <p className="font-medium text-slate-900">
                                    {item.newAgentId
                                      ? `Assigned to ${
                                          teamMembers.find((m) => m.userId === item.newAgentId)?.fullName ||
                                          item.newAgentId
                                        }`
                                      : 'Unassigned'}
                                  </p>
                                  {item.reason && (
                                    <p className="text-slate-500 mt-0.5">{item.reason}</p>
                                  )}
                                </div>
                                <span className="text-[11px] text-slate-400 shrink-0">
                                  {new Date(item.createdAt).toLocaleString()}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Composer Bar */}
                {!isViewer && activeTab !== 'audit' && (
                  <div className="p-3 sm:p-4 border-t border-slate-200 bg-white space-y-2 shrink-0">
                    {activeTab === 'notes' && teamMembers.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                        <span className="text-slate-500">Mention:</span>
                        {teamMembers.slice(0, 6).map((m) => (
                          <button
                            key={m.userId}
                            type="button"
                            onClick={() => insertMention(m.fullName)}
                            className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100"
                          >
                            @{m.fullName}
                          </button>
                        ))}
                      </div>
                    )}
                    {activeTab === 'messages' ? (
                      <form onSubmit={handleSendMessage} className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder={
                            selectedConversation.handlingMode === 'AI_ACTIVE'
                              ? 'Type WhatsApp reply...'
                              : 'Type reply to customer...'
                          }
                          value={messageInput}
                          onChange={(e) => setMessageInput(e.target.value)}
                          className="flex-1 min-w-0 text-base sm:text-xs border border-slate-300 rounded-lg px-3 sm:px-3.5 py-2 sm:py-2.5 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <Button
                          type="submit"
                          disabled={sending || !messageInput.trim()}
                          className="gap-1.5 shrink-0 h-10 sm:h-9 px-3 sm:px-4"
                        >
                          <Send className="h-4 w-4" />
                          <span className="hidden sm:inline">Send</span>
                        </Button>
                      </form>
                    ) : (
                      <form onSubmit={handleAddNote} className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="Add private note (@mention)..."
                          value={noteInput}
                          onChange={(e) => setNoteInput(e.target.value)}
                          className="flex-1 min-w-0 text-base sm:text-xs border border-amber-300 rounded-lg px-3 sm:px-3.5 py-2 sm:py-2.5 bg-amber-50/30 focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                        <Button
                          type="submit"
                          variant="outline"
                          disabled={sending || !noteInput.trim()}
                          className="border-amber-300 text-amber-900 hover:bg-amber-50 gap-1.5 shrink-0 h-10 sm:h-9"
                        >
                          Save
                        </Button>
                      </form>
                    )}
                  </div>
                )}
              </div>

              {/* Mobile Contact Context Backdrop */}
              {mobileContextOpen && (
                <div
                  className="fixed inset-0 z-40 bg-slate-900/40 xl:hidden"
                  onClick={() => setMobileContextOpen(false)}
                  aria-hidden="true"
                />
              )}

              {/* Right Column: CRM Contact Context */}
              <aside
                className={`${
                  mobileContextOpen
                    ? 'fixed inset-y-0 right-0 z-50 flex w-[min(19rem,88vw)] h-[100dvh] shadow-2xl xl:static xl:h-auto xl:shadow-none xl:w-72'
                    : 'hidden xl:flex xl:w-72'
                } border-l border-slate-200 flex-col bg-slate-50 p-4 space-y-4 overflow-y-auto shrink-0`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Contact Context
                  </h3>
                  <div className="flex items-center gap-2">
                    {selectedContact && (
                      <Link
                        to={`/dashboard/contacts/${selectedContact.id}`}
                        className="text-xs font-medium text-emerald-700 hover:underline inline-flex items-center gap-1"
                      >
                        CRM Profile
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => setMobileContextOpen(false)}
                      aria-label="Close contact context"
                      className="xl:hidden p-1 rounded-lg text-slate-500 hover:bg-slate-200"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center gap-2 text-slate-700">
                    <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span className="font-mono truncate">
                      {selectedContact?.phoneNumber || selectedConversation.contactPhoneNumber}
                    </span>
                  </div>
                  {selectedContact?.email && (
                    <div className="flex items-center gap-2 text-slate-700">
                      <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{selectedContact.email}</span>
                    </div>
                  )}
                  {selectedContact?.companyName && (
                    <div className="flex items-center gap-2 text-slate-700">
                      <Building2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{selectedContact.companyName}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2 text-slate-700">
                    <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>
                      Lead Stage:{' '}
                      <span className="font-semibold text-slate-900">
                        {selectedContact?.leadStatus || 'NEW'}
                      </span>
                    </span>
                  </div>
                </div>

                {selectedContact?.tags && selectedContact.tags.length > 0 && (
                  <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2">
                    <p className="text-xs font-semibold text-slate-700">CRM Tags</p>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedContact.tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-1.5 text-xs">
                  <p className="font-semibold text-slate-700">Routing Summary</p>
                  <p className="text-slate-600">
                    Bot:{' '}
                    <span className="font-medium text-slate-900">
                      {selectedConversation.botName || 'Default / None'}
                    </span>
                  </p>
                  <p className="text-slate-600">
                    Phone:{' '}
                    <span className="font-mono text-slate-900">
                      {selectedConversation.displayPhoneNumber || 'Connected Number'}
                    </span>
                  </p>
                  <p className="text-slate-600">
                    Handling:{' '}
                    <span className="font-medium text-slate-900">
                      {selectedConversation.handlingMode}
                    </span>
                  </p>
                </div>
              </aside>
            </>
          ) : (
            <div className="hidden lg:flex flex-1 items-center justify-center p-12 text-slate-400 text-sm">
              Select a conversation from the sidebar to view WhatsApp messages and notes.
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
