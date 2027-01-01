import type {
  AgentNotification,
  AgentNotificationPreference,
  AgentPresence,
  ConversationAssignment,
  ConversationAssignmentHistory,
  ConversationHandover,
  ConversationInternalNote,
  InvitationStatus,
  NotificationCategory,
  Prisma,
  TenantInvitation,
  TenantMember,
} from '@prisma/client';
import type {
  AgentNotificationPreferenceRecord,
  AgentNotificationRecord,
  AgentPresenceRecord,
  AgentPresenceStatus,
  ConversationAssignmentHistoryRecord,
  ConversationAssignmentRecord,
  ConversationHandoverRecord,
  ConversationInternalNoteRecord,
  TeamAnalyticsSummary,
  TeamRole,
  TenantInvitationRecord,
  TenantMembership,
} from '../../../../../packages/shared/src/index.ts';
import { NotFoundError } from '../../utils/errors.ts';
import { AutomationsModule } from './automations.ts';

function isoOf(value: Date | null | undefined): string {
  return value instanceof Date ? value.toISOString() : '';
}

function nullableIsoOf(value: Date | null | undefined): string | null {
  return value instanceof Date ? value.toISOString() : null;
}

function mapTenantInvitationRow(
  invitation: TenantInvitation,
  devInviteUrl: string | null,
): TenantInvitationRecord {
  return {
    id: invitation.id,
    tenantId: invitation.tenantId,
    email: invitation.email,
    role: invitation.role,
    tokenHash: invitation.tokenHash,
    status: invitation.status,
    expiresAt: isoOf(invitation.expiresAt),
    invitedBy: invitation.invitedBy,
    devInviteUrl,
    createdAt: isoOf(invitation.createdAt),
    updatedAt: isoOf(invitation.updatedAt),
  };
}

function mapTenantMemberRow(member: TenantMember): TenantMembership {
  return {
    id: member.id,
    tenantId: member.tenantId,
    userId: member.userId,
    role: member.role,
    email: member.email,
    fullName: member.fullName,
    invitationStatus: member.invitationStatus,
    ...(member.invitationId ? { invitationId: member.invitationId } : {}),
    joinedAt: isoOf(member.joinedAt),
    createdAt: isoOf(member.createdAt),
  };
}

function mapConversationAssignmentRow(
  assignment: ConversationAssignment,
): ConversationAssignmentRecord {
  return {
    id: assignment.id,
    tenantId: assignment.tenantId,
    conversationId: assignment.conversationId,
    agentId: assignment.agentId,
    agentName: assignment.agentName ?? null,
    assignedBy: assignment.assignedBy,
    assignmentMode: assignment.assignmentMode,
    assignedAt: isoOf(assignment.assignedAt),
  };
}

function mapAssignmentHistoryRow(
  history: ConversationAssignmentHistory,
): ConversationAssignmentHistoryRecord {
  return {
    id: history.id,
    tenantId: history.tenantId,
    conversationId: history.conversationId,
    previousAgentId: history.previousAgentId ?? null,
    newAgentId: history.newAgentId ?? null,
    changedBy: history.changedBy,
    reason: history.reason ?? null,
    createdAt: isoOf(history.createdAt),
  };
}

function mapInternalNoteRow(note: ConversationInternalNote): ConversationInternalNoteRecord {
  return {
    id: note.id,
    tenantId: note.tenantId,
    conversationId: note.conversationId,
    authorId: note.authorId,
    authorName: note.authorName,
    content: note.content,
    mentions: note.mentions,
    createdAt: isoOf(note.createdAt),
    updatedAt: isoOf(note.updatedAt),
  };
}

function mapConversationHandoverRow(
  handover: ConversationHandover,
): ConversationHandoverRecord {
  return {
    id: handover.id,
    tenantId: handover.tenantId,
    conversationId: handover.conversationId,
    action: handover.action,
    actorId: handover.actorId,
    actorName: handover.actorName,
    reason: handover.reason ?? null,
    createdAt: isoOf(handover.createdAt),
  };
}

function mapAgentPresenceRow(presence: AgentPresence): AgentPresenceRecord {
  return {
    userId: presence.userId,
    tenantId: presence.tenantId,
    status: presence.status,
    lastHeartbeatAt: isoOf(presence.lastHeartbeatAt),
    assignedCount: presence.assignedCount,
    openCount: presence.openCount,
    updatedAt: isoOf(presence.updatedAt),
  };
}

function mapAgentNotificationRow(notification: AgentNotification): AgentNotificationRecord {
  return {
    id: notification.id,
    tenantId: notification.tenantId,
    userId: notification.userId,
    title: notification.title,
    message: notification.message,
    category: notification.category,
    referenceId: notification.referenceId ?? null,
    read: notification.read,
    createdAt: isoOf(notification.createdAt),
  };
}

function mapAgentNotificationPreferenceRow(
  preference: AgentNotificationPreference,
): AgentNotificationPreferenceRecord {
  return {
    userId: preference.userId,
    tenantId: preference.tenantId,
    emailAlerts: preference.emailAlerts,
    inAppAlerts: preference.inAppAlerts,
    mentionAlerts: preference.mentionAlerts,
    assignmentAlerts: preference.assignmentAlerts,
    updatedAt: isoOf(preference.updatedAt),
  };
}

/**
 * Team management, shared-inbox collaboration and team analytics persistence
 * backed by Prisma.
 *
 * Ported from the Firestore REST implementation; authentication and tenant
 * isolation now happen in Express middleware, so the legacy `token` parameter
 * is kept only for interface compatibility and is intentionally unused.
 */
export class TeamModule extends AutomationsModule {
  async createTenantInvitation(
    tenantId: string,
    record: TenantInvitationRecord,
    token?: string,
  ): Promise<TenantInvitationRecord> {
    void token;
    const normalizedEmail = record.email.trim().toLowerCase();

    const created = await this.prisma.tenantInvitation.create({
      data: {
        id: record.id,
        tenantId,
        email: normalizedEmail,
        role: record.role,
        tokenHash: record.tokenHash,
        status: record.status,
        expiresAt: this.parseDate(record.expiresAt) ?? new Date(),
        invitedBy: record.invitedBy,
      },
    });

    return mapTenantInvitationRow(created, record.devInviteUrl ?? null);
  }

  async listTenantInvitations(
    tenantId: string,
    token?: string,
  ): Promise<TenantInvitationRecord[]> {
    void token;
    const invitations = await this.prisma.tenantInvitation.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
    return invitations.map((invitation) => mapTenantInvitationRow(invitation, null));
  }

  async getTenantInvitationById(
    tenantId: string,
    invitationId: string,
    token?: string,
  ): Promise<TenantInvitationRecord | null> {
    void token;
    const invitation = await this.prisma.tenantInvitation.findFirst({
      where: { id: invitationId, tenantId },
    });
    if (!invitation) return null;
    return mapTenantInvitationRow(invitation, null);
  }

  async findTenantInvitationByHash(
    tokenHash: string,
    token?: string,
  ): Promise<TenantInvitationRecord | null> {
    void token;
    const invitation = await this.prisma.tenantInvitation.findUnique({
      where: { tokenHash },
    });
    if (!invitation) return null;
    if (invitation.status === 'expired') return null;
    if (invitation.expiresAt.getTime() < Date.now()) return null;
    return mapTenantInvitationRow(invitation, null);
  }

  async updateTenantInvitation(
    tenantId: string,
    invitationId: string,
    patch: Partial<TenantInvitationRecord>,
    token?: string,
  ): Promise<TenantInvitationRecord> {
    void token;
    const existing = await this.getTenantInvitationById(tenantId, invitationId);
    if (!existing) throw new NotFoundError('Invitation not found');

    const data: Prisma.TenantInvitationUncheckedUpdateInput = {};
    if (patch.status !== undefined) data.status = patch.status;
    if (patch.role !== undefined) data.role = patch.role;
    if (patch.tokenHash !== undefined) data.tokenHash = patch.tokenHash;
    if (patch.expiresAt !== undefined) {
      const expiresAt = this.parseDate(patch.expiresAt);
      if (expiresAt) data.expiresAt = expiresAt;
    }

    const updated =
      Object.keys(data).length > 0
        ? await this.prisma.tenantInvitation.update({
            where: { id: invitationId },
            data,
          })
        : await this.prisma.tenantInvitation.findFirstOrThrow({
            where: { id: invitationId, tenantId },
          });

    return mapTenantInvitationRow(updated, patch.devInviteUrl ?? existing.devInviteUrl ?? null);
  }

  async createOrActivateTenantMembership(
    tenantId: string,
    input: {
      userId: string;
      email: string;
      fullName: string;
      role: TeamRole;
      invitationStatus: string;
      invitationId?: string;
    },
    token?: string,
  ): Promise<TenantMembership> {
    void token;
    const fullName = input.fullName.slice(0, 120);
    const invitationStatus = input.invitationStatus as InvitationStatus;

    const member = await this.prisma.tenantMember.upsert({
      where: { tenantId_userId: { tenantId, userId: input.userId } },
      update: {
        role: input.role,
        email: input.email,
        fullName,
        invitationStatus,
        ...(input.invitationId ? { invitationId: input.invitationId } : {}),
      },
      create: {
        id: input.userId,
        tenantId,
        userId: input.userId,
        role: input.role,
        email: input.email,
        fullName,
        invitationStatus,
        invitationId: input.invitationId ?? null,
      },
    });

    return mapTenantMemberRow(member);
  }

  async updateTenantMemberRole(
    tenantId: string,
    memberId: string,
    role: TeamRole,
    token?: string,
  ): Promise<TenantMembership> {
    void token;
    try {
      const updated = await this.prisma.tenantMember.update({
        where: { tenantId_userId: { tenantId, userId: memberId } },
        data: { role },
      });
      return mapTenantMemberRow(updated);
    } catch (error) {
      if ((error as { code?: string } | null)?.code === 'P2025') {
        throw new NotFoundError('Team member not found');
      }
      throw error;
    }
  }

  async updateTenantMemberStatus(
    tenantId: string,
    memberId: string,
    status: 'active' | 'suspended',
    token?: string,
  ): Promise<TenantMembership> {
    void token;
    const invitationStatus: InvitationStatus = status === 'active' ? 'active' : 'revoked';
    try {
      const updated = await this.prisma.tenantMember.update({
        where: { tenantId_userId: { tenantId, userId: memberId } },
        data: { invitationStatus },
      });
      return mapTenantMemberRow(updated);
    } catch (error) {
      if ((error as { code?: string } | null)?.code === 'P2025') {
        throw new NotFoundError('Team member not found');
      }
      throw error;
    }
  }

  async removeTenantMember(tenantId: string, memberId: string, token?: string): Promise<void> {
    void token;
    await this.prisma.tenantMember.deleteMany({
      where: { tenantId, userId: memberId },
    });
  }

  async upsertConversationAssignment(
    tenantId: string,
    input: {
      conversationId: string;
      agentId: string | null;
      agentName: string | null;
      assignedBy: string;
      assignmentMode: 'manual' | 'round_robin' | 'least_active';
    },
    token?: string,
  ): Promise<ConversationAssignmentRecord | null> {
    void token;
    const [conversation, existingAssignment] = await Promise.all([
      this.prisma.conversation.findFirst({
        where: { id: input.conversationId, tenantId },
      }),
      this.prisma.conversationAssignment.findUnique({
        where: { conversationId: input.conversationId },
      }),
    ]);

    const previousAgentId =
      existingAssignment?.agentId ?? conversation?.assignedAgentId ?? null;

    await this.prisma.conversationAssignmentHistory.create({
      data: {
        id: this.randomId('ash'),
        tenantId,
        conversationId: input.conversationId,
        previousAgentId,
        newAgentId: input.agentId,
        changedBy: input.assignedBy,
        reason: input.agentId
          ? `Assigned via ${input.assignmentMode.replace(/_/g, ' ')}`
          : 'Unassigned conversation',
      },
    });

    let assignmentRecord: ConversationAssignmentRecord | null = null;

    if (input.agentId) {
      const saved = await this.prisma.conversationAssignment.upsert({
        where: { conversationId: input.conversationId },
        update: {
          tenantId,
          agentId: input.agentId,
          agentName: input.agentName,
          assignedBy: input.assignedBy,
          assignmentMode: input.assignmentMode,
          assignedAt: new Date(),
        },
        create: {
          id: input.conversationId,
          tenantId,
          conversationId: input.conversationId,
          agentId: input.agentId,
          agentName: input.agentName,
          assignedBy: input.assignedBy,
          assignmentMode: input.assignmentMode,
          assignedAt: new Date(),
        },
      });
      assignmentRecord = mapConversationAssignmentRow(saved);
    } else {
      await this.prisma.conversationAssignment.deleteMany({
        where: { tenantId, conversationId: input.conversationId },
      });
    }

    if (conversation) {
      await this.prisma.conversation
        .update({
          where: { id: input.conversationId },
          data: {
            assignedAgentId: input.agentId,
            assignedAgentName: input.agentId ? input.agentName : null,
          },
        })
        .catch(() => {});
    }

    return assignmentRecord;
  }

  async listConversationAssignmentHistory(
    tenantId: string,
    conversationId: string,
    token?: string,
  ): Promise<ConversationAssignmentHistoryRecord[]> {
    void token;
    const history = await this.prisma.conversationAssignmentHistory.findMany({
      where: { tenantId, conversationId },
      orderBy: { createdAt: 'desc' },
    });
    return history.map(mapAssignmentHistoryRow);
  }

  async createInternalNote(
    tenantId: string,
    input: {
      conversationId: string;
      authorId: string;
      authorName: string;
      content: string;
      mentions: string[];
    },
    token?: string,
  ): Promise<ConversationInternalNoteRecord> {
    void token;
    const note = await this.prisma.conversationInternalNote.create({
      data: {
        id: this.randomId('nte'),
        tenantId,
        conversationId: input.conversationId,
        authorId: input.authorId,
        authorName: input.authorName.slice(0, 120),
        content: input.content.slice(0, 2000),
        mentions: this.uniqueStrings(input.mentions, 10),
      },
    });
    return mapInternalNoteRow(note);
  }

  async listInternalNotes(
    tenantId: string,
    conversationId: string,
    token?: string,
  ): Promise<ConversationInternalNoteRecord[]> {
    void token;
    const notes = await this.prisma.conversationInternalNote.findMany({
      where: { tenantId, conversationId },
      orderBy: { createdAt: 'desc' },
    });
    return notes.map(mapInternalNoteRow);
  }

  async getInternalNoteById(
    tenantId: string,
    noteId: string,
    token?: string,
  ): Promise<ConversationInternalNoteRecord | null> {
    void token;
    const note = await this.prisma.conversationInternalNote.findFirst({
      where: { id: noteId, tenantId },
    });
    if (!note) return null;
    return mapInternalNoteRow(note);
  }

  async updateInternalNote(
    tenantId: string,
    noteId: string,
    content: string,
    token?: string,
  ): Promise<ConversationInternalNoteRecord> {
    void token;
    const existing = await this.prisma.conversationInternalNote.findFirst({
      where: { id: noteId, tenantId },
    });
    if (!existing) throw new NotFoundError('Note not found');

    const updated = await this.prisma.conversationInternalNote.update({
      where: { id: noteId },
      data: { content: content.slice(0, 2000) },
    });
    return mapInternalNoteRow(updated);
  }

  async deleteInternalNote(tenantId: string, noteId: string, token?: string): Promise<void> {
    void token;
    await this.prisma.conversationInternalNote.deleteMany({
      where: { id: noteId, tenantId },
    });
  }

  async createConversationHandover(
    tenantId: string,
    input: {
      conversationId: string;
      action: 'ai_paused' | 'human_takeover' | 'resume_ai';
      actorId: string;
      actorName: string;
      reason: string | null;
    },
    token?: string,
  ): Promise<ConversationHandoverRecord> {
    void token;
    const handover = await this.prisma.conversationHandover.create({
      data: {
        id: this.randomId('hov'),
        tenantId,
        conversationId: input.conversationId,
        action: input.action,
        actorId: input.actorId,
        actorName: input.actorName.slice(0, 120),
        reason: input.reason,
      },
    });
    return mapConversationHandoverRow(handover);
  }

  async listConversationHandovers(
    tenantId: string,
    conversationId: string,
    token?: string,
  ): Promise<ConversationHandoverRecord[]> {
    void token;
    const handovers = await this.prisma.conversationHandover.findMany({
      where: { tenantId, conversationId },
      orderBy: { createdAt: 'desc' },
    });
    return handovers.map(mapConversationHandoverRow);
  }

  async upsertAgentPresence(
    tenantId: string,
    userId: string,
    status: AgentPresenceStatus,
    token?: string,
  ): Promise<AgentPresenceRecord> {
    void token;
    const now = new Date();
    const presence = await this.prisma.agentPresence.upsert({
      where: { tenantId_userId: { tenantId, userId } },
      update: { status, lastHeartbeatAt: now },
      create: {
        id: this.randomId('prs'),
        tenantId,
        userId,
        status,
        lastHeartbeatAt: now,
        assignedCount: 0,
        openCount: 0,
      },
    });
    return mapAgentPresenceRow(presence);
  }

  async listAgentPresence(tenantId: string, token?: string): Promise<AgentPresenceRecord[]> {
    void token;
    const [presence, conversations] = await Promise.all([
      this.prisma.agentPresence.findMany({ where: { tenantId } }),
      this.prisma.conversation.findMany({
        where: { tenantId },
        select: { assignedAgentId: true, status: true },
      }),
    ]);

    const assignedCounts = new Map<string, number>();
    const openCounts = new Map<string, number>();
    for (const conv of conversations) {
      if (!conv.assignedAgentId) continue;
      assignedCounts.set(
        conv.assignedAgentId,
        (assignedCounts.get(conv.assignedAgentId) ?? 0) + 1,
      );
      if (conv.status === 'open' || conv.status === 'pending') {
        openCounts.set(conv.assignedAgentId, (openCounts.get(conv.assignedAgentId) ?? 0) + 1);
      }
    }

    return presence.map((p) => {
      const record = mapAgentPresenceRow(p);
      return {
        ...record,
        assignedCount: assignedCounts.get(p.userId) ?? record.assignedCount,
        openCount: openCounts.get(p.userId) ?? record.openCount,
      };
    });
  }

  async createAgentNotification(
    tenantId: string,
    input: {
      userId: string;
      title: string;
      message: string;
      category: string;
      referenceId?: string | null;
    },
    token?: string,
  ): Promise<AgentNotificationRecord> {
    void token;
    const notification = await this.prisma.agentNotification.create({
      data: {
        id: this.randomId('not'),
        tenantId,
        userId: input.userId,
        title: input.title.slice(0, 140),
        message: input.message.slice(0, 400),
        category: input.category as NotificationCategory,
        referenceId: input.referenceId ?? null,
        read: false,
      },
    });
    return mapAgentNotificationRow(notification);
  }

  async listAgentNotifications(
    tenantId: string,
    userId: string,
    token?: string,
  ): Promise<AgentNotificationRecord[]> {
    void token;
    const notifications = await this.prisma.agentNotification.findMany({
      where: { tenantId, userId },
      orderBy: { createdAt: 'desc' },
    });
    return notifications.map(mapAgentNotificationRow);
  }

  async markAgentNotificationRead(
    tenantId: string,
    userId: string,
    notificationId: string,
    token?: string,
  ): Promise<AgentNotificationRecord> {
    void token;
    const existing = await this.prisma.agentNotification.findFirst({
      where: { id: notificationId, tenantId, userId },
    });
    if (!existing) throw new NotFoundError('Notification not found');

    const updated = await this.prisma.agentNotification.update({
      where: { id: notificationId },
      data: { read: true },
    });
    return mapAgentNotificationRow(updated);
  }

  async markAllAgentNotificationsRead(
    tenantId: string,
    userId: string,
    token?: string,
  ): Promise<void> {
    void token;
    await this.prisma.agentNotification.updateMany({
      where: { tenantId, userId, read: false },
      data: { read: true },
    });
  }

  async getAgentNotificationPreferences(
    tenantId: string,
    userId: string,
    token?: string,
  ): Promise<AgentNotificationPreferenceRecord> {
    void token;
    const existing = await this.prisma.agentNotificationPreference.findUnique({
      where: { tenantId_userId: { tenantId, userId } },
    });
    if (existing) return mapAgentNotificationPreferenceRow(existing);

    return {
      userId,
      tenantId,
      emailAlerts: true,
      inAppAlerts: true,
      mentionAlerts: true,
      assignmentAlerts: true,
      updatedAt: this.nowIso(),
    };
  }

  async upsertAgentNotificationPreferences(
    tenantId: string,
    userId: string,
    patch: Partial<
      Pick<
        AgentNotificationPreferenceRecord,
        'emailAlerts' | 'inAppAlerts' | 'mentionAlerts' | 'assignmentAlerts'
      >
    >,
    token?: string,
  ): Promise<AgentNotificationPreferenceRecord> {
    const current = await this.getAgentNotificationPreferences(tenantId, userId, token);
    const emailAlerts = patch.emailAlerts ?? current.emailAlerts;
    const inAppAlerts = patch.inAppAlerts ?? current.inAppAlerts;
    const mentionAlerts = patch.mentionAlerts ?? current.mentionAlerts;
    const assignmentAlerts = patch.assignmentAlerts ?? current.assignmentAlerts;

    const preference = await this.prisma.agentNotificationPreference.upsert({
      where: { tenantId_userId: { tenantId, userId } },
      update: { emailAlerts, inAppAlerts, mentionAlerts, assignmentAlerts },
      create: {
        id: this.randomId('anp'),
        tenantId,
        userId,
        emailAlerts,
        inAppAlerts,
        mentionAlerts,
        assignmentAlerts,
      },
    });
    return mapAgentNotificationPreferenceRow(preference);
  }

  async getTeamAnalytics(
    tenantId: string,
    query: { startDate?: string; endDate?: string; agentId?: string },
    token?: string,
  ): Promise<TeamAnalyticsSummary> {
    void token;
    const [members, conversations, messages] = await Promise.all([
      this.prisma.tenantMember.findMany({ where: { tenantId }, take: 200 }),
      this.prisma.conversation.findMany({ where: { tenantId }, take: 1000 }),
      this.prisma.conversationMessage.findMany({ where: { tenantId } }),
    ]);

    const startMs = query.startDate ? Date.parse(query.startDate) : NaN;
    const endMs = query.endDate ? Date.parse(query.endDate) : NaN;
    const inRange = (value: Date): boolean => {
      const ms = value.getTime();
      if (Number.isNaN(ms)) return true;
      if (!Number.isNaN(startMs) && ms < startMs) return false;
      if (!Number.isNaN(endMs) && ms > endMs) return false;
      return true;
    };

    const allConvs = conversations.filter((conv) => {
      if (!inRange(conv.createdAt)) return false;
      if (query.agentId && conv.assignedAgentId !== query.agentId) return false;
      return true;
    });

    const filteredConvIds = new Set(allConvs.map((conv) => conv.id));

    const messagesByConv = new Map<string, typeof messages>();
    let incoming = 0;
    let outgoing = 0;
    for (const msg of messages) {
      if (query.agentId && !filteredConvIds.has(msg.conversationId)) continue;
      if (!inRange(msg.createdAt)) continue;
      if (msg.direction === 'inbound') incoming += 1;
      if (msg.direction === 'outbound') outgoing += 1;

      const list = messagesByConv.get(msg.conversationId) ?? [];
      list.push(msg);
      messagesByConv.set(msg.conversationId, list);
    }

    const firstResponseDurationsMin: number[] = [];
    const resolutionDurationsMin: number[] = [];

    for (const conv of allConvs) {
      const turns = (messagesByConv.get(conv.id) ?? []).sort(
        (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
      );
      const firstInbound = turns.find((msg) => msg.direction === 'inbound');
      if (firstInbound) {
        const firstInboundMs = firstInbound.createdAt.getTime();
        const firstOutbound = turns.find(
          (msg) => msg.direction === 'outbound' && msg.createdAt.getTime() >= firstInboundMs,
        );
        if (firstOutbound) {
          const diffMin = (firstOutbound.createdAt.getTime() - firstInboundMs) / 60000;
          if (Number.isFinite(diffMin) && diffMin >= 0) {
            firstResponseDurationsMin.push(diffMin);
          }
        }
      }

      if (conv.status === 'resolved' || conv.status === 'closed') {
        const start = conv.createdAt.getTime();
        const end = conv.updatedAt.getTime();
        if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
          resolutionDurationsMin.push((end - start) / 60000);
        }
      }
    }

    const avgFirstResponseMinutes =
      firstResponseDurationsMin.length > 0
        ? Number(
            (
              firstResponseDurationsMin.reduce((sum, value) => sum + value, 0) /
              firstResponseDurationsMin.length
            ).toFixed(1),
          )
        : 0;

    const avgResolutionMinutes =
      resolutionDurationsMin.length > 0
        ? Number(
            (
              resolutionDurationsMin.reduce((sum, value) => sum + value, 0) /
              resolutionDurationsMin.length
            ).toFixed(1),
          )
        : 0;

    const filteredMembers = members.filter(
      (member) => !query.agentId || member.userId === query.agentId,
    );
    const workloadByAgent = filteredMembers.map((member) => {
      const agentConvs = allConvs.filter((conv) => conv.assignedAgentId === member.userId);
      return {
        agentId: member.userId,
        name: member.fullName,
        assignedCount: agentConvs.filter(
          (conv) => conv.status === 'open' || conv.status === 'pending',
        ).length,
        resolvedCount: agentConvs.filter(
          (conv) => conv.status === 'resolved' || conv.status === 'closed',
        ).length,
      };
    });

    const openConversations = allConvs.filter((conv) => conv.status === 'open').length;
    const pendingConversations = allConvs.filter((conv) => conv.status === 'pending').length;
    const resolvedConversations = allConvs.filter((conv) => conv.status === 'resolved').length;
    const closedConversations = allConvs.filter((conv) => conv.status === 'closed').length;

    return {
      totalConversations: allConvs.length,
      openConversations,
      pendingConversations,
      resolvedConversations,
      closedConversations,
      conversationsAssigned: allConvs.filter((conv) => Boolean(conv.assignedAgentId)).length,
      conversationsResolved: resolvedConversations + closedConversations,
      aiHandledCount: allConvs.filter((conv) => conv.handlingMode === 'AI_ACTIVE').length,
      humanTakeoverCount: allConvs.filter(
        (conv) => conv.handlingMode === 'HUMAN_HANDLING' || conv.handlingMode === 'AI_PAUSED',
      ).length,
      avgFirstResponseMinutes,
      avgResolutionMinutes,
      workloadByAgent,
      messageVolume: { incoming, outgoing },
    };
  }
}
