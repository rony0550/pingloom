import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Clock,
  MessageSquare,
  RefreshCw,
  Timer,
  Users,
} from 'lucide-react';
import type { TeamAnalyticsSummary, TenantMembership } from '../../../packages/shared/src/index.ts';
import { DashboardLayout } from '../../components/DashboardLayout.tsx';
import { Button } from '../../components/ui/button.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiClient } from '../../services/api.ts';

export function TeamAnalyticsPage() {
  const { tenant } = useAuth();
  const [analytics, setAnalytics] = useState<TeamAnalyticsSummary | null>(null);
  const [members, setMembers] = useState<TenantMembership[]>([]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [agentId, setAgentId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAnalytics = useCallback(async () => {
    if (!tenant) return;
    try {
      setLoading(true);
      setError(null);
      const [aRes, mRes] = await Promise.all([
        apiClient.getTeamAnalytics({
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          agentId: agentId || undefined,
        }),
        apiClient.listTeamMembers(),
      ]);
      setAnalytics(aRes.analytics);
      setMembers(mRes.members);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load team analytics');
    } finally {
      setLoading(false);
    }
  }, [tenant, startDate, endDate, agentId]);

  useEffect(() => {
    void fetchAnalytics();
  }, [fetchAnalytics]);

  const handleResetFilters = () => {
    setStartDate('');
    setEndDate('');
    setAgentId('');
  };

  return (
    <DashboardLayout>
      <div className="space-y-4 sm:space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
              Team Analytics
            </h1>
            <p className="hidden sm:block text-sm text-slate-500">
              Real-time agent workload, response speed, resolution volume, and AI handover metrics.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            aria-label="Refresh analytics"
            onClick={() => void fetchAnalytics()}
            className="gap-1.5 shrink-0 h-9 px-2.5 sm:px-3"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
        </div>

        {/* Filters */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:flex sm:flex-wrap sm:items-end gap-3 sm:gap-4">
          <div className="w-full sm:w-auto">
            <label className="block text-xs font-medium text-slate-600 mb-1">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full sm:w-auto text-xs border border-slate-300 rounded-lg px-3 py-2 bg-white"
            />
          </div>
          <div className="w-full sm:w-auto">
            <label className="block text-xs font-medium text-slate-600 mb-1">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full sm:w-auto text-xs border border-slate-300 rounded-lg px-3 py-2 bg-white"
            />
          </div>
          <div className="w-full sm:w-auto">
            <label className="block text-xs font-medium text-slate-600 mb-1">Agent Filter</label>
            <select
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              className="w-full sm:w-auto text-xs border border-slate-300 rounded-lg px-3 py-2 bg-white sm:min-w-[180px]"
            >
              <option value="">All Agents</option>
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.fullName}
                </option>
              ))}
            </select>
          </div>
          {(startDate || endDate || agentId) && (
            <Button variant="outline" size="sm" onClick={handleResetFilters} className="w-full sm:w-auto">
              Clear Filters
            </Button>
          )}
        </div>

        {error && (
          <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="p-12 text-center text-sm text-slate-500">Loading analytics...</div>
        ) : analytics ? (
          <>
            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white p-3.5 sm:p-5 rounded-xl border border-slate-200 shadow-sm space-y-1 sm:space-y-2">
                <div className="flex items-center justify-between gap-1 text-slate-500">
                  <span className="text-[11px] sm:text-xs font-medium uppercase tracking-wider truncate">
                    Conversations
                  </span>
                  <MessageSquare className="h-4 w-4 text-emerald-600 shrink-0" />
                </div>
                <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">{analytics.totalConversations}</p>
                <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                  {analytics.conversationsAssigned} assigned
                </p>
              </div>

              <div className="bg-white p-3.5 sm:p-5 rounded-xl border border-slate-200 shadow-sm space-y-1 sm:space-y-2">
                <div className="flex items-center justify-between gap-1 text-slate-500">
                  <span className="text-[11px] sm:text-xs font-medium uppercase tracking-wider truncate">
                    Active Queue
                  </span>
                  <Clock className="h-4 w-4 text-amber-500 shrink-0" />
                </div>
                <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                  {analytics.openConversations + analytics.pendingConversations}
                </p>
                <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                  {analytics.openConversations} open · {analytics.pendingConversations} pend.
                </p>
              </div>

              <div className="bg-white p-3.5 sm:p-5 rounded-xl border border-slate-200 shadow-sm space-y-1 sm:space-y-2">
                <div className="flex items-center justify-between gap-1 text-slate-500">
                  <span className="text-[11px] sm:text-xs font-medium uppercase tracking-wider truncate">
                    Resolved
                  </span>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                </div>
                <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                  {analytics.resolvedConversations + analytics.closedConversations}
                </p>
                <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                  Avg: {analytics.avgResolutionMinutes} min
                </p>
              </div>

              <div className="bg-white p-3.5 sm:p-5 rounded-xl border border-slate-200 shadow-sm space-y-1 sm:space-y-2">
                <div className="flex items-center justify-between gap-1 text-slate-500">
                  <span className="text-[11px] sm:text-xs font-medium uppercase tracking-wider truncate">
                    Response Speed
                  </span>
                  <Timer className="h-4 w-4 text-sky-600 shrink-0" />
                </div>
                <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                  {analytics.avgFirstResponseMinutes}m
                </p>
                <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                  In: {analytics.messageVolume.incoming} · Out: {analytics.messageVolume.outgoing}
                </p>
              </div>
            </div>

            {/* Handling Split */}
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
              <div className="flex items-center gap-3">
                <Bot className="h-5 w-5 text-emerald-600" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Automation vs Human Handover Distribution
                  </h2>
                  <p className="text-xs text-slate-500">
                    Breakdown of active threads handled by AI bots vs human agents.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-6 text-sm">
                <div>
                  <span className="text-xs text-slate-500 block">AI Handled</span>
                  <span className="font-bold text-slate-900">{analytics.aiHandledCount}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Human Takeover</span>
                  <span className="font-bold text-emerald-700">{analytics.humanTakeoverCount}</span>
                </div>
              </div>
            </div>

            {/* Agent Workload Table */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
                <Users className="h-4 w-4 text-emerald-600" />
                <h2 className="text-base font-semibold text-slate-900">
                  Agent Performance &amp; Workload
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                      <th className="py-3 px-6">Agent</th>
                      <th className="py-3 px-6">Assigned Conversations</th>
                      <th className="py-3 px-6">Resolved Conversations</th>
                      <th className="py-3 px-6">Resolution Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {analytics.workloadByAgent.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-xs text-slate-500">
                          No agent workload recorded for the selected filters.
                        </td>
                      </tr>
                    ) : (
                      analytics.workloadByAgent.map((w) => {
                        const rate =
                          w.assignedCount > 0
                            ? Math.round((w.resolvedCount / w.assignedCount) * 100)
                            : 0;
                        return (
                          <tr key={w.agentId} className="hover:bg-slate-50/50">
                            <td className="py-4 px-6">
                              <p className="font-medium text-slate-900">{w.name}</p>
                              <p className="font-mono text-[11px] text-slate-400">{w.agentId}</p>
                            </td>
                            <td className="py-4 px-6 font-semibold text-slate-900">
                              {w.assignedCount}
                            </td>
                            <td className="py-4 px-6 font-semibold text-emerald-700">
                              {w.resolvedCount}
                            </td>
                            <td className="py-4 px-6">
                              <div className="flex items-center gap-2">
                                <div className="w-24 h-2 rounded-full bg-slate-100 overflow-hidden">
                                  <div
                                    className="h-full bg-emerald-600 rounded-full"
                                    style={{ width: `${rate}%` }}
                                  />
                                </div>
                                <span className="text-xs font-medium text-slate-700">{rate}%</span>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          <div className="p-12 text-center text-sm text-slate-500">No analytics data available.</div>
        )}
      </div>
    </DashboardLayout>
  );
}
