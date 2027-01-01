import type {
  ConversationAssignmentRecord,
  ConversationAssignmentHistoryRecord,
  ConversationInternalNoteRecord,
  ConversationHandoverRecord,
  ConversationRecord,
  ConversationStatus,
  TeamRole,
} from '../../../../../packages/shared/src/index.ts';
import type { DataStore } from '../../services/datastore.interface.ts';
import { ForbiddenError, NotFoundError, ValidationError } from '../../utils/errors.ts';

export interface InboxActorContext {
  actorId: string;
  actorName: string;
  role: TeamRole;
  token?: string;
}

export class InboxService {
  private roundRobinCursor = new Map<string, number>();

  constructor(private readonly store: DataStore) {}

  async assignConversation(
    tenantId: string,
    conversationId: string,
    input: { agentId?: string | null; mode?: 'manual' | 'round_robin' | 'least_active' },
    actor: InboxActorContext,
  ): Promise<{ assignment: ConversationAssignmentRecord | null; conversation: ConversationRecord }> {
    if (actor.role === 'viewer') {
      throw new ForbiddenError('Viewers cannot assign conversations', 'INSUFFICIENT_PERMISSIONS');
    }

    const conv = await this.store.getConversationById(tenantId, conversationId, actor.token);
    if (!conv || conv.tenantId !== tenantId) {
      throw new NotFoundError('Conversation not found in this workspace');
    }

    let targetAgentId = input.agentId ?? null;
    const mode = input.mode ?? 'manual';

    if (mode === 'round_robin' || mode === 'least_active') {
      const members = (await this.store.listTenantMembers(tenantId, 1, 100, actor.token)).items
        .filter((m) => ['owner', 'admin', 'manager', 'agent'].includes(m.role) && m.invitationStatus === 'active')
        .sort((a, b) => a.userId.localeCompare(b.userId));
      if (members.length === 0) {
        throw new ValidationError('No active agents available for automatic assignment.');
      }
      if (mode === 'round_robin') {
        const cursor = this.roundRobinCursor.get(tenantId) ?? 0;
        const selected = members[cursor % members.length];
        this.roundRobinCursor.set(tenantId, cursor + 1);
        targetAgentId = selected.userId;
      } else {
        const [presenceList, convs] = await Promise.all([
          this.store.listAgentPresence(tenantId, actor.token),
          this.store.listConversations(tenantId, { page: 1, limit: 500, status: 'all' }, actor.token ?? ''),
        ]);
        const counts = new Map<string, number>();
        for (const p of presenceList) counts.set(p.userId, p.assignedCount);
        for (const c of convs.items) {
          if (c.assignedAgentId && ['open', 'pending'].includes(c.status)) {
            counts.set(c.assignedAgentId, (counts.get(c.assignedAgentId) ?? 0) + 1);
          }
        }
        let selected = members[0].userId;
        let minCount = counts.get(selected) ?? 0;
        for (const m of members) {
          const cnt = counts.get(m.userId) ?? 0;
          if (cnt < minCount) {
            minCount = cnt;
            selected = m.userId;
          }
        }
        targetAgentId = selected;
      }
    }

    let agentName: string | null = null;
    if (targetAgentId) {
      const member = await this.store.getTenantMembership(tenantId, targetAgentId, actor.token);
      if (!member || member.tenantId !== tenantId || member.invitationStatus !== 'active') {
        throw new ValidationError('Assigned user is not an active team member of this workspace.');
      }
      agentName = member.fullName;
    }

    const assignment = await this.store.upsertConversationAssignment(
      tenantId,
      {
        conversationId,
        agentId: targetAgentId,
        agentName,
        assignedBy: actor.actorId,
        assignmentMode: mode,
      },
      actor.token,
    );

    if (targetAgentId && targetAgentId !== actor.actorId) {
      await this.store.createAgentNotification(
        tenantId,
        {
          userId: targetAgentId,
          title: 'Conversation assigned to you',
          message: `${actor.actorName} assigned ${conv.contactName || conv.contactPhoneNumber} to you (${mode.replace('_', ' ')}).`,
          category: 'assignment',
          referenceId: conversationId,
        },
        actor.token,
      );
    }

    await this.store.recordActivityEvent(
      tenantId,
      actor.actorId,
      'conversation_assigned',
      targetAgentId ? `Assigned conversation to ${agentName}` : 'Unassigned conversation',
      actor.token,
    );

    const updatedConv = await this.store.getConversationById(tenantId, conversationId, actor.token);
    return { assignment, conversation: updatedConv! };
  }

  async listAssignmentHistory(
    tenantId: string,
    conversationId: string,
    token?: string,
  ): Promise<ConversationAssignmentHistoryRecord[]> {
    return this.store.listConversationAssignmentHistory(tenantId, conversationId, token);
  }

  async setConversationStatus(
    tenantId: string,
    conversationId: string,
    status: ConversationStatus,
    actor: InboxActorContext,
  ): Promise<ConversationRecord> {
    if (actor.role === 'viewer') {
      throw new ForbiddenError('Viewers cannot modify conversation status', 'INSUFFICIENT_PERMISSIONS');
    }
    const conv = await this.store.getConversationById(tenantId, conversationId, actor.token);
    if (!conv || conv.tenantId !== tenantId) {
      throw new NotFoundError('Conversation not found');
    }
    const updated = await this.store.updateConversation(
      tenantId,
      conversationId,
      { status },
      actor.token,
    );
    await this.store.recordActivityEvent(
      tenantId,
      actor.actorId,
      'conversation_status_changed',
      `Marked conversation status as ${status.toUpperCase()}`,
      actor.token,
    );
    return updated;
  }

  async addInternalNote(
    tenantId: string,
    conversationId: string,
    input: { content: string; mentions?: string[] },
    actor: InboxActorContext,
  ): Promise<ConversationInternalNoteRecord> {
    if (actor.role === 'viewer') {
      throw new ForbiddenError('Viewers cannot create internal notes', 'INSUFFICIENT_PERMISSIONS');
    }
    const conv = await this.store.getConversationById(tenantId, conversationId, actor.token);
    if (!conv || conv.tenantId !== tenantId) {
      throw new NotFoundError('Conversation not found');
    }

    const mentionedSet = new Set<string>(input.mentions ?? []);
    if (input.content.includes('@')) {
      const members = (await this.store.listTenantMembers(tenantId, 1, 100, actor.token)).items;
      const lowerContent = input.content.toLowerCase();
      for (const m of members) {
        const nameToken = `@${m.fullName.toLowerCase()}`;
        const firstToken = `@${m.fullName.split(/\s+/)[0].toLowerCase()}`;
        const idToken = `@${m.userId.toLowerCase()}`;
        if (
          (nameToken.length > 1 && lowerContent.includes(nameToken)) ||
          (firstToken.length > 2 && lowerContent.includes(firstToken)) ||
          lowerContent.includes(idToken)
        ) {
          mentionedSet.add(m.userId);
        }
      }
    }
    const resolvedMentions = Array.from(mentionedSet);

    const note = await this.store.createInternalNote(
      tenantId,
      {
        conversationId,
        authorId: actor.actorId,
        authorName: actor.actorName,
        content: input.content,
        mentions: resolvedMentions,
      },
      actor.token,
    );

    // Create notifications for mentioned agents
    for (const mentionedUid of resolvedMentions) {
      await this.store.createAgentNotification(
        tenantId,
        {
          userId: mentionedUid,
          title: 'Mentioned in internal note',
          message: `${actor.actorName} mentioned you in a conversation note.`,
          category: 'mention',
          referenceId: conversationId,
        },
        actor.token,
      );
    }

    await this.store.recordActivityEvent(
      tenantId,
      actor.actorId,
      'internal_note_added',
      `${actor.actorName} added an internal note`,
      actor.token,
    );

    return note;
  }

  async listInternalNotes(
    tenantId: string,
    conversationId: string,
    token?: string,
  ): Promise<ConversationInternalNoteRecord[]> {
    return this.store.listInternalNotes(tenantId, conversationId, token);
  }

  async updateInternalNote(
    tenantId: string,
    noteId: string,
    content: string,
    actor: InboxActorContext,
  ): Promise<ConversationInternalNoteRecord> {
    const note = await this.store.getInternalNoteById(tenantId, noteId, actor.token);
    if (!note || note.tenantId !== tenantId) {
      throw new NotFoundError('Internal note not found');
    }
    if (note.authorId !== actor.actorId && !['owner', 'admin'].includes(actor.role)) {
      throw new ForbiddenError('You can only edit your own notes unless you are an admin or owner', 'NOTE_ACCESS_DENIED');
    }
    return this.store.updateInternalNote(tenantId, noteId, content, actor.token);
  }

  async deleteInternalNote(tenantId: string, noteId: string, actor: InboxActorContext): Promise<void> {
    const note = await this.store.getInternalNoteById(tenantId, noteId, actor.token);
    if (!note || note.tenantId !== tenantId) {
      throw new NotFoundError('Internal note not found');
    }
    if (note.authorId !== actor.actorId && !['owner', 'admin', 'manager'].includes(actor.role)) {
      throw new ForbiddenError('Insufficient permissions to delete this note', 'NOTE_ACCESS_DENIED');
    }
    await this.store.deleteInternalNote(tenantId, noteId, actor.token);
  }

  async setHandover(
    tenantId: string,
    conversationId: string,
    action: 'ai_paused' | 'human_takeover' | 'resume_ai',
    reason: string | null,
    actor: InboxActorContext,
  ): Promise<ConversationHandoverRecord> {
    if (actor.role === 'viewer') {
      throw new ForbiddenError('Viewers cannot trigger AI handover controls', 'INSUFFICIENT_PERMISSIONS');
    }
    const conv = await this.store.getConversationById(tenantId, conversationId, actor.token);
    if (!conv || conv.tenantId !== tenantId) {
      throw new NotFoundError('Conversation not found');
    }

    const handlingMode = action === 'resume_ai' ? 'AI_ACTIVE' : 'HUMAN_HANDLING';
    await this.store.updateConversation(tenantId, conversationId, { handlingMode }, actor.token);

    const handover = await this.store.createConversationHandover(
      tenantId,
      {
        conversationId,
        action,
        actorId: actor.actorId,
        actorName: actor.actorName,
        reason,
      },
      actor.token,
    );

    await this.store.recordActivityEvent(
      tenantId,
      actor.actorId,
      'conversation_handover',
      action === 'resume_ai' ? 'Returned conversation control to AI bot' : `Human agent ${actor.actorName} took over conversation`,
      actor.token,
    );

    return handover;
  }

  async listHandovers(
    tenantId: string,
    conversationId: string,
    token?: string,
  ): Promise<ConversationHandoverRecord[]> {
    return this.store.listConversationHandovers(tenantId, conversationId, token);
  }

  async getAnalytics(tenantId: string, query: { startDate?: string; endDate?: string; agentId?: string }, token?: string) {
    return this.store.getTeamAnalytics(tenantId, query, token);
  }
}
