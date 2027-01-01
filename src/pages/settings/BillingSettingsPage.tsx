import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import {
  PAYOZA_OTP_DASHBOARD_URL,
  PLAN_ENTITLEMENTS,
  type BillingOrderRecord,
  type BillingPlansResponse,
  type PlanEntitlements,
} from '../../../packages/shared/src/index.ts';
import {
  PAYOZA_LOGO_SRC,
  PayozaCheckoutModal,
} from '../../components/billing/PayozaCheckoutModal.tsx';
import { SettingsShell } from '../../components/SettingsShell.tsx';
import { Button } from '../../components/ui/button.tsx';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../components/ui/card.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiClient } from '../../services/api.ts';

function statusBadgeClass(status: BillingOrderRecord['status']): string {
  switch (status) {
    case 'paid':
      return 'text-emerald-700 bg-emerald-50 border-emerald-200';
    case 'awaiting_otp':
    case 'otp_generated':
    case 'otp_verified':
      return 'text-sky-700 bg-sky-50 border-sky-200';
    case 'expired':
    case 'locked':
    case 'failed':
      return 'text-red-700 bg-red-50 border-red-200';
    default:
      return 'text-slate-700 bg-slate-50 border-slate-200';
  }
}

export function BillingSettingsPage() {
  const { userProfile, authUser, tenant, membership, refreshWorkspace } = useAuth();

  const [plansData, setPlansData] = useState<BillingPlansResponse | null>(null);
  const [orders, setOrders] = useState<BillingOrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [checkingOrderId, setCheckingOrderId] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<PlanEntitlements | null>(null);
  const [resumeOrder, setResumeOrder] = useState<BillingOrderRecord | null>(null);

  const canManageBilling = membership?.role === 'owner' || membership?.role === 'admin';
  const currentPlan = plansData?.currentPlan ?? tenant?.subscriptionPlan ?? 'free';

  const loadBilling = useCallback(async () => {
    if (!tenant?.id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [plansRes, ordersRes] = await Promise.all([
        apiClient.getBillingPlans(tenant.id),
        apiClient.listBillingOrders(tenant.id),
      ]);
      setPlansData(plansRes);
      setOrders(ordersRes.items);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load billing information.');
    } finally {
      setLoading(false);
    }
  }, [tenant?.id]);

  useEffect(() => {
    void loadBilling();
  }, [loadBilling]);

  const handleOpenUpgrade = (plan: PlanEntitlements) => {
    setSuccessBanner(null);
    setSelectedPlan(plan);
    setResumeOrder(null);
    setModalOpen(true);
  };

  const handleResumeOrder = (order: BillingOrderRecord) => {
    setSuccessBanner(null);
    setSelectedPlan(PLAN_ENTITLEMENTS[order.planId]);
    setResumeOrder(order);
    setModalOpen(true);
  };

  const handleOrderUpdated = (updated: BillingOrderRecord) => {
    setOrders((prev) => {
      const idx = prev.findIndex((o) => o.id === updated.id);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  };

  const handlePaid = (paidOrder: BillingOrderRecord) => {
    handleOrderUpdated(paidOrder);
    setSuccessBanner(
      `Payment confirmed! Receipt ${paidOrder.receiptNumber || paidOrder.id} · Workspace upgraded to ${paidOrder.planId.toUpperCase()}.`,
    );
    void refreshWorkspace();
    void loadBilling();
  };

  const handleCheckOrderStatus = async (order: BillingOrderRecord) => {
    if (!tenant?.id) return;
    setCheckingOrderId(order.id);
    setLoadError(null);
    try {
      const res = await apiClient.pollPayozaOrderStatus(order.id, tenant.id);
      handleOrderUpdated(res.order);
      if (res.settled) {
        handlePaid(res.order);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to check payment status.');
    } finally {
      setCheckingOrderId(null);
    }
  };

  const displayedPlans = plansData?.plans ?? [
    PLAN_ENTITLEMENTS.free,
    PLAN_ENTITLEMENTS.pro,
    PLAN_ENTITLEMENTS.enterprise,
  ];

  return (
    <SettingsShell>
      <div className="space-y-6">
        {successBanner && (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>{successBanner}</span>
          </div>
        )}

        {loadError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{loadError}</span>
          </div>
        )}

        {/* Plan Selection */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {displayedPlans.map((plan) => {
            const isCurrent = currentPlan === plan.id;
            const isPaid = plan.id !== 'free';
            return (
              <Card
                key={plan.id}
                className={
                  isCurrent
                    ? 'border-emerald-600 ring-1 ring-emerald-600/20 flex flex-col'
                    : 'flex flex-col'
                }
              >
                <CardHeader className="pb-4">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-lg">{plan.label}</CardTitle>
                    {isCurrent && (
                      <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                        Current
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span className="font-mono text-3xl font-bold tabular-nums text-slate-900">
                      ${plan.priceUsd}
                    </span>
                    <span className="text-xs text-slate-500">USD</span>
                  </div>
                  <CardDescription className="pt-1">{plan.description}</CardDescription>
                </CardHeader>
                <CardContent className="flex-1 flex flex-col justify-between gap-5">
                  <ul className="space-y-2 text-sm text-slate-700">
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-emerald-700 shrink-0" />
                      <span>{plan.maxWhatsAppNumbers} WhatsApp Numbers</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-emerald-700 shrink-0" />
                      <span>{plan.maxAiBots} AI Bots</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-emerald-700 shrink-0" />
                      <span>{plan.maxKnowledgeBases} Knowledge Bases</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-emerald-700 shrink-0" />
                      <span>{plan.maxTeamMembers} Team Members</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-emerald-700 shrink-0" />
                      <span>{plan.maxContacts.toLocaleString()} CRM Contacts</span>
                    </li>
                  </ul>

                  {isPaid ? (
                    <Button
                      type="button"
                      variant={isCurrent ? 'outline' : 'default'}
                      className="w-full"
                      disabled={!canManageBilling || isCurrent}
                      onClick={() => handleOpenUpgrade(plan)}
                    >
                      {isCurrent ? (
                        'Active Plan'
                      ) : !canManageBilling ? (
                        'Owner / Admin Only'
                      ) : (
                        <span className="inline-flex items-center gap-2">
                          <img
                            src={PAYOZA_LOGO_SRC}
                            alt=""
                            className="h-4 w-auto object-contain bg-white rounded px-0.5"
                          />
                          Pay with Payoza
                        </span>
                      )}
                    </Button>
                  ) : (
                    <Button type="button" variant="outline" className="w-full" disabled>
                      {isCurrent ? 'Active Plan' : 'Included Free Tier'}
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Payment History & Receipts */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>Payoza Payment History</CardTitle>
              <CardDescription>
                Orders, OTP verification states, receipt numbers, and transaction IDs.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => void loadBilling()}
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {orders.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500">
                No Payoza payments yet. Choose a plan above to pay directly from your Payoza USD
                wallet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-4 sm:px-6 py-3">Order / Plan</th>
                      <th className="px-4 sm:px-6 py-3">Amount</th>
                      <th className="px-4 sm:px-6 py-3">Status</th>
                      <th className="px-4 sm:px-6 py-3">Receipt / Transaction</th>
                      <th className="px-4 sm:px-6 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {orders.map((order) => {
                      const canResume =
                        canManageBilling &&
                        (order.status === 'awaiting_otp' ||
                          order.status === 'otp_generated' ||
                          order.status === 'otp_verified');
                      return (
                        <tr key={order.id}>
                          <td className="px-4 sm:px-6 py-3.5">
                            <p className="font-medium text-slate-900 capitalize">
                              {order.planId} Plan
                            </p>
                            <p className="text-[11px] font-mono text-slate-500">{order.id}</p>
                          </td>
                          <td className="px-4 sm:px-6 py-3.5 font-mono tabular-nums text-slate-900 whitespace-nowrap">
                            ${order.amountUsd} USD
                          </td>
                          <td className="px-4 sm:px-6 py-3.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium capitalize ${statusBadgeClass(order.status)}`}
                            >
                              {order.status.replace(/_/g, ' ')}
                            </span>
                            {order.lastError && order.status !== 'paid' && (
                              <p className="mt-1 max-w-[200px] truncate text-[11px] text-red-600">
                                {order.lastError}
                              </p>
                            )}
                          </td>
                          <td className="px-4 sm:px-6 py-3.5 font-mono text-xs text-slate-600">
                            {order.receiptNumber ? (
                              <div className="space-y-0.5">
                                <p className="text-slate-900 font-semibold">
                                  {order.receiptNumber}
                                </p>
                                {order.transactionId && (
                                  <p className="text-[11px] text-slate-500">
                                    {order.transactionId}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-4 sm:px-6 py-3.5 text-right whitespace-nowrap">
                            {canResume ? (
                              <div className="inline-flex items-center gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => handleResumeOrder(order)}
                                >
                                  Enter OTP
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={checkingOrderId === order.id}
                                  onClick={() => void handleCheckOrderStatus(order)}
                                >
                                  {checkingOrderId === order.id ? 'Checking...' : 'Check'}
                                </Button>
                              </div>
                            ) : (
                              <span className="text-xs font-mono text-slate-500 tabular-nums">
                                {new Date(order.createdAt).toLocaleDateString()}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {tenant?.id && (
        <PayozaCheckoutModal
          open={modalOpen}
          plan={selectedPlan}
          initialOrder={resumeOrder}
          defaultEmail={userProfile?.email || authUser?.email || ''}
          tenantId={tenant.id}
          otpDashboardUrl={plansData?.otpDashboardUrl || PAYOZA_OTP_DASHBOARD_URL}
          onClose={() => setModalOpen(false)}
          onPaid={handlePaid}
          onOrderUpdated={handleOrderUpdated}
        />
      )}
    </SettingsShell>
  );
}
