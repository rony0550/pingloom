import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  Building2,
  Check,
  CreditCard,
  Lock,
  MessageSquare,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  PLAN_ENTITLEMENTS,
  SUBSCRIPTION_PLANS,
  type SubscriptionPlan,
} from '../../packages/shared/src/index.ts';
import { BrandLogo } from '../components/BrandLogo.tsx';
import { PAYOZA_LOGO_SRC } from '../components/billing/PayozaCheckoutModal.tsx';
import { Button } from '../components/ui/button.tsx';
import { useAuth } from '../hooks/useAuth.tsx';

function formatLimit(value: number): string {
  return value.toLocaleString('en-US');
}

function getPlanCtaLabel(planId: SubscriptionPlan, isSignedIn: boolean, isCurrentPlan: boolean): string {
  if (isSignedIn) {
    if (isCurrentPlan) return 'Current plan';
    return planId === 'free' ? 'Manage in Billing' : 'Upgrade with Payoza';
  }
  return planId === 'free' ? 'Start free' : 'Create workspace';
}

export function LandingPage() {
  const [imageFailed, setImageFailed] = useState(false);
  const { authUser, authReady, userProfile, tenant, isSuperAdmin } = useAuth();

  const isSignedIn = authReady && Boolean(authUser);
  const displayName =
    userProfile?.fullName || authUser?.displayName || authUser?.email || 'your account';
  const activePlan = tenant?.subscriptionPlan ?? 'free';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-8">
          <Link to="/" aria-label="Pingloom home" className="shrink-0">
            <BrandLogo size="md" />
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#features"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#security"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Security
            </a>
            <a
              href="#pricing"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Pricing
            </a>
            {isSignedIn && isSuperAdmin ? (
              <Link
                to="/admin"
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Admin Panel
              </Link>
            ) : !isSignedIn && authReady ? (
              <Link
                to="/login"
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Sign in
              </Link>
            ) : null}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {isSignedIn ? (
              <>
                {isSuperAdmin && (
                  <Link
                    to="/admin"
                    className="md:hidden text-xs font-medium text-slate-700 hover:text-slate-900 px-2 py-1.5 whitespace-nowrap"
                  >
                    Admin
                  </Link>
                )}
                <Link to="/dashboard">
                  <Button size="sm" className="whitespace-nowrap px-3 sm:px-4 gap-1.5">
                    <span>Go to Dashboard</span>
                    <ArrowRight className="h-3.5 w-3.5 hidden sm:inline" />
                  </Button>
                </Link>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="md:hidden text-xs font-medium text-slate-700 hover:text-slate-900 px-2 py-1.5 whitespace-nowrap"
                >
                  Sign in
                </Link>
                <Link to="/register">
                  <Button size="sm" className="whitespace-nowrap px-3 sm:px-4">
                    Create workspace
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-5 sm:space-y-6">
              {isSignedIn ? (
                <div className="inline-flex flex-wrap items-center gap-2 text-xs sm:text-sm font-medium text-emerald-800">
                  <span>Signed in as {displayName}</span>
                  {tenant?.name && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="text-slate-600 font-normal">{tenant.name}</span>
                    </>
                  )}
                </div>
              ) : (
                <p className="text-xs sm:text-sm font-medium text-emerald-800">
                  Multi-tenant WhatsApp Cloud API, AI Bots &amp; CRM Platform
                </p>
              )}

              <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 leading-[1.12] text-balance">
                {isSignedIn
                  ? 'Welcome back to your WhatsApp workspace'
                  : 'Run WhatsApp Business, AI bots, and team inbox in one workspace'}
              </h1>

              <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
                {isSignedIn
                  ? 'Jump straight back into your Shared Inbox, WhatsApp Cloud API accounts, AI bots, Knowledge Base, and CRM contacts—or manage your workspace plan with Payoza.'
                  : 'Connect official Meta WhatsApp Business Accounts via Embedded Signup, ground AI bots on your Knowledge Base, organize leads in CRM, and collaborate in a multi-agent Shared Inbox.'}
              </p>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 sm:gap-4 pt-2">
                {isSignedIn ? (
                  <>
                    <Link to="/dashboard" className="w-full sm:w-auto">
                      <Button size="lg" className="w-full sm:w-auto justify-center gap-2">
                        <span>Open Dashboard</span>
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </Link>
                    <Link
                      to={isSuperAdmin ? '/admin' : '/dashboard/settings/billing'}
                      className="w-full sm:w-auto"
                    >
                      <Button variant="outline" size="lg" className="w-full sm:w-auto justify-center">
                        {isSuperAdmin ? 'Open Admin Panel' : 'Billing & Plans'}
                      </Button>
                    </Link>
                  </>
                ) : (
                  <>
                    <Link to="/register" className="w-full sm:w-auto">
                      <Button size="lg" className="w-full sm:w-auto justify-center gap-2">
                        <span>Start free workspace</span>
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </Link>
                    <Link to="/login" className="w-full sm:w-auto">
                      <Button variant="outline" size="lg" className="w-full sm:w-auto justify-center">
                        Sign in to console
                      </Button>
                    </Link>
                  </>
                )}
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
                <span>Meta Embedded Signup v4</span>
                <span aria-hidden="true">·</span>
                <span>AES-256-GCM token vault</span>
                <span aria-hidden="true">·</span>
                <span>Strict tenant isolation</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[260px] sm:min-h-[320px] rounded-xl border border-slate-200 bg-white overflow-hidden">
                {!imageFailed ? (
                  <img
                    src="/src/assets/images/hero_saas_workspace_1797564672559.jpg"
                    alt="Pingloom multi-tenant WhatsApp Cloud API, AI bots, and shared team inbox workspace"
                    referrerPolicy="no-referrer"
                    onError={() => setImageFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full min-h-[260px] sm:min-h-[320px] bg-slate-100 flex flex-col items-center justify-center p-8 text-center">
                    <Building2 className="h-10 w-10 text-emerald-700 mb-3" />
                    <p className="text-sm font-medium text-slate-800">
                      Pingloom Multi-Tenant Console
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Core Features */}
        <section id="features" className="bg-white border-y border-slate-200 py-12 sm:py-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8 sm:space-y-10">
            <div className="max-w-2xl space-y-3">
              <h2 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
                Everything your messaging team actually needs
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Built around official WhatsApp Cloud API connections, strict multi-tenant
                workspaces, grounded AI assistants, and role-based team collaboration.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 space-y-3">
                <MessageSquare className="h-5 w-5 text-emerald-700" />
                <h3 className="text-base font-semibold text-slate-900">
                  WhatsApp Cloud API &amp; Webhooks
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Onboard business numbers via Meta Embedded Signup v4, verify signed webhooks,
                  respect 24-hour service windows, and send approved replies from one console.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 space-y-3">
                <Bot className="h-5 w-5 text-emerald-700" />
                <h3 className="text-base font-semibold text-slate-900">
                  AI Bots &amp; Knowledge Base RAG
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Configure bots using Gemini, OpenAI, Anthropic, or OpenRouter grounded on your
                  uploaded documents, FAQs, and website sources with safe human handover.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 space-y-3">
                <Users className="h-5 w-5 text-emerald-700" />
                <h3 className="text-base font-semibold text-slate-900">
                  CRM &amp; Multi-Agent Shared Inbox
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Organize contacts with tags, custom fields, segments, pipeline stages, and CSV
                  import/export while assigning conversations across role-scoped team members.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Security & Architecture */}
        <section id="security" className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-4">
              <div className="inline-flex items-center gap-2 text-sm font-medium text-emerald-800">
                <ShieldCheck className="h-4 w-4" />
                <span>Security-first multi-tenancy</span>
              </div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                Encrypted credentials and strict workspace boundaries
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Every API request verifies Supabase ID tokens cryptographically and enforces active
                tenant membership server-side—never trusting client-supplied workspace IDs.
              </p>
            </div>

            <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white divide-y divide-slate-200">
              <div className="p-5 sm:p-6 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-emerald-700 shrink-0" />
                    <span>Automatic Workspace Provisioning &amp; RBAC</span>
                  </p>
                  <p className="text-sm text-slate-600">
                    Sign up with email/password or Google to automatically provision an isolated
                    workspace with Owner, Admin, Manager, Agent, and Viewer permissions.
                  </p>
                </div>
              </div>

              <div className="p-5 sm:p-6 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <Lock className="h-4 w-4 text-emerald-700 shrink-0" />
                    <span>AES-256-GCM Secret Vault &amp; Signed Webhooks</span>
                  </p>
                  <p className="text-sm text-slate-600">
                    Meta access tokens and AI provider keys remain encrypted on the backend and are
                    never returned to the browser. Incoming webhooks are signature-verified.
                  </p>
                </div>
              </div>

              <div className="p-5 sm:p-6 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <CreditCard className="h-4 w-4 text-emerald-700 shrink-0" />
                    <span>Server-Verified Payoza Billing &amp; Audit Logs</span>
                  </p>
                  <p className="text-sm text-slate-600">
                    Plan upgrades settle through Payoza (USD Wallet) with 6-digit OTP verification,
                    idempotent activation, receipt records, and immutable audit logs.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Plans & Pricing */}
        <section id="pricing" className="bg-white border-t border-slate-200 py-12 sm:py-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8 sm:space-y-10">
            <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-5">
              <div className="max-w-2xl space-y-2.5">
                <h2 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
                  Simple, transparent workspace plans
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Start free and upgrade anytime without leaving Pingloom using your Payoza USD
                  balance—funded via bKash, Payoneer, or Skrill inside Payoza.
                </p>
              </div>

              <div className="inline-flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 shrink-0 self-start md:self-auto">
                <img
                  src={PAYOZA_LOGO_SRC}
                  alt="Payoza"
                  className="h-7 w-auto object-contain shrink-0"
                />
                <div className="text-xs leading-tight">
                  <p className="font-semibold text-slate-900">Pay with Payoza (USD Wallet)</p>
                  <p className="text-slate-500">bKash · Payoneer · Skrill</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {SUBSCRIPTION_PLANS.map((planId) => {
                const plan = PLAN_ENTITLEMENTS[planId];
                const isPopular = planId === 'pro';
                const isCurrentPlan = isSignedIn && activePlan === planId;
                const ctaHref = isSignedIn ? '/dashboard/settings/billing' : '/register';

                return (
                  <div
                    key={plan.id}
                    className={`rounded-xl border p-6 flex flex-col justify-between gap-6 ${
                      isPopular
                        ? 'border-emerald-600 bg-emerald-50/30 ring-1 ring-emerald-600/20'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-semibold text-slate-900">{plan.label}</h3>
                        {isCurrentPlan ? (
                          <span className="text-xs font-medium text-emerald-800">Active plan</span>
                        ) : isPopular ? (
                          <span className="text-xs font-medium text-emerald-800">Most popular</span>
                        ) : null}
                      </div>

                      <div className="flex items-baseline gap-1">
                        <span className="font-display text-3xl font-bold tracking-tight text-slate-900">
                          ${plan.priceUsd}
                        </span>
                        <span className="text-xs text-slate-500">USD / billing cycle</span>
                      </div>

                      <p className="text-sm text-slate-600 leading-relaxed">{plan.description}</p>

                      <ul className="space-y-2.5 text-sm text-slate-700 pt-2 border-t border-slate-200/80">
                        <li className="flex items-center gap-2">
                          <Check className="h-4 w-4 text-emerald-700 shrink-0" />
                          <span>
                            {formatLimit(plan.maxWhatsAppNumbers)} WhatsApp{' '}
                            {plan.maxWhatsAppNumbers === 1 ? 'number' : 'numbers'}
                          </span>
                        </li>
                        <li className="flex items-center gap-2">
                          <Check className="h-4 w-4 text-emerald-700 shrink-0" />
                          <span>{formatLimit(plan.maxAiBots)} AI bots</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <Check className="h-4 w-4 text-emerald-700 shrink-0" />
                          <span>{formatLimit(plan.maxKnowledgeBases)} knowledge bases</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <Check className="h-4 w-4 text-emerald-700 shrink-0" />
                          <span>{formatLimit(plan.maxTeamMembers)} team members</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <Check className="h-4 w-4 text-emerald-700 shrink-0" />
                          <span>{formatLimit(plan.maxContacts)} CRM contacts</span>
                        </li>
                      </ul>
                    </div>

                    <Link to={ctaHref} className="w-full">
                      <Button
                        variant={isPopular && !isCurrentPlan ? 'default' : 'outline'}
                        className="w-full justify-center"
                      >
                        {getPlanCtaLabel(plan.id, isSignedIn, isCurrentPlan)}
                      </Button>
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white border-t border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 text-center sm:text-left">
          <span>© 2027 Pingloom · Multi-Tenant WhatsApp Cloud API, AI Bots &amp; CRM</span>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <Link to="/privacy" className="hover:text-slate-900 transition-colors">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-slate-900 transition-colors">
              Terms of Service
            </Link>
            {isSignedIn ? (
              <>
                <Link to="/dashboard" className="hover:text-slate-900 transition-colors">
                  Dashboard
                </Link>
                <Link
                  to="/dashboard/settings/billing"
                  className="hover:text-slate-900 transition-colors"
                >
                  Billing
                </Link>
              </>
            ) : (
              <>
                <Link to="/login" className="hover:text-slate-900 transition-colors">
                  Sign in
                </Link>
                <Link to="/register" className="hover:text-slate-900 transition-colors">
                  Register
                </Link>
              </>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
