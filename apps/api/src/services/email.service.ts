import type { AppEnv } from '../config/env.ts';

export interface SendTeamInvitationEmailInput {
  toEmail: string;
  workspaceName: string;
  inviterName: string;
  role: string;
  inviteUrl: string;
  expiresAt: string;
}

export interface EmailSendResult {
  sent: boolean;
  status: 'sent' | 'not_configured' | 'failed';
  provider: 'resend' | 'none';
  messageId?: string;
  error?: string;
}

export interface TransactionalEmailService {
  isConfigured(): boolean;
  sendTeamInvitationEmail(input: SendTeamInvitationEmailInput): Promise<EmailSendResult>;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class ResendEmailService implements TransactionalEmailService {
  constructor(private readonly envConfig: Pick<AppEnv, 'RESEND_API_KEY' | 'EMAIL_FROM'>) {}

  isConfigured(): boolean {
    return Boolean(this.envConfig.RESEND_API_KEY?.trim() && this.envConfig.EMAIL_FROM?.trim());
  }

  async sendTeamInvitationEmail(input: SendTeamInvitationEmailInput): Promise<EmailSendResult> {
    if (!this.isConfigured()) {
      return {
        sent: false,
        status: 'not_configured',
        provider: 'none',
      };
    }

    const safeWorkspace = escapeHtml(input.workspaceName);
    const safeInviter = escapeHtml(input.inviterName);
    const safeRole = escapeHtml(input.role);
    const safeUrl = escapeHtml(input.inviteUrl);
    const safeExpiry = escapeHtml(new Date(input.expiresAt).toUTCString());

    const subject = `${input.inviterName} invited you to join ${input.workspaceName} on Pingloom`;
    const text = [
      `You have been invited to join ${input.workspaceName} on Pingloom as ${input.role}.`,
      `Invited by: ${input.inviterName}`,
      '',
      `Accept your invitation here:`,
      input.inviteUrl,
      '',
      `This invitation expires on ${new Date(input.expiresAt).toUTCString()}.`,
      'Sign in or register using this exact email address to accept.',
    ].join('\n');

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px;">
        <h2 style="margin: 0 0 12px; font-size: 20px; color: #0f172a;">Workspace Invitation</h2>
        <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #334155;">
          <strong>${safeInviter}</strong> has invited you to join the <strong>${safeWorkspace}</strong> workspace on Pingloom with the role of <strong style="text-transform: capitalize;">${safeRole}</strong>.
        </p>
        <p style="margin: 24px 0;">
          <a href="${safeUrl}" style="display: inline-block; padding: 12px 20px; background-color: #047857; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; border-radius: 8px;">
            Accept Invitation
          </a>
        </p>
        <p style="margin: 0 0 8px; font-size: 12px; color: #64748b;">
          Sign in or register using this email address. This invitation expires on ${safeExpiry}.
        </p>
        <p style="margin: 0; font-size: 12px; color: #64748b; word-break: break-all;">
          If the button does not open, copy this link: ${safeUrl}
        </p>
      </div>
    `.trim();

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.envConfig.RESEND_API_KEY.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.envConfig.EMAIL_FROM.trim(),
          to: [input.toEmail],
          subject,
          text,
          html,
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        return {
          sent: false,
          status: 'failed',
          provider: 'resend',
          error: `Email delivery failed (${response.status})${body ? `: ${body.slice(0, 180)}` : ''}`,
        };
      }

      const data = (await response.json().catch(() => ({}))) as { id?: string };
      return {
        sent: true,
        status: 'sent',
        provider: 'resend',
        messageId: data.id,
      };
    } catch (error) {
      return {
        sent: false,
        status: 'failed',
        provider: 'resend',
        error: error instanceof Error ? error.message : 'Email delivery error',
      };
    }
  }
}
