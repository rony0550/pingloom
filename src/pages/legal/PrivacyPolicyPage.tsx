import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BrandLogo } from '../../components/BrandLogo.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';

export function PrivacyPolicyPage() {
  const { authUser, authReady } = useAuth();
  const isSignedIn = authReady && Boolean(authUser);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/" aria-label="Pingloom home" className="shrink-0">
            <BrandLogo size="md" />
          </Link>
          <div className="flex items-center gap-4 text-sm font-medium">
            {isSignedIn && (
              <Link to="/dashboard" className="text-emerald-700 hover:text-emerald-800 whitespace-nowrap">
                Dashboard
              </Link>
            )}
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to home</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6 sm:space-y-8">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-800">
            <ShieldCheck className="h-4 w-4" />
            <span>Legal &amp; Compliance</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Privacy Policy
          </h1>
          <p className="text-sm text-slate-500">Last updated: January 1, 2027</p>
        </div>

        <article className="rounded-xl border border-slate-200 bg-white p-5 sm:p-8 space-y-6 text-sm text-slate-700 leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">1. Information We Collect</h2>
            <p>
              Pingloom collects information you provide directly when creating a workspace with
              email/password or Google Sign-In, connecting WhatsApp Business accounts through Meta
              Embedded Signup v4, configuring AI bots, uploading Knowledge Base documents or website
              URLs, managing CRM contacts (tags, custom fields, pipeline stages, segments), and
              inviting team members. This includes your name, email address, verification status,
              workspace details, message records processed on behalf of your business, and billing
              order metadata.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">
              2. How We Use Information &amp; WhatsApp Data
            </h2>
            <p>
              We process data strictly to operate the multi-tenant Pingloom platform you
              configure—including inbound and outbound Meta WhatsApp Cloud API messaging, 24-hour
              service window tracking, AI-assisted replies grounded on your Knowledge Base (RAG),
              CRM contact organization, multi-agent Shared Inbox routing, analytics, and team
              notifications. Customer Meta access tokens and AI provider credentials are encrypted
              using AES-256-GCM before storage and are never exposed to the browser.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">
              3. Billing &amp; Payoza (USD Wallet) Processing
            </h2>
            <p>
              Paid workspace plans (Pro and Enterprise) are processed solely through{' '}
              <span className="font-medium text-slate-900">Payoza (USD Wallet)</span> via one-time
              6-digit OTP verification inside Payoza. Pingloom does not collect, store, or process
              credit/debit card numbers, bank credentials, or bKash/Payoneer/Skrill login details.
              To activate plans and maintain invoices, we store only non-sensitive checkout metadata:
              your billing email, plan tier, USD amount, Payoza request/payment/transaction IDs,
              receipt number, and order settlement status.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">
              4. Multi-Tenant Data Isolation &amp; Admin Governance
            </h2>
            <p>
              Every business workspace is logically isolated through server-verified Supabase ID
              token authentication, active tenant membership authorization, and Firestore security
              rules. Workspace members can access only the data permitted by their assigned role
              (Owner, Admin, Manager, Agent, or Viewer) inside their own workspace. Platform Super
              Administrators may review workspace status, plan assignments, and immutable audit logs
              strictly for platform governance, support, and abuse prevention.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">5. Third-Party Processors</h2>
            <p>
              Depending on the features you enable, relevant data may be processed by:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-700">
              <li>
                <span className="font-medium text-slate-900">Meta WhatsApp Cloud API</span> for
                Embedded Signup onboarding, webhooks, and message delivery.
              </li>
              <li>
                <span className="font-medium text-slate-900">AI Model Providers</span> (Gemini,
                OpenAI, Anthropic, or OpenRouter) when AI bots process prompts and Knowledge Base
                context you configure.
              </li>
              <li>
                <span className="font-medium text-slate-900">Supabase</span> for
                Authentication (email/password and Google Sign-In) and Cloud Firestore storage.
              </li>
              <li>
                <span className="font-medium text-slate-900">Payoza</span> for USD Wallet checkout,
                OTP verification, settlement webhooks, and payment receipts.
              </li>
              <li>
                <span className="font-medium text-slate-900">Resend</span> for transactional email
                invitations sent to your team members.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">
              6. Data Retention &amp; Deletion Requests
            </h2>
            <p>
              Workspace owners and authorized admins can update or delete contacts, Knowledge Base
              sources, AI bots, team memberships, and connected WhatsApp accounts directly from the
              dashboard at any time. To request full account or WhatsApp data deletion in line with
              Meta Platform requirements, remove the connected account in your workspace settings or
              contact your platform administrator using the business support contact shown in your
              workspace settings.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">7. Security Practices</h2>
            <p>
              We enforce HTTPS transport, verified authentication tokens, role-based access control,
              AES-256-GCM encryption for stored secrets, SSRF protections on Knowledge Base URL
              imports, HMAC-signed webhook verification (Meta and Payoza), idempotent server-side
              plan activation, and immutable platform audit logging. No online service can guarantee
              absolute security, so we recommend using strong passwords, verifying your email, and
              reviewing team roles regularly.
            </p>
          </section>
        </article>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <Link to="/terms" className="font-medium text-emerald-700 hover:text-emerald-800">
            Read Terms of Service
          </Link>
          <span>© 2027 Pingloom Platform</span>
        </div>
      </main>
    </div>
  );
}
