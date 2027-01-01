import { ArrowLeft, FileText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BrandLogo } from '../../components/BrandLogo.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';

export function TermsOfServicePage() {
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
            <FileText className="h-4 w-4" />
            <span>Legal &amp; Compliance</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Terms of Service
          </h1>
          <p className="text-sm text-slate-500">Last updated: January 1, 2027</p>
        </div>

        <article className="rounded-xl border border-slate-200 bg-white p-5 sm:p-8 space-y-6 text-sm text-slate-700 leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">1. Acceptance of Terms</h2>
            <p>
              By creating an account or accessing Pingloom, you agree to these Terms of Service and
              our Privacy Policy. If you use Pingloom on behalf of a business or organization, you
              represent that you are authorized to bind that entity to these terms.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">
              2. WhatsApp Business &amp; Meta Policy Compliance
            </h2>
            <p>
              You are responsible for obtaining valid customer opt-in consent before messaging users
              on WhatsApp and complying with Meta WhatsApp Business Messaging Policies, including
              24-hour customer service window rules and approved message templates. Spam, phishing,
              prohibited content, or abusive messaging may result in immediate workspace suspension
              or termination.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">
              3. Accounts, Security &amp; Team Roles
            </h2>
            <p>
              Workspace owners are responsible for verifying their email address, managing team
              invitations and role permissions (Owner, Admin, Manager, Agent, Viewer), and securing
              account credentials—whether using email/password or Google Sign-In. You must notify
              the platform administrator promptly if you suspect unauthorized workspace access.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">
              4. AI Bots, Knowledge Bases &amp; CRM Data
            </h2>
            <p>
              You retain ownership of all Knowledge Base documents, URLs, bot instructions, and CRM
              contact data added to your workspace, and you confirm you have the right to process
              and import that data. Because AI-generated replies may occasionally be inaccurate or
              incomplete, you should configure clear system guidelines, test your AI bots thoroughly,
              and use Shared Inbox human handover before relying on responses for live customer
              commitments.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">
              5. Workspace Plans &amp; Payoza (USD Wallet) Billing
            </h2>
            <p>
              Pingloom offers three workspace tiers with defined usage limits:{' '}
              <span className="font-medium text-slate-900">Free ($0.00 USD)</span>,{' '}
              <span className="font-medium text-slate-900">Pro ($25.00 USD)</span>, and{' '}
              <span className="font-medium text-slate-900">Enterprise ($99.00 USD)</span>. Paid
              upgrades are settled exclusively through{' '}
              <span className="font-medium text-slate-900">Payoza (USD Wallet)</span> (funded via
              bKash, Payoneer, or Skrill inside Payoza) using a 1-minute, 6-digit OTP verification
              code.
            </p>
            <p>
              Plans activate only after the server confirms a settled payment response or signed
              Payoza webhook. Failed, expired, locked, or insufficient-balance OTP requests do not
              activate or upgrade a workspace. Payment receipts and transaction IDs are recorded in
              your workspace Billing history for reference.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">
              6. Service Availability, Quotas &amp; Suspension
            </h2>
            <p>
              Workspace quotas for WhatsApp numbers, AI bots, Knowledge Bases, team members, and CRM
              contacts follow your active subscription plan. Pingloom may perform maintenance or
              suspend accounts or workspaces that violate these terms, abuse API quotas, attempt to
              bypass tenant isolation, or create security risks for other tenants.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">7. Changes to These Terms</h2>
            <p>
              We may update these Terms of Service as Pingloom features, pricing, or compliance
              obligations evolve. The revised date at the top of this page reflects the latest
              version, and continued use of Pingloom after publication constitutes acceptance of the
              updated terms.
            </p>
          </section>
        </article>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <Link to="/privacy" className="font-medium text-emerald-700 hover:text-emerald-800">
            Read Privacy Policy
          </Link>
          <span>© 2027 Pingloom Platform</span>
        </div>
      </main>
    </div>
  );
}
