import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Cable,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Lock,
  MessageSquare,
  Phone,
  RefreshCw,
  ShieldCheck,
  Unplug,
  Webhook,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ManualConnectGuide,
  MetaPublicEmbeddedSignupConfig,
  WebhookEventRecord,
  WhatsAppAccountSummary,
  WhatsAppConnectionStatus,
  WhatsAppPhoneNumberSummary,
} from '../../packages/shared/src/index.ts';
import { DashboardLayout } from '../components/DashboardLayout.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { Input } from '../components/ui/input.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { launchMetaEmbeddedSignupV4 } from '../lib/metaEmbeddedSignup.ts';
import { apiClient } from '../services/api.ts';

interface AccountDetailsMap {
  [accountId: string]: {
    phoneNumbers: WhatsAppPhoneNumberSummary[];
  };
}

function getStatusPresentation(status: WhatsAppConnectionStatus): {
  label: string;
  classes: string;
} {
  switch (status) {
    case 'connected':
      return {
        label: 'Connected',
        classes: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      };
    case 'connecting':
    case 'pending':
      return {
        label: status === 'connecting' ? 'Connecting' : 'Pending',
        classes: 'border-sky-200 bg-sky-50 text-sky-800',
      };
    case 'action_required':
      return {
        label: 'Action Required',
        classes: 'border-amber-200 bg-amber-50 text-amber-800',
      };
    case 'expired':
      return {
        label: 'Connection Expired',
        classes: 'border-red-200 bg-red-50 text-red-800',
      };
    case 'error':
      return {
        label: 'Error',
        classes: 'border-red-200 bg-red-50 text-red-800',
      };
    case 'disconnected':
      return {
        label: 'Disconnected',
        classes: 'border-slate-200 bg-slate-100 text-slate-700',
      };
    default:
      return {
        label: 'Not Connected',
        classes: 'border-slate-200 bg-slate-100 text-slate-700',
      };
  }
}

function getPhoneBadgeClasses(phone: WhatsAppPhoneNumberSummary): string {
  if (phone.registrationStatus === 'registered') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  }
  if (phone.pinRequired || phone.registrationStatus === 'pin_required') {
    return 'border-amber-200 bg-amber-50 text-amber-800';
  }
  if (phone.status === 'disconnected') {
    return 'border-slate-200 bg-slate-100 text-slate-700';
  }
  return 'border-sky-200 bg-sky-50 text-sky-800';
}

function formatPhoneStatusLabel(phone: WhatsAppPhoneNumberSummary): string {
  if (phone.registrationStatus === 'registered') return 'Registered';
  if (phone.pinRequired || phone.registrationStatus === 'pin_required') {
    return 'PIN Registration Required';
  }
  if (phone.status === 'disconnected') return 'Disconnected';
  return 'Pending Verification';
}

export function WhatsAppAccountsPage() {
  const { tenant, membership } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [accounts, setAccounts] = useState<WhatsAppAccountSummary[]>([]);
  const [detailsByAccount, setDetailsByAccount] = useState<AccountDetailsMap>({});
  const [config, setConfig] = useState<MetaPublicEmbeddedSignupConfig | null>(null);
  const [webhookEvents, setWebhookEvents] = useState<WebhookEventRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [coexistenceMode, setCoexistenceMode] = useState(false);
  const [validatingAccountId, setValidatingAccountId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // 6-digit PIN registration modal state
  const [pinTarget, setPinTarget] = useState<{
    accountId: string;
    phoneNumberId: string;
    displayPhoneNumber: string;
  } | null>(null);
  const [pinValue, setPinValue] = useState('');
  const [pinSubmitting, setPinSubmitting] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  // Disconnect confirmation modal state
  const [disconnectTarget, setDisconnectTarget] = useState<WhatsAppAccountSummary | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);

  // Manual Cloud API connection modal state
  const [manualOpen, setManualOpen] = useState(false);
  const [manualGuide, setManualGuide] = useState<ManualConnectGuide | null>(null);
  const [manualGuideLoading, setManualGuideLoading] = useState(false);
  const [manualForm, setManualForm] = useState({
    phoneNumberId: '',
    accessToken: '',
    wabaId: '',
    webhookVerifyToken: '',
  });
  const [manualSubmitting, setManualSubmitting] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const [showManualToken, setShowManualToken] = useState(false);

  const canManage = useMemo(
    () => membership?.role === 'owner' || membership?.role === 'admin',
    [membership?.role],
  );

  useEffect(() => {
    const onboardingParam = searchParams.get('onboarding');
    if (onboardingParam === 'cancelled') {
      setStatusMessage('WhatsApp connection was cancelled before authorization finished.');
      searchParams.delete('onboarding');
      setSearchParams(searchParams, { replace: true });
    } else if (onboardingParam === 'error') {
      setError('Meta Embedded Signup did not complete. Please retry connecting your account.');
      searchParams.delete('onboarding');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const loadWorkspaceWhatsAppData = useCallback(async (tenantId: string) => {
    setLoading(true);
    setError(null);
    try {
      const [accountsRes, configRes, eventsRes] = await Promise.all([
        apiClient.getWhatsAppAccounts(tenantId),
        apiClient.getEmbeddedSignupConfig(tenantId),
        apiClient.getWhatsAppWebhookEvents(1, 8, undefined, tenantId),
      ]);

      setAccounts(accountsRes.accounts);
      setConfig(configRes);
      setWebhookEvents(eventsRes.items);

      if (accountsRes.accounts.length > 0) {
        const phonePairs = await Promise.all(
          accountsRes.accounts.map(async (account) => {
            try {
              const phoneRes = await apiClient.getWhatsAppPhoneNumbers(account.id, tenantId);
              return [account.id, { phoneNumbers: phoneRes.phoneNumbers }] as const;
            } catch {
              return [
                account.id,
                { phoneNumbers: account.phoneNumbers ?? [] },
              ] as const;
            }
          }),
        );
        setDetailsByAccount(Object.fromEntries(phonePairs));
      } else {
        setDetailsByAccount({});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch WhatsApp configuration.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!tenant?.id) return;
    void loadWorkspaceWhatsAppData(tenant.id);
  }, [tenant?.id, loadWorkspaceWhatsAppData]);

  const handleCopy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(value);
      window.setTimeout(() => {
        setCopiedId((current) => (current === value ? null : current));
      }, 2000);
    } catch {
      // Clipboard access may be restricted by browser permissions
    }
  };

  const handleConnectWhatsApp = async () => {
    if (!tenant?.id || !canManage) return;
    if (!config?.onboardingReady) {
      setError(
        'Meta WhatsApp Embedded Signup is not configured on the server yet. Configure META_APP_ID, META_APP_SECRET, META_CONFIG_ID, and CREDENTIAL_ENCRYPTION_KEY first.',
      );
      return;
    }

    setConnecting(true);
    setError(null);
    setStatusMessage(null);

    const featureType = coexistenceMode
      ? 'whatsapp_business_app_onboarding'
      : 'whatsapp_embedded_signup';

    try {
      const sessionInit = await apiClient.createOnboardingSession({ featureType }, tenant.id);
      const flowResult = await launchMetaEmbeddedSignupV4({
        config: sessionInit.config,
        featureType,
      });

      if (flowResult.outcome === 'cancel') {
        await apiClient.submitEmbeddedSignupCallback(
          {
            sessionId: sessionInit.session.id,
            state: sessionInit.state,
            csrfToken: sessionInit.csrfToken,
            outcome: 'cancel',
            currentStep: flowResult.currentStep,
          },
          tenant.id,
        );
        setStatusMessage('WhatsApp Embedded Signup was cancelled. No account changes were made.');
        return;
      }

      if (flowResult.outcome === 'error') {
        await apiClient.submitEmbeddedSignupCallback(
          {
            sessionId: sessionInit.session.id,
            state: sessionInit.state,
            csrfToken: sessionInit.csrfToken,
            outcome: 'error',
            currentStep: flowResult.currentStep,
            errorMessage: flowResult.errorMessage,
          },
          tenant.id,
        );
        setError(flowResult.errorMessage);
        return;
      }

      const completion = await apiClient.submitEmbeddedSignupCallback(
        {
          sessionId: sessionInit.session.id,
          state: sessionInit.state,
          csrfToken: sessionInit.csrfToken,
          outcome: 'finish',
          code: flowResult.code,
          wabaId: flowResult.wabaId,
          phoneNumberId: flowResult.phoneNumberId,
          businessPortfolioId: flowResult.businessPortfolioId,
          eventVersion: flowResult.eventVersion,
        },
        tenant.id,
      );

      setStatusMessage(
        completion.account
          ? `Connected WhatsApp Business Account "${completion.account.displayName}" (${completion.account.wabaId}).`
          : 'WhatsApp Embedded Signup completed.',
      );
      await loadWorkspaceWhatsAppData(tenant.id);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to complete Meta WhatsApp Embedded Signup.',
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleValidateAccount = async (accountId: string) => {
    if (!tenant?.id || !canManage) return;
    setValidatingAccountId(accountId);
    setError(null);
    setStatusMessage(null);
    try {
      const result = await apiClient.validateWhatsAppAccount(accountId, tenant.id);
      setStatusMessage(
        result.valid
          ? `Verified connection with Meta for "${result.account.displayName}".`
          : result.account.errorMessage ||
              `Connection validation reported status: ${result.account.status}.`,
      );
      await loadWorkspaceWhatsAppData(tenant.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to validate WhatsApp connection.');
    } finally {
      setValidatingAccountId(null);
    }
  };

  const handleSubmitPin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!tenant?.id || !pinTarget || !canManage) return;

    const trimmedPin = pinValue.trim();
    if (!/^\d{6}$/.test(trimmedPin)) {
      setPinError('Enter the exact 6-digit numeric two-step verification PIN.');
      return;
    }

    setPinSubmitting(true);
    setPinError(null);

    try {
      const res = await apiClient.registerWhatsAppPhoneNumber(
        pinTarget.accountId,
        pinTarget.phoneNumberId,
        trimmedPin,
        tenant.id,
      );
      // Immediately clear PIN from React state
      setPinValue('');
      setPinTarget(null);
      setStatusMessage(
        `Registered ${res.phoneNumber.displayPhoneNumber} on WhatsApp Cloud API.`,
      );
      await loadWorkspaceWhatsAppData(tenant.id);
    } catch (err) {
      setPinError(
        err instanceof Error ? err.message : 'Failed to register phone number with Meta.',
      );
    } finally {
      setPinSubmitting(false);
    }
  };

  const handleConfirmDisconnect = async () => {
    if (!tenant?.id || !disconnectTarget || !canManage) return;
    setDisconnecting(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await apiClient.disconnectWhatsAppAccount(disconnectTarget.id, tenant.id);
      setDisconnectTarget(null);
      setStatusMessage(
        `Disconnected "${res.account.displayName}" and revoked stored encrypted credentials.`,
      );
      await loadWorkspaceWhatsAppData(tenant.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disconnect WhatsApp account.');
    } finally {
      setDisconnecting(false);
    }
  };

  const openManualConnect = useCallback(async () => {
    if (!tenant?.id || !canManage) return;
    setManualOpen(true);
    setManualError(null);
    if (manualGuide) return;
    setManualGuideLoading(true);
    try {
      const guide = await apiClient.getManualConnectGuide(tenant.id);
      setManualGuide(guide);
    } catch (err) {
      setManualError(
        err instanceof Error ? err.message : 'Unable to load the manual connection guide.',
      );
    } finally {
      setManualGuideLoading(false);
    }
  }, [tenant?.id, canManage, manualGuide]);

  const closeManualConnect = () => {
    setManualOpen(false);
    setManualError(null);
    setShowManualToken(false);
    setManualForm({ phoneNumberId: '', accessToken: '', wabaId: '', webhookVerifyToken: '' });
  };

  const handleManualConnect = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!tenant?.id || !canManage) return;

    const phoneNumberId = manualForm.phoneNumberId.trim();
    const accessToken = manualForm.accessToken.trim();
    if (!phoneNumberId || !accessToken) {
      setManualError('Meta Phone Number ID and a permanent access token are required.');
      return;
    }

    setManualSubmitting(true);
    setManualError(null);
    try {
      const result = await apiClient.manualConnectWhatsApp(
        {
          phoneNumberId,
          accessToken,
          wabaId: manualForm.wabaId.trim() || undefined,
          webhookVerifyToken: manualForm.webhookVerifyToken.trim() || undefined,
        },
        tenant.id,
      );
      setStatusMessage(
        `Connected "${result.account.displayName}" (WABA ${result.account.wabaId}) via manual Cloud API credentials.`,
      );
      closeManualConnect();
      await loadWorkspaceWhatsAppData(tenant.id);
    } catch (err) {
      setManualError(
        err instanceof Error ? err.message : 'Failed to connect WhatsApp account.',
      );
    } finally {
      setManualSubmitting(false);
    }
  };

  const manualConnectCard = (
    <Card>
      <CardHeader className="p-5 sm:p-6 pb-3.5 sm:pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50">
            <Cable className="h-5 w-5 text-slate-700" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <CardTitle className="text-base">Connect manually with Cloud API</CardTitle>
            <CardDescription className="text-xs">
              Already have Meta credentials? Paste your Phone Number ID and a permanent access
              token to link this workspace directly.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-5 pt-0 sm:p-6 sm:pt-0 space-y-4 text-sm text-slate-600">
        <p className="leading-relaxed">
          Use this option when you manage your own Meta app or a System User token. Pingloom
          auto-detects your WABA ID from the token when possible and encrypts it in your tenant
          vault.
        </p>
        <ul className="space-y-1.5 pl-4 text-xs text-slate-500 list-disc">
          <li>Meta Phone Number ID</li>
          <li>Permanent access token (System User)</li>
          <li>Optional: your own webhook verify token</li>
        </ul>
        <Button variant="outline" disabled={!canManage} onClick={() => void openManualConnect()}>
          <Cable className="h-4 w-4" />
          <span>Enter credentials manually</span>
        </Button>
      </CardContent>
    </Card>
  );

  return (
    <DashboardLayout>
      <div className="space-y-4 sm:space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-2.5 sm:gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
              WhatsApp Accounts
            </h1>
            <p className="hidden sm:block mt-1 text-sm text-slate-600">
              Connect your official WhatsApp Business Account via Meta Embedded Signup v4 for{' '}
              {tenant?.name || 'your workspace'}.
            </p>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {accounts.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                aria-label="Refresh accounts"
                onClick={() => tenant?.id && void loadWorkspaceWhatsAppData(tenant.id)}
                disabled={loading}
                className="h-9 px-2.5 sm:px-3"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Refresh</span>
              </Button>
            )}
            <Button
              onClick={() => void handleConnectWhatsApp()}
              disabled={!config?.onboardingReady || connecting || !canManage}
              className="whitespace-nowrap h-9 sm:h-10 px-3 sm:px-4 text-xs sm:text-sm gap-1.5"
            >
              <MessageSquare className="h-4 w-4 shrink-0" />
              <span>{connecting ? 'Connecting...' : 'Connect'}</span>
              <span className="hidden sm:inline">{connecting ? '' : 'WhatsApp'}</span>
            </Button>
          </div>
        </div>

        {/* Not Configured Administrative Notice */}
        {config && !config.onboardingReady && (
          <div
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 sm:p-5 space-y-2.5"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1.5 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold text-amber-950">
                    Meta Embedded Signup Status: Not Configured
                  </h2>
                  <span className="inline-flex items-center rounded-md border border-amber-300 bg-white px-2 py-0.5 text-xs font-medium text-amber-900">
                    Setup Required
                  </span>
                </div>
                <p className="text-amber-900 leading-relaxed">
                  Your platform administrator must configure the central Meta Developer App
                  environment variables before tenants can authorize WhatsApp Business Accounts.
                  Simulated connections are disabled.
                </p>
                {config.missingKeys.length > 0 && (
                  <p className="text-xs font-mono text-amber-900">
                    Missing server keys: {config.missingKeys.join(', ')}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Non-admin role warning */}
        {membership && !canManage && (
          <div
            role="status"
            className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700 flex items-center gap-3"
          >
            <Lock className="h-4 w-4 text-slate-500 shrink-0" />
            <span>
              Your workspace role is <strong className="capitalize">{membership.role}</strong>.
              Only workspace owners and admins can connect, register, validate, or disconnect
              WhatsApp Business Accounts.
            </span>
          </div>
        )}

        {/* Success / Status Banner */}
        {statusMessage && (
          <div
            role="status"
            className="flex items-start justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
              <span>{statusMessage}</span>
            </div>
            <button
              type="button"
              aria-label="Dismiss status message"
              onClick={() => setStatusMessage(null)}
              className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Error Banner */}
        {error && (
          <div
            role="alert"
            className="flex items-start justify-between gap-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
          >
            <div className="flex items-start gap-3">
              <XCircle className="h-5 w-5 text-red-700 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              aria-label="Dismiss error message"
              onClick={() => setError(null)}
              className="rounded-lg p-1 text-red-700 hover:bg-red-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Loading State */}
        {loading ? (
          <Card>
            <CardContent className="p-8 space-y-3">
              <div className="h-4 w-48 rounded bg-slate-200 animate-pulse" />
              <div className="h-3 w-72 max-w-full rounded bg-slate-100 animate-pulse" />
            </CardContent>
          </Card>
        ) : accounts.length === 0 ? (
          /* Empty State */
          <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <Card>
            <CardHeader className="items-center text-center p-5 sm:p-6 pt-7 sm:pt-10 pb-3 sm:pb-4">
              <div className="h-12 w-12 sm:h-14 sm:w-14 rounded-2xl border border-emerald-200 bg-emerald-50 flex items-center justify-center mb-2 sm:mb-3">
                <MessageSquare className="h-6 w-6 sm:h-7 sm:w-7 text-emerald-700" />
              </div>
              <CardTitle className="text-base sm:text-lg">Connect Your WhatsApp Business Account</CardTitle>
              <CardDescription className="max-w-lg pt-1 text-xs sm:text-sm">
                Authorize your Meta WhatsApp Business Account and business phone number in one
                guided popup. Pingloom never asks you to paste raw Graph API access tokens.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col items-center p-5 pt-0 sm:p-6 sm:pt-0 pb-7 sm:pb-10 space-y-4 sm:space-y-5">
              <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={coexistenceMode}
                  onChange={(e) => setCoexistenceMode(e.target.checked)}
                  disabled={!config?.onboardingReady || connecting || !canManage}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>Connect an existing WhatsApp Business App number (Coexistence)</span>
              </label>

              <Button
                size="lg"
                onClick={() => void handleConnectWhatsApp()}
                disabled={!config?.onboardingReady || connecting || !canManage}
              >
                <MessageSquare className="h-4 w-4" />
                <span>{connecting ? 'Authorizing with Meta...' : 'Connect WhatsApp'}</span>
              </Button>

              <div className="max-w-lg rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  OAuth authorization codes are exchanged server-side with Meta Graph API{' '}
                  {config?.graphApiVersion || 'v21.0'}. Tokens are encrypted with AES-256-GCM in
                  your tenant vault and never sent to the browser.
                </span>
              </div>
            </CardContent>
          </Card>
          {manualConnectCard}
          </div>
        ) : (
          /* Connected Accounts Cards */
          <div className="space-y-4">
            {accounts.map((account) => {
              const statusMeta = getStatusPresentation(account.status);
              const phoneNumbers =
                detailsByAccount[account.id]?.phoneNumbers ?? account.phoneNumbers ?? [];
              const needsReconnect =
                account.status === 'expired' ||
                account.status === 'disconnected' ||
                account.status === 'error' ||
                account.status === 'action_required';

              return (
                <Card key={account.id}>
                  <CardHeader className="p-4 sm:p-6 pb-3.5 sm:pb-4 border-b border-slate-100">
                    <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <CardTitle className="text-lg">{account.displayName}</CardTitle>
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${statusMeta.classes}`}
                          >
                            {statusMeta.label}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1.5 font-mono">
                            WABA ID: <strong className="text-slate-800">{account.wabaId}</strong>
                            <button
                              type="button"
                              onClick={() => void handleCopy(account.wabaId)}
                              aria-label={`Copy WABA ID ${account.wabaId}`}
                              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            >
                              {copiedId === account.wabaId ? (
                                <Check className="h-3.5 w-3.5 text-emerald-700" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </span>
                          {account.connectedAt && (
                            <span className="tabular-nums">
                              Connected {new Date(account.connectedAt).toLocaleDateString()}
                            </span>
                          )}
                          {account.lastValidatedAt && (
                            <span className="tabular-nums">
                              Validated {new Date(account.lastValidatedAt).toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={
                            !canManage ||
                            validatingAccountId === account.id ||
                            account.status === 'disconnected'
                          }
                          onClick={() => void handleValidateAccount(account.id)}
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${
                              validatingAccountId === account.id ? 'animate-spin' : ''
                            }`}
                          />
                          <span>
                            {validatingAccountId === account.id
                              ? 'Validating...'
                              : 'Validate Connection'}
                          </span>
                        </Button>

                        {needsReconnect && (
                          <Button
                            size="sm"
                            disabled={!config?.onboardingReady || connecting || !canManage}
                            onClick={() => void handleConnectWhatsApp()}
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            <span>Reconnect</span>
                          </Button>
                        )}

                        {account.status !== 'disconnected' && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={!canManage}
                            className="text-red-700 border-red-200 hover:bg-red-50"
                            onClick={() => setDisconnectTarget(account)}
                          >
                            <Unplug className="h-3.5 w-3.5" />
                            <span>Disconnect</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="pt-4 space-y-4">
                    {account.errorMessage && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                        {account.errorMessage}
                      </div>
                    )}

                    <div className="space-y-2.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Connected Phone Numbers ({phoneNumbers.length})
                      </h3>

                      {phoneNumbers.length === 0 ? (
                        <p className="text-sm text-slate-500">
                          {account.phoneNumber || 'No phone numbers assigned to this WABA yet.'}
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-slate-50/50">
                          {phoneNumbers.map((phone) => (
                            <div
                              key={phone.id}
                              className="p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                            >
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <Phone className="h-4 w-4 text-slate-500" />
                                  <span className="font-mono text-sm font-semibold text-slate-900">
                                    {phone.displayPhoneNumber}
                                  </span>
                                  <span className="text-xs text-slate-600">
                                    · {phone.verifiedName}
                                  </span>
                                  <span
                                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${getPhoneBadgeClasses(
                                      phone,
                                    )}`}
                                  >
                                    {formatPhoneStatusLabel(phone)}
                                  </span>
                                  {phone.qualityRating && (
                                    <span className="text-xs font-mono text-slate-500">
                                      Quality: {phone.qualityRating}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 text-xs font-mono text-slate-500 pl-6">
                                  <span>Phone Number ID: {phone.phoneNumberId}</span>
                                  <button
                                    type="button"
                                    onClick={() => void handleCopy(phone.phoneNumberId)}
                                    aria-label={`Copy Phone Number ID ${phone.phoneNumberId}`}
                                    className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                                  >
                                    {copiedId === phone.phoneNumberId ? (
                                      <Check className="h-3 w-3 text-emerald-700" />
                                    ) : (
                                      <Copy className="h-3 w-3" />
                                    )}
                                  </button>
                                </div>
                              </div>

                              {phone.pinRequired && account.status !== 'disconnected' && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={!canManage}
                                  onClick={() => {
                                    setPinValue('');
                                    setPinError(null);
                                    setPinTarget({
                                      accountId: account.id,
                                      phoneNumberId: phone.phoneNumberId,
                                      displayPhoneNumber: phone.displayPhoneNumber,
                                    });
                                  }}
                                >
                                  <KeyRound className="h-3.5 w-3.5" />
                                  <span>Register Phone (6-digit PIN)</span>
                                </Button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
            {manualConnectCard}
          </div>
        )}

        {/* Webhook Pipeline Status & Tenant Events */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2">
                <Webhook className="h-4 w-4 text-emerald-700" />
                <CardTitle className="text-base">Central Meta Webhook Activity</CardTitle>
              </div>
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${
                  config?.webhookReady
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-amber-200 bg-amber-50 text-amber-800'
                }`}
              >
                {config?.webhookReady
                  ? 'Webhook Signature Verification Active'
                  : 'Webhook Secrets Pending Setup'}
              </span>
            </div>
            <CardDescription>
              Verified Meta webhook events routed strictly to {tenant?.name || 'this workspace'}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {webhookEvents.length === 0 ? (
              <p className="text-sm text-slate-500 py-2">
                No Meta webhook events have been received for your connected WhatsApp accounts yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="py-2.5 pr-4">Category</th>
                      <th className="py-2.5 pr-4">Event</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5 pr-4">Summary</th>
                      <th className="py-2.5 text-right">Received</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {webhookEvents.map((evt) => (
                      <tr key={evt.id}>
                        <td className="py-2.5 pr-4 font-mono text-xs text-slate-600">
                          {evt.eventCategory}
                        </td>
                        <td className="py-2.5 pr-4 font-medium text-slate-900">{evt.eventType}</td>
                        <td className="py-2.5 pr-4 text-xs capitalize text-slate-700">
                          {evt.processingStatus}
                        </td>
                        <td className="py-2.5 pr-4 text-slate-600">{evt.payloadSummary}</td>
                        <td className="py-2.5 text-right font-mono text-xs text-slate-500 tabular-nums">
                          {new Date(evt.receivedAt).toLocaleString()}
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

      {/* 6-digit 2FA PIN Registration Modal */}
      {pinTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pin-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
        >
          <Card className="w-full max-w-md max-h-[90dvh] overflow-y-auto shadow-xl">
            <CardHeader>
              <CardTitle id="pin-modal-title">Register Phone Number</CardTitle>
              <CardDescription>
                Enter the 6-digit two-step verification PIN for{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {pinTarget.displayPhoneNumber}
                </span>{' '}
                to activate it on WhatsApp Cloud API.
              </CardDescription>
            </CardHeader>
            <form onSubmit={(e) => void handleSubmitPin(e)}>
              <CardContent className="space-y-4">
                {pinError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
                  >
                    {pinError}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="wa-pin-input" className="text-sm font-medium text-slate-900">
                    6-Digit Two-Step Verification PIN
                  </label>
                  <Input
                    id="wa-pin-input"
                    type="password"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="••••••"
                    value={pinValue}
                    onChange={(e) => setPinValue(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    required
                  />
                  <p className="text-xs text-slate-500">
                    Your PIN is forwarded directly to Meta Cloud API over HTTPS and is never stored
                    or logged by Pingloom.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pinSubmitting}
                    onClick={() => {
                      setPinValue('');
                      setPinError(null);
                      setPinTarget(null);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={pinSubmitting || pinValue.length !== 6}>
                    {pinSubmitting ? 'Registering...' : 'Register Phone'}
                  </Button>
                </div>
              </CardContent>
            </form>
          </Card>
        </div>
      )}

      {/* Disconnect Confirmation Modal */}
      {disconnectTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="disconnect-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
        >
          <Card className="w-full max-w-md max-h-[90dvh] overflow-y-auto shadow-xl">
            <CardHeader>
              <CardTitle id="disconnect-modal-title">Disconnect WhatsApp Account?</CardTitle>
              <CardDescription>
                Disconnecting <strong>{disconnectTarget.displayName}</strong> (WABA{' '}
                <span className="font-mono">{disconnectTarget.wabaId}</span>) will revoke the
                stored encrypted credential in this workspace.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={disconnecting}
                onClick={() => setDisconnectTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={disconnecting}
                className="bg-red-600 text-white hover:bg-red-700"
                onClick={() => void handleConfirmDisconnect()}
              >
                {disconnecting ? 'Disconnecting...' : 'Disconnect & Revoke'}
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Manual Cloud API Connection Modal */}
      {manualOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="manual-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
        >
          <Card className="w-full max-w-lg max-h-[90dvh] overflow-y-auto shadow-xl">
            <CardHeader>
              <CardTitle id="manual-modal-title">Connect WhatsApp via Cloud API</CardTitle>
              <CardDescription>
                Provide your Meta Phone Number ID and a permanent access token. Credentials are
                encrypted with AES-256-GCM in your tenant vault and never exposed to the browser.
              </CardDescription>
            </CardHeader>
            <form onSubmit={(e) => void handleManualConnect(e)}>
              <CardContent className="space-y-4">
                {manualError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
                  >
                    {manualError}
                  </div>
                )}

                {manualGuideLoading && (
                  <p className="text-xs text-slate-500">Loading setup guide...</p>
                )}

                {manualGuide && (
                  <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                    <div className="flex items-start gap-2">
                      <Info className="h-3.5 w-3.5 shrink-0 text-slate-500 mt-0.5" />
                      <div className="min-w-0 flex-1 space-y-2">
                        <p>Set this webhook callback URL in your Meta app:</p>
                        <div className="flex items-center gap-2">
                          <code className="flex-1 break-all rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-800">
                            {manualGuide.callbackUrl}
                          </code>
                          <button
                            type="button"
                            aria-label="Copy webhook callback URL"
                            onClick={() => void handleCopy(manualGuide.callbackUrl)}
                            className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                          >
                            {copiedId === manualGuide.callbackUrl ? (
                              <Check className="h-3.5 w-3.5 text-emerald-700" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                        <p className="text-slate-500">
                          Meta Graph API {manualGuide.graphApiVersion}.{' '}
                          {manualGuide.platformVerifyTokenConfigured
                            ? 'Platform verify token is configured.'
                            : 'No platform verify token configured — provide your own below.'}
                        </p>
                        <a
                          href="https://developers.facebook.com/apps/"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
                        >
                          Open Meta App Dashboard
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  </div>
                )}

                {manualGuide && !manualGuide.encryptionReady && (
                  <div
                    role="alert"
                    className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
                  >
                    Server-side credential encryption is not configured
                    (CREDENTIAL_ENCRYPTION_KEY). Manual connection is disabled until an
                    administrator configures it.
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="manual-phone-id" className="text-sm font-medium text-slate-900">
                    Meta Phone Number ID
                  </label>
                  <Input
                    id="manual-phone-id"
                    value={manualForm.phoneNumberId}
                    onChange={(e) =>
                      setManualForm((prev) => ({ ...prev, phoneNumberId: e.target.value }))
                    }
                    placeholder="e.g. 106540352242922"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="manual-access-token"
                    className="text-sm font-medium text-slate-900"
                  >
                    Permanent Access Token
                  </label>
                  <div className="relative">
                    <Input
                      id="manual-access-token"
                      type={showManualToken ? 'text' : 'password'}
                      autoComplete="off"
                      className="pr-10"
                      value={manualForm.accessToken}
                      onChange={(e) =>
                        setManualForm((prev) => ({ ...prev, accessToken: e.target.value }))
                      }
                      placeholder="EAAG..."
                      required
                    />
                    <button
                      type="button"
                      aria-label={showManualToken ? 'Hide access token' : 'Show access token'}
                      onClick={() => setShowManualToken((prev) => !prev)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      {showManualToken ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  <p className="text-xs text-slate-500">
                    Generate this from a Meta System User with the whatsapp_business_messaging and
                    whatsapp_business_management permissions.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="manual-waba-id" className="text-sm font-medium text-slate-900">
                    WABA ID <span className="font-normal text-slate-500">(optional)</span>
                  </label>
                  <Input
                    id="manual-waba-id"
                    value={manualForm.wabaId}
                    onChange={(e) =>
                      setManualForm((prev) => ({ ...prev, wabaId: e.target.value }))
                    }
                    placeholder="Auto-detected from the phone number if left blank"
                  />
                  <p className="text-xs text-slate-500">
                    Leave blank to auto-detect. If detection fails, enter it manually from Business
                    Manager &gt; Accounts &gt; WhatsApp Business Accounts.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="manual-verify-token"
                    className="text-sm font-medium text-slate-900"
                  >
                    Webhook Verify Token{' '}
                    <span className="font-normal text-slate-500">(optional)</span>
                  </label>
                  <Input
                    id="manual-verify-token"
                    value={manualForm.webhookVerifyToken}
                    onChange={(e) =>
                      setManualForm((prev) => ({ ...prev, webhookVerifyToken: e.target.value }))
                    }
                    placeholder="Your own hub.verify_token"
                  />
                  <p className="text-xs text-slate-500">
                    If you configured your own verify token in Meta, enter it here so webhook
                    verification handshakes succeed.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={manualSubmitting}
                    onClick={closeManualConnect}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={
                      manualSubmitting || (manualGuide !== null && !manualGuide.encryptionReady)
                    }
                  >
                    {manualSubmitting ? 'Connecting...' : 'Connect Account'}
                  </Button>
                </div>
              </CardContent>
            </form>
          </Card>
        </div>
      )}
    </DashboardLayout>
  );
}
