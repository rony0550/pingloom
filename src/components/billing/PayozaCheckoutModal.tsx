import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  PAYOZA_OTP_DASHBOARD_URL,
  type BillingOrderRecord,
  type PaidSubscriptionPlan,
  type PlanEntitlements,
} from '../../../packages/shared/src/index.ts';
import { apiClient, ApiClientError } from '../../services/api.ts';
import { Button } from '../ui/button.tsx';
import { Input } from '../ui/input.tsx';
import { Label } from '../ui/label.tsx';

export const PAYOZA_LOGO_SRC = '/assets/aistudio/payoza_logo_transparent_f670f2c2.png';

type CheckoutStep = 'confirm' | 'otp' | 'paid';

interface PayozaCheckoutModalProps {
  open: boolean;
  plan: PlanEntitlements | null;
  initialOrder?: BillingOrderRecord | null;
  defaultEmail: string;
  tenantId: string;
  otpDashboardUrl?: string;
  onClose: () => void;
  onPaid: (order: BillingOrderRecord) => void;
  onOrderUpdated?: (order: BillingOrderRecord) => void;
}

function formatCountdown(secondsLeft: number): string {
  const safe = Math.max(0, secondsLeft);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function PayozaCheckoutModal({
  open,
  plan,
  initialOrder,
  defaultEmail,
  tenantId,
  otpDashboardUrl = PAYOZA_OTP_DASHBOARD_URL,
  onClose,
  onPaid,
  onOrderUpdated,
}: PayozaCheckoutModalProps) {
  const [step, setStep] = useState<CheckoutStep>('confirm');
  const [customerEmail, setCustomerEmail] = useState(defaultEmail);
  const [order, setOrder] = useState<BillingOrderRecord | null>(null);
  const [otp, setOtp] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [insufficientNotice, setInsufficientNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);
    setInsufficientNotice(null);
    setOtp('');
    setCustomerEmail(initialOrder?.customerEmail || defaultEmail);
    if (initialOrder) {
      setOrder(initialOrder);
      setStep(initialOrder.status === 'paid' ? 'paid' : 'otp');
    } else {
      setOrder(null);
      setStep('confirm');
    }
  }, [open, initialOrder, defaultEmail, plan?.id]);

  // Body scroll lock while open
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const targetExpiryIso = useMemo(() => {
    if (!order) return null;
    return order.otpExpiresAtUtc || order.expiresAtUtc || null;
  }, [order]);

  useEffect(() => {
    if (!open || step !== 'otp' || !targetExpiryIso) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open, step, targetExpiryIso]);

  const secondsRemaining = useMemo(() => {
    if (!targetExpiryIso) return null;
    const targetMs = new Date(targetExpiryIso).getTime();
    if (!Number.isFinite(targetMs)) return null;
    return Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  }, [targetExpiryIso, nowMs]);

  if (!open || !plan) return null;

  const isLockedOrExpired = order?.status === 'locked' || order?.status === 'expired';
  const amountDisplay = order ? order.amountUsd : plan.priceUsd;

  const handleStartCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    setInsufficientNotice(null);
    try {
      const res = await apiClient.createPayozaCheckout(
        {
          planId: plan.id as PaidSubscriptionPlan,
          customerEmail: customerEmail.trim(),
        },
        tenantId,
      );
      setOrder(res.order);
      onOrderUpdated?.(res.order);
      setOtp('');
      setStep('otp');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to start Payoza payment request.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;
    const cleanOtp = otp.replace(/\D/g, '').slice(0, 6);
    if (cleanOtp.length !== 6) {
      setErrorMessage('Please enter the 6-digit OTP from your Payoza Dashboard.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    setInsufficientNotice(null);

    try {
      const res = await apiClient.verifyPayozaOtp(order.id, cleanOtp, tenantId);
      setOrder(res.order);
      onOrderUpdated?.(res.order);

      if (res.settled) {
        setStep('paid');
        onPaid(res.order);
      } else {
        setOtp('');
        setInsufficientNotice(
          res.error ||
            res.settlement?.error ||
            'Insufficient USD wallet balance. Please top up your Payoza wallet, then request a fresh OTP.',
        );
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'OTP verification failed. Please try again.';
      setErrorMessage(message);
      if (err instanceof ApiClientError && err.statusCode === 400) {
        const lower = message.toLowerCase();
        if (lower.includes('lock')) {
          setOrder((prev) => (prev ? { ...prev, status: 'locked', lastError: message } : prev));
        } else if (lower.includes('expir')) {
          setOrder((prev) => (prev ? { ...prev, status: 'expired', lastError: message } : prev));
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckStatus = async () => {
    if (!order) return;
    setCheckingStatus(true);
    setErrorMessage(null);
    try {
      const res = await apiClient.pollPayozaOrderStatus(order.id, tenantId);
      setOrder(res.order);
      onOrderUpdated?.(res.order);
      if (res.settled) {
        setStep('paid');
        onPaid(res.order);
      } else if (res.order.status === 'locked' || res.order.status === 'expired') {
        setErrorMessage(`Payment request is ${res.order.status}. Please create a new request.`);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to check payment status.');
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleResetToNewRequest = () => {
    setOrder(null);
    setOtp('');
    setErrorMessage(null);
    setInsufficientNotice(null);
    setStep('confirm');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payoza-checkout-title"
    >
      <div className="relative w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={PAYOZA_LOGO_SRC}
              alt="Payoza"
              className="h-9 w-auto shrink-0 object-contain"
            />
            <div className="min-w-0">
              <h2
                id="payoza-checkout-title"
                className="text-base font-semibold text-slate-900 truncate"
              >
                Pay with Payoza (USD Wallet)
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Funded via bKash, Payoneer, or Skrill inside Payoza
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Payoza checkout"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Order summary strip */}
          <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Selected Plan</p>
              <p className="text-sm font-semibold text-slate-900 truncate">
                Pingloom {plan.label} Plan
              </p>
              {order && (
                <p className="mt-0.5 text-[11px] font-mono text-slate-500 truncate">
                  Order: {order.id}
                </p>
              )}
            </div>
            <div className="text-right shrink-0">
              <p className="text-xs text-slate-500">Amount (USD)</p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                ${amountDisplay}
              </p>
            </div>
          </div>

          {step === 'confirm' && (
            <form onSubmit={(e) => void handleStartCheckout(e)} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="payoza-email">Payoza Account Email</Label>
                <Input
                  id="payoza-email"
                  type="email"
                  required
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="text-base sm:text-sm"
                />
                <p className="text-xs text-slate-500">
                  We will send a payment OTP request to this Payoza wallet email.
                </p>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="flex items-center gap-2 text-xs text-slate-500">
                <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" />
                <span>
                  Payment is debited directly from your Payoza USD balance after 6-digit OTP
                  verification.
                </span>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting || !customerEmail.trim()}>
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Creating Request...
                    </>
                  ) : (
                    `Continue to Pay $${plan.priceUsd}`
                  )}
                </Button>
              </div>
            </form>
          )}

          {step === 'otp' && order && (
            <div className="space-y-4">
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 space-y-2.5">
                <p className="text-sm text-slate-800 leading-relaxed">
                  Open your Payoza Dashboard, copy the 1-minute 6-digit OTP for this payment, and
                  paste it here.
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <a
                    href={otpDashboardUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:text-sky-900 underline underline-offset-2"
                  >
                    <span>Open Payoza OTP Requests</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  {secondsRemaining !== null && !isLockedOrExpired && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-xs font-mono font-semibold text-slate-700 border border-sky-200 tabular-nums">
                      <Clock className="h-3.5 w-3.5 text-sky-700" />
                      {secondsRemaining > 0 ? formatCountdown(secondsRemaining) : 'Expired'}
                    </span>
                  )}
                </div>
              </div>

              {insufficientNotice && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                  <div className="space-y-1">
                    <p className="font-medium">{insufficientNotice}</p>
                    <p className="text-xs text-amber-800">
                      Top up your Payoza USD balance (via bKash, Payoneer, or Skrill), then
                      request a fresh OTP and paste it below. Your order has not been charged.
                    </p>
                  </div>
                </div>
              )}

              {errorMessage && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {!isLockedOrExpired ? (
                <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="payoza-otp">6-Digit OTP</Label>
                    <Input
                      id="payoza-otp"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      required
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="text-center font-mono text-2xl tracking-[0.45em] h-12"
                    />
                    <p className="text-[11px] text-slate-500 font-mono truncate">
                      Request ID: {order.payozaRequestId}
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <Button
                      type="submit"
                      className="flex-1"
                      disabled={submitting || otp.length !== 6}
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          Verifying &amp; Paying...
                        </>
                      ) : (
                        `Verify OTP & Pay $${order.amountUsd}`
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={checkingStatus || submitting}
                      onClick={() => void handleCheckStatus()}
                    >
                      {checkingStatus ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          <RefreshCw className="h-4 w-4 mr-1.5" />
                          Check Status
                        </>
                      )}
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <Button type="button" className="flex-1" onClick={handleResetToNewRequest}>
                    Create New Payment Request
                  </Button>
                  <Button type="button" variant="outline" onClick={onClose}>
                    Close
                  </Button>
                </div>
              )}
            </div>
          )}

          {step === 'paid' && order && (
            <div className="space-y-4">
              <div className="flex flex-col items-center text-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-5">
                <CheckCircle2 className="h-10 w-10 text-emerald-700" />
                <h3 className="text-base font-semibold text-emerald-950">Payment Confirmed</h3>
                <p className="text-sm text-emerald-800">
                  Your workspace has been upgraded to the{' '}
                  <strong className="capitalize">{order.planId}</strong> plan.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-sm">
                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="text-slate-500">Receipt Number</span>
                  <span className="font-mono font-semibold text-slate-900 text-right break-all">
                    {order.receiptNumber || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="text-slate-500">Transaction ID</span>
                  <span className="font-mono text-xs text-slate-900 text-right break-all">
                    {order.transactionId || '—'}
                  </span>
                </div>
                {order.paymentId && (
                  <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <span className="text-slate-500">Payment ID</span>
                    <span className="font-mono text-xs text-slate-700 text-right break-all">
                      {order.paymentId}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="text-slate-500">Amount Paid</span>
                  <span className="font-mono font-semibold text-slate-900">
                    ${order.amountUsd} USD
                  </span>
                </div>
              </div>

              <Button type="button" className="w-full" onClick={onClose}>
                Done
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
