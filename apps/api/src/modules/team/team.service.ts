import crypto from 'node:crypto';
import type {
  AgentNotificationRecord,
  AgentNotificationPreferenceRecord,
  AgentPresenceRecord,
  AgentPresenceStatus,
  TeamRole,
  TenantInvitationRecord,
} from '../../../../../packages/shared/src/index.ts';
import { env } from '../../config/env.ts';
import type { DataStore } from '../../services/datastore.interface.ts';
import type { EmailSendResult, TransactionalEmailService } from '../../services/email.service.ts';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../utils/errors.ts';

export interface TeamActorContext {
  actorId: string;
  actorName: string;
  role: TeamRole;
  token?: string;
  baseUrl?: string;
}

function buildInviteUrl(rawToken: string, origin?: string): string {
  const base =
    origin?.replace(/\/+$/, '') ||
    env.APP_URL?.replace(/\/+$/, '') ||
    env.WEB_URL?.replace(/\/+$/, '') ||
    'http://localhost:3000';
  return `${base}/auth/accept-invite?token=${rawToken}`;
}

export class TeamService {
  constructor(
    private readonly store: DataStore,
    private readonly emailService?: TransactionalEmailService,
  ) {}

  async listTeamMembers(tenantId: string, token?: string) {
    const paginated = await this.store.listTenantMembers(tenantId, 1, 100, token);
    return paginated.items;
  }

  async createInvitation(
    tenantId: string,
    input: { email: string; role: TeamRole },
    actor: TeamActorContext,
  ): Promise<{
    invitation: TenantInvitationRecord;
    devInviteUrl?: string;
    emailSent: boolean;
    emailStatus: EmailSendResult['status'];
  }> {
    if (!['owner', 'admin'].includes(actor.role)) {
      throw new ForbiddenError('Only workspace owners and admins can invite team members', 'INSUFFICIENT_PERMISSIONS');
    }

    const email = input.email.trim().toLowerCase();
    const role = input.role;

    if (role === 'owner' && actor.role !== 'owner') {
      throw new ForbiddenError('Only an owner can invite another owner', 'OWNER_PRIVILEGE_REQUIRED');
    }

    const existingMembers = await this.listTeamMembers(tenantId, actor.token);
    if (existingMembers.some((m) => m.email.toLowerCase() === email)) {
      throw new ConflictError('A team member with this email already exists in the workspace.', 'DUPLICATE_MEMBER_EMAIL');
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const invitationId = `inv_${crypto.randomBytes(8).toString('hex')}`;
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();

    const devInviteUrl = buildInviteUrl(rawToken, actor.baseUrl);

    const record: TenantInvitationRecord = {
      id: invitationId,
      tenantId,
      email,
      role,
      tokenHash,
      status: 'pending',
      expiresAt,
      invitedBy: actor.actorId,
      devInviteUrl,
      createdAt: now,
      updatedAt: now,
    };

    await this.store.createTenantInvitation(tenantId, record, actor.token);

    let emailResult: EmailSendResult = {
      sent: false,
      status: 'not_configured',
      provider: 'none',
    };
    if (this.emailService?.isConfigured()) {
      const tenant = await this.store.getTenantById(tenantId, actor.token).catch(() => null);
      emailResult = await this.emailService.sendTeamInvitationEmail({
        toEmail: email,
        workspaceName: tenant?.name || tenant?.businessName || 'Pingloom Workspace',
        inviterName: actor.actorName,
        role,
        inviteUrl: devInviteUrl,
        expiresAt,
      });
    }

    await this.store.recordActivityEvent(
      tenantId,
      actor.actorId,
      'team_invitation_created',
      emailResult.sent
        ? `Emailed team invitation to ${email} as ${role}`
        : `Created team invitation link for ${email} as ${role}`,
      actor.token,
    );

    return {
      invitation: record,
      devInviteUrl,
      emailSent: emailResult.sent,
      emailStatus: emailResult.status,
    };
  }

  async listInvitations(tenantId: string, token?: string): Promise<TenantInvitationRecord[]> {
    return this.store.listTenantInvitations(tenantId, token);
  }

  async resendInvitation(tenantId: string, invitationId: string, actor: TeamActorContext) {
    if (!['owner', 'admin'].includes(actor.role)) {
      throw new ForbiddenError('Only workspace owners and admins can resend invitations', 'INSUFFICIENT_PERMISSIONS');
    }
    const invitation = await this.store.getTenantInvitationById(tenantId, invitationId, actor.token);
    if (!invitation || invitation.tenantId !== tenantId) {
      throw new NotFoundError('Invitation not found');
    }
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
    const devInviteUrl = buildInviteUrl(rawToken, actor.baseUrl);

    const updated = await this.store.updateTenantInvitation(
      tenantId,
      invitationId,
      { tokenHash, expiresAt, status: 'pending', devInviteUrl },
      actor.token,
    );

    let emailResult: EmailSendResult = {
      sent: false,
      status: 'not_configured',
      provider: 'none',
    };
    if (this.emailService?.isConfigured()) {
      const tenant = await this.store.getTenantById(tenantId, actor.token).catch(() => null);
      emailResult = await this.emailService.sendTeamInvitationEmail({
        toEmail: updated.email,
        workspaceName: tenant?.name || tenant?.businessName || 'Pingloom Workspace',
        inviterName: actor.actorName,
        role: updated.role,
        inviteUrl: devInviteUrl,
        expiresAt,
      });
    }

    return {
      invitation: updated,
      devInviteUrl,
      emailSent: emailResult.sent,
      emailStatus: emailResult.status,
    };
  }

  async revokeInvitation(tenantId: string, invitationId: string, actor: TeamActorContext) {
    if (!['owner', 'admin'].includes(actor.role)) {
      throw new ForbiddenError('Only workspace owners and admins can revoke invitations', 'INSUFFICIENT_PERMISSIONS');
    }
    const invitation = await this.store.getTenantInvitationById(tenantId, invitationId, actor.token);
    if (!invitation || invitation.tenantId !== tenantId) {
      throw new NotFoundError('Invitation not found');
    }
    return this.store.updateTenantInvitation(tenantId, invitationId, { status: 'revoked' }, actor.token);
  }

  async acceptInvitation(
    token: string,
    user: { uid: string; email: string; fullName: string; rawToken: string },
  ) {
    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');
    const invitation = await this.store.findTenantInvitationByHash(tokenHash, user.rawToken);
    if (!invitation || invitation.status !== 'pending') {
      throw new ValidationError('Invitation token is invalid, expired, or has already been used.');
    }
    if (new Date(invitation.expiresAt).getTime() < Date.now()) {
      throw new ValidationError('Invitation token has expired.');
    }
    if (invitation.email.toLowerCase() !== user.email.toLowerCase()) {
      throw new ForbiddenError('This invitation belongs to a different email address.', 'EMAIL_MISMATCH');
    }

    const membership = await this.store.createOrActivateTenantMembership(
      invitation.tenantId,
      {
        userId: user.uid,
        email: user.email,
        fullName: user.fullName,
        role: invitation.role,
        invitationStatus: 'active',
        invitationId: invitation.id,
      },
      user.rawToken,
    );

    await this.store.updateTenantInvitation(
      invitation.tenantId,
      invitation.id,
      { status: 'accepted' },
      user.rawToken,
    );

    await this.store.recordActivityEvent(
      invitation.tenantId,
      user.uid,
      'team_invitation_accepted',
      `${user.fullName} accepted team invitation as ${invitation.role}`,
      user.rawToken,
    );

    return membership;
  }

  async updateMemberRole(
    tenantId: string,
    memberId: string,
    newRole: TeamRole,
    actor: TeamActorContext,
  ) {
    if (!['owner', 'admin'].includes(actor.role)) {
      throw new ForbiddenError('Only owners and admins can change member roles', 'INSUFFICIENT_PERMISSIONS');
    }
    const targetMember = await this.store.getTenantMembership(tenantId, memberId, actor.token);
    if (!targetMember || targetMember.tenantId !== tenantId) {
      throw new NotFoundError('Team member not found');
    }
    if (targetMember.role === 'owner' && actor.role !== 'owner') {
      throw new ForbiddenError('Only an owner can modify an owner role', 'OWNER_PRIVILEGE_REQUIRED');
    }
    if (targetMember.userId === actor.actorId && newRole !== targetMember.role) {
      throw new ForbiddenError('You cannot modify your own role', 'SELF_ROLE_MODIFICATION_FORBIDDEN');
    }

    const updated = await this.store.updateTenantMemberRole(tenantId, memberId, newRole, actor.token);
    return updated;
  }

  async updateMemberStatus(
    tenantId: string,
    memberId: string,
    status: 'active' | 'suspended',
    actor: TeamActorContext,
  ) {
    if (!['owner', 'admin'].includes(actor.role)) {
      throw new ForbiddenError('Only owners and admins can suspend or activate team members', 'INSUFFICIENT_PERMISSIONS');
    }
    const targetMember = await this.store.getTenantMembership(tenantId, memberId, actor.token);
    if (!targetMember || targetMember.tenantId !== tenantId) {
      throw new NotFoundError('Team member not found');
    }
    if (targetMember.role === 'owner') {
      throw new ForbiddenError('Cannot suspend a workspace owner', 'OWNER_PROTECTION');
    }
    return this.store.updateTenantMemberStatus(tenantId, memberId, status, actor.token);
  }

  async removeMember(tenantId: string, memberId: string, actor: TeamActorContext) {
    if (!['owner', 'admin'].includes(actor.role)) {
      throw new ForbiddenError('Only owners and admins can remove team members', 'INSUFFICIENT_PERMISSIONS');
    }
    const targetMember = await this.store.getTenantMembership(tenantId, memberId, actor.token);
    if (!targetMember || targetMember.tenantId !== tenantId) {
      throw new NotFoundError('Team member not found');
    }
    if (targetMember.role === 'owner') {
      throw new ForbiddenError('Cannot remove a workspace owner', 'OWNER_PROTECTION');
    }
    if (targetMember.userId === actor.actorId) {
      throw new ForbiddenError('You cannot remove yourself from the workspace', 'SELF_REMOVAL_FORBIDDEN');
    }
    await this.store.removeTenantMember(tenantId, memberId, actor.token);
    return { deleted: true };
  }

  async updatePresence(tenantId: string, userId: string, status: AgentPresenceStatus, token?: string): Promise<AgentPresenceRecord> {
    return this.store.upsertAgentPresence(tenantId, userId, status, token);
  }

  async getPresence(tenantId: string, token?: string): Promise<AgentPresenceRecord[]> {
    return this.store.listAgentPresence(tenantId, token);
  }

  async listNotifications(tenantId: string, userId: string, token?: string): Promise<AgentNotificationRecord[]> {
    return this.store.listAgentNotifications(tenantId, userId, token);
  }

  async markNotificationRead(tenantId: string, userId: string, notificationId: string, token?: string) {
    return this.store.markAgentNotificationRead(tenantId, userId, notificationId, token);
  }

  async markAllNotificationsRead(tenantId: string, userId: string, token?: string) {
    return this.store.markAllAgentNotificationsRead(tenantId, userId, token);
  }

  async getAgentNotificationPreferences(
    tenantId: string,
    userId: string,
    token?: string,
  ): Promise<AgentNotificationPreferenceRecord> {
    return this.store.getAgentNotificationPreferences(tenantId, userId, token);
  }

  async updateAgentNotificationPreferences(
    tenantId: string,
    userId: string,
    patch: Partial<Pick<AgentNotificationPreferenceRecord, 'emailAlerts' | 'inAppAlerts' | 'mentionAlerts' | 'assignmentAlerts'>>,
    token?: string,
  ): Promise<AgentNotificationPreferenceRecord> {
    return this.store.upsertAgentNotificationPreferences(tenantId, userId, patch, token);
  }
}
