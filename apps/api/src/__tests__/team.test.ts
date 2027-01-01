import crypto from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { VerifiedToken } from '../config/supabaseAuth.ts';
import type {
  TenantMembership,
  TenantWorkspace,
  UserProfile,
} from '../../../../packages/shared/src/index.ts';
import { createApiApp } from '../app.ts';
import { validateEnv } from '../config/env.ts';
import type {
  BootstrapInput,
  DataStore,
  UpdateTenantSettingsInput,
  UpdateUserProfileInput,
} from '../services/datastore.interface.ts';
import { InMemoryDataStore } from './inMemoryDataStore.ts';

class TeamInMemoryStore extends InMemoryDataStore implements DataStore {
  protected override async resolveAuthToken(): Promise<string | null> {
    return null;
  }

  public users = new Map<string, UserProfile>();
  public tenants = new Map<string, TenantWorkspace>();
  public override memberships = new Map<string, TenantMembership>();

  async getUserByUid(uid: string): Promise<UserProfile | null> {
    return this.users.get(uid) ?? null;
  }

  async syncUserLoginState(uid: string, emailVerified: boolean): Promise<UserProfile | null> {
    const existing = this.users.get(uid);
    if (!existing) return null;
    const updated = { ...existing, emailVerified, lastLoginAt: new Date().toISOString() };
    this.users.set(uid, updated);
    return updated;
  }

  override async bootstrapUserAndTenant(input: BootstrapInput, _token?: string): Promise<{
    user: UserProfile;
    tenant: TenantWorkspace;
    membership: TenantMembership;
    notificationPreferences: any;
    created: boolean;
  }> {
    const existingUser = this.users.get(input.firebaseUid);
    if (existingUser && existingUser.defaultTenantId) {
      const existingTenant = this.tenants.get(existingUser.defaultTenantId);
      const existingMembership = this.memberships.get(
        `${existingUser.defaultTenantId}:${input.firebaseUid}`,
      );
      if (existingTenant && existingMembership) {
        return {
          user: existingUser,
          tenant: existingTenant,
          membership: existingMembership,
          notificationPreferences: await this.getNotificationPreferences(input.firebaseUid, ''),
          created: false,
        };
      }
    }

    const tenantId = `ten_${input.firebaseUid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 16)}`;
    const now = new Date().toISOString();
    const user: UserProfile = {
      id: input.firebaseUid,
      firebaseUid: input.firebaseUid,
      email: input.email,
      emailVerified: input.emailVerified,
      fullName: input.fullName,
      avatarUrl: input.avatarUrl,
      role: 'owner',
      status: 'active',
      defaultTenantId: tenantId,
      lastLoginAt: now,
      profileUpdatedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    const tenant: TenantWorkspace = {
      id: tenantId,
      name: input.workspaceName || `${input.fullName} Workspace`,
      slug: tenantId,
      businessName: input.businessName || input.fullName,
      ownerId: input.firebaseUid,
      subscriptionPlan: 'pro',
      businessEmail: null,
      website: null,
      country: null,
      timezone: 'UTC',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
    const membership: TenantMembership = {
      id: input.firebaseUid,
      tenantId,
      userId: input.firebaseUid,
      role: 'owner',
      email: input.email,
      fullName: input.fullName,
      invitationStatus: 'active',
      joinedAt: now,
      createdAt: now,
    };
    const prefs = {
      userId: input.firebaseUid,
      emailNotifications: true,
      whatsappNotifications: true,
      automationAlerts: true,
      billingAlerts: true,
      createdAt: now,
      updatedAt: now,
    };

    this.users.set(user.firebaseUid, user);
    this.tenants.set(tenant.id, tenant);
    this.memberships.set(`${tenantId}:${user.firebaseUid}`, membership);

    return { user, tenant, membership, notificationPreferences: prefs, created: true };
  }

  async getTenantById(tenantId: string): Promise<TenantWorkspace | null> {
    return this.tenants.get(tenantId) ?? null;
  }

  async getTenantMembership(tenantId: string, userId: string): Promise<TenantMembership | null> {
    return this.memberships.get(`${tenantId}:${userId}`) ?? null;
  }

  async listTenantMembers(tenantId: string, page = 1, limit = 50) {
    const list = Array.from(this.memberships.values()).filter((m) => m.tenantId === tenantId);
    return {
      items: list.slice((page - 1) * limit, page * limit),
      pagination: {
        page,
        limit,
        total: list.length,
        totalPages: Math.ceil(list.length / limit) || 1,
      },
    };
  }

  async updateUserProfile(uid: string, input: UpdateUserProfileInput): Promise<UserProfile> {
    const user = this.users.get(uid);
    if (!user) throw new Error('User not found');
    const updated = { ...user, ...input, updatedAt: new Date().toISOString() };
    this.users.set(uid, updated);
    return updated;
  }

  async updateTenantSettings(tenantId: string, input: UpdateTenantSettingsInput): Promise<TenantWorkspace> {
    const tenant = this.tenants.get(tenantId);
    if (!tenant) throw new Error('Tenant not found');
    const updated = { ...tenant, ...input, updatedAt: new Date().toISOString() };
    this.tenants.set(tenantId, updated);
    return updated;
  }

  seedConversation(conv: any) {
    this.runtimeConversations.set(conv.id, conv);
  }

  seedMessage(msg: any) {
    this.runtimeMessages.set(msg.id, msg);
  }

  override async getConversationById(tenantId: string, conversationId: string): Promise<any | null> {
    const conv = this.runtimeConversations.get(conversationId);
    return conv && conv.tenantId === tenantId ? conv : null;
  }

  override async updateConversation(
    tenantId: string,
    conversationId: string,
    input: any,
  ): Promise<any> {
    const existing = this.runtimeConversations.get(conversationId);
    if (!existing || existing.tenantId !== tenantId) throw new Error('Conversation not found');
    const updated = { ...existing, ...input, updatedAt: new Date().toISOString() };
    this.runtimeConversations.set(conversationId, updated);
    return updated;
  }

  addUser(tenantId: string, uid: string, email: string, name: string, role: any) {
    const user: UserProfile = {
      id: uid,
      firebaseUid: uid,
      email,
      emailVerified: true,
      fullName: name,
      avatarUrl: null,
      role,
      status: 'active',
      defaultTenantId: tenantId,
      lastLoginAt: new Date().toISOString(),
      profileUpdatedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.users.set(uid, user);
    this.memberships.set(`${tenantId}:${uid}`, {
      id: uid,
      tenantId,
      userId: uid,
      role,
      email,
      fullName: name,
      invitationStatus: 'active',
      joinedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    });
  }
}

function createTestContext() {
  const store = new TeamInMemoryStore();
  const envConfig = validateEnv({
    SUPABASE_JWT_SECRET: 'test-team-project',
    META_APP_SECRET: 'test_meta_app_secret_32_characters_ok',
    META_WEBHOOK_VERIFY_TOKEN: 'verify_token_123',
    CREDENTIAL_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
  });

  const verifyIdToken = async (token: string): Promise<VerifiedToken> => {
    const [uid, role = 'owner', email = 'test@example.com'] = token.split(':');
    return {
      uid,
      email,
      name: `User ${uid}`,
      email_verified: true,
      auth_time: Math.floor(Date.now() / 1000),
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
      aud: 'test-team-project',
      iss: 'https://securetoken.google.com/test-team-project',
      sub: uid,
      role,
      firebase: { identities: {}, sign_in_provider: 'password' },
    } as unknown as VerifiedToken;
  };

  const app = createApiApp({
    envConfig,
    store,
    verifyIdToken,
  });

  return { store, app };
}

describe('Phase 9 — Team Management, Shared Inbox & Multi-Agent System', () => {
  it('1. Handles invitations: creation, duplicate prevention, resend, revoke, RBAC check, and acceptance', async () => {
    const { store, app } = createTestContext();

    const ownerRes = await store.bootstrapUserAndTenant({
      firebaseUid: 'owner_user_1',
      email: 'owner@example.com',
      emailVerified: true,
      fullName: 'Alice Owner',
      avatarUrl: null,
    });
    const tenantId = ownerRes.tenant.id;

    // Repeated bootstrap call is idempotent
    const secondBootstrap = await store.bootstrapUserAndTenant({
      firebaseUid: 'owner_user_1',
      email: 'owner@example.com',
      emailVerified: true,
      fullName: 'Alice Owner',
      avatarUrl: null,
    });
    expect(secondBootstrap.created).toBe(false);
    expect(secondBootstrap.tenant.id).toBe(tenantId);

    // Agent user in the tenant
    store.addUser(tenantId, 'agent_1', 'agent1@example.com', 'Bob Agent', 'agent');

    // Agent tries to invite - forbidden
    const agentInviteRes = await request(app)
      .post('/api/v1/team/invitations')
      .set('Authorization', 'Bearer agent_1:agent:agent1@example.com')
      .send({ email: 'newcolleague@example.com', role: 'agent' });
    expect(agentInviteRes.status).toBe(403);

    // Owner invites new colleague
    const inviteRes = await request(app)
      .post('/api/v1/team/invitations')
      .set('Authorization', 'Bearer owner_user_1:owner:owner@example.com')
      .send({ email: 'newcolleague@example.com', role: 'agent' });

    expect(inviteRes.status).toBe(201);
    expect(inviteRes.body.success).toBe(true);
    expect(inviteRes.body.data.invitation.email).toBe('newcolleague@example.com');
    expect(inviteRes.body.data.devInviteUrl).toContain('/auth/accept-invite?token=');

    const invitationId = inviteRes.body.data.invitation.id;
    const oldToken = inviteRes.body.data.devInviteUrl.split('token=')[1];

    // Resend invitation rotates token
    const resendRes = await request(app)
      .post(`/api/v1/team/invitations/${invitationId}/resend`)
      .set('Authorization', 'Bearer owner_user_1:owner:owner@example.com');
    expect(resendRes.status).toBe(200);
    const rawToken = resendRes.body.data.devInviteUrl.split('token=')[1];
    expect(rawToken).not.toBe(oldToken);

    // Cannot invite duplicate member email
    const dupRes = await request(app)
      .post('/api/v1/team/invitations')
      .set('Authorization', 'Bearer owner_user_1:owner:owner@example.com')
      .send({ email: 'owner@example.com', role: 'admin' });
    expect(dupRes.status).toBe(409);

    // Accept invitation with wrong email returns 403
    const wrongEmailRes = await request(app)
      .post('/api/v1/team/invitations/accept')
      .set('Authorization', 'Bearer wrong_user:viewer:someoneelse@example.com')
      .send({ token: rawToken });
    expect(wrongEmailRes.status).toBe(403);

    // Accept invitation with correct email succeeds
    const acceptRes = await request(app)
      .post('/api/v1/team/invitations/accept')
      .set('Authorization', 'Bearer new_user:agent:newcolleague@example.com')
      .send({ token: rawToken });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.success).toBe(true);
    expect(acceptRes.body.data.membership.invitationId).toBe(invitationId);

    // Revoking another invitation prevents acceptance
    const invite2Res = await request(app)
      .post('/api/v1/team/invitations')
      .set('Authorization', 'Bearer owner_user_1:owner:owner@example.com')
      .send({ email: 'revoked@example.com', role: 'viewer' });
    expect(invite2Res.status).toBe(201);
    const revToken = invite2Res.body.data.devInviteUrl.split('token=')[1];
    const revokeRes = await request(app)
      .delete(`/api/v1/team/invitations/${invite2Res.body.data.invitation.id}`)
      .set('Authorization', 'Bearer owner_user_1:owner:owner@example.com');
    expect(revokeRes.status).toBe(200);

    const revokedAcceptRes = await request(app)
      .post('/api/v1/team/invitations/accept')
      .set('Authorization', 'Bearer rev_user:viewer:revoked@example.com')
      .send({ token: revToken });
    expect(revokedAcceptRes.status).toBe(400);

    // List members shows new colleague
    const listRes = await request(app)
      .get('/api/v1/team/members')
      .set('Authorization', 'Bearer owner_user_1:owner:owner@example.com');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.members.length).toBeGreaterThanOrEqual(3);
  });

  it('2. Enforces RBAC role & status management and safeguards owner privileges', async () => {
    const { store, app } = createTestContext();

    const ownerRes = await store.bootstrapUserAndTenant({
      firebaseUid: 'owner_user_2',
      email: 'owner2@example.com',
      emailVerified: true,
      fullName: 'Carol Owner',
      avatarUrl: null,
    });
    const tenantId = ownerRes.tenant.id;

    store.addUser(tenantId, 'agent_2', 'agent2@example.com', 'David Agent', 'agent');
    store.addUser(tenantId, 'viewer_2', 'viewer2@example.com', 'Vera Viewer', 'viewer');

    // Owner promotes agent to manager
    const promoteRes = await request(app)
      .patch('/api/v1/team/members/agent_2/role')
      .set('Authorization', 'Bearer owner_user_2:owner:owner2@example.com')
      .send({ role: 'manager' });
    expect(promoteRes.status).toBe(200);
    expect(promoteRes.body.data.member.role).toBe('manager');

    // Suspend & reactivate member status
    const suspendRes = await request(app)
      .patch('/api/v1/team/members/agent_2/status')
      .set('Authorization', 'Bearer owner_user_2:owner:owner2@example.com')
      .send({ status: 'suspended' });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.data.member.invitationStatus).toBe('revoked');

    const activateRes = await request(app)
      .patch('/api/v1/team/members/agent_2/status')
      .set('Authorization', 'Bearer owner_user_2:owner:owner2@example.com')
      .send({ status: 'active' });
    expect(activateRes.status).toBe(200);
    expect(activateRes.body.data.member.invitationStatus).toBe('active');

    // Viewer cannot invoke inbox mutations
    store.seedConversation({
      id: 'conv_rbac_1',
      tenantId,
      botId: null,
      whatsappPhoneNumberId: 'phone_1',
      contactId: null,
      contactPhoneNumber: '+15550009999',
      contactName: 'Rbac Contact',
      status: 'open',
      handlingMode: 'AI_ACTIVE',
      assignedAgentId: null,
      assignedAgentName: null,
      lastMessagePreview: null,
      lastMessageAt: new Date().toISOString(),
      lastCustomerMessageAt: new Date().toISOString(),
      unreadCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const viewerAssignRes = await request(app)
      .post('/api/v1/inbox/conversations/conv_rbac_1/assign')
      .set('Authorization', 'Bearer viewer_2:viewer:viewer2@example.com')
      .send({ agentId: 'agent_2', mode: 'manual' });
    expect(viewerAssignRes.status).toBe(403);

    const viewerNoteRes = await request(app)
      .post('/api/v1/inbox/conversations/conv_rbac_1/notes')
      .set('Authorization', 'Bearer viewer_2:viewer:viewer2@example.com')
      .send({ content: 'Viewers cannot post notes' });
    expect(viewerNoteRes.status).toBe(403);

    // Self-modification of role is blocked
    const selfRes = await request(app)
      .patch('/api/v1/team/members/owner_user_2/role')
      .set('Authorization', 'Bearer owner_user_2:owner:owner2@example.com')
      .send({ role: 'agent' });
    expect(selfRes.status).toBe(403);

    // Removing owner is protected and forbidden
    const removeOwnerRes = await request(app)
      .delete('/api/v1/team/members/owner_user_2')
      .set('Authorization', 'Bearer owner_user_2:owner:owner2@example.com');
    expect(removeOwnerRes.status).toBe(403);

    // Removing an agent succeeds
    const removeAgentRes = await request(app)
      .delete('/api/v1/team/members/agent_2')
      .set('Authorization', 'Bearer owner_user_2:owner:owner2@example.com');
    expect(removeAgentRes.status).toBe(200);
    expect(removeAgentRes.body.data.deleted).toBe(true);
  });

  it('3. Shared Inbox: handles assignment strategies, status transitions, notes, notifications, handover, and analytics', async () => {
    const { store, app } = createTestContext();

    const ownerRes = await store.bootstrapUserAndTenant({
      firebaseUid: 'owner_user_3',
      email: 'owner3@example.com',
      emailVerified: true,
      fullName: 'Eve Owner',
      avatarUrl: null,
    });
    const tenantId = ownerRes.tenant.id;

    store.addUser(tenantId, 'agent_3', 'agent3@example.com', 'Frank Agent', 'agent');
    store.addUser(tenantId, 'agent_4', 'agent4@example.com', 'Grace Agent', 'agent');

    const now = new Date();
    const fiveMinAgo = new Date(now.getTime() - 5 * 60_000).toISOString();
    const twoMinAgo = new Date(now.getTime() - 2 * 60_000).toISOString();

    const convId = 'conv_team_test_1';
    store.seedConversation({
      id: convId,
      tenantId,
      botId: null,
      whatsappPhoneNumberId: 'phone_123',
      contactId: null,
      contactPhoneNumber: '+15551234567',
      contactName: 'Grace Customer',
      status: 'open',
      handlingMode: 'AI_ACTIVE',
      assignedAgentId: null,
      assignedAgentName: null,
      lastMessagePreview: 'Hello, I need pricing info',
      lastMessageAt: fiveMinAgo,
      lastCustomerMessageAt: fiveMinAgo,
      unreadCount: 1,
      createdAt: fiveMinAgo,
      updatedAt: twoMinAgo,
    });

    store.seedMessage({
      id: 'msg_1',
      tenantId,
      conversationId: convId,
      contactId: null,
      direction: 'inbound',
      messageType: 'text',
      content: 'Hello, I need pricing info',
      whatsappMessageId: null,
      deliveryStatus: 'received',
      aiGenerated: false,
      provider: null,
      modelId: null,
      tokenUsage: null,
      rawPayload: null,
      createdAt: fiveMinAgo,
    });
    store.seedMessage({
      id: 'msg_2',
      tenantId,
      conversationId: convId,
      contactId: null,
      direction: 'outbound',
      messageType: 'text',
      content: 'Sure, happy to share our enterprise tiers.',
      whatsappMessageId: 'wamid.123',
      deliveryStatus: 'sent',
      aiGenerated: false,
      provider: null,
      modelId: null,
      tokenUsage: null,
      rawPayload: null,
      createdAt: twoMinAgo,
    });

    // 1. Assign conversation to Frank Agent manually & inspect conversation + history
    const assignRes = await request(app)
      .post(`/api/v1/inbox/conversations/${convId}/assign`)
      .set('Authorization', 'Bearer owner_user_3:owner:owner3@example.com')
      .send({ agentId: 'agent_3', mode: 'manual' });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.assignment.agentId).toBe('agent_3');
    expect(assignRes.body.data.conversation.assignedAgentId).toBe('agent_3');
    expect(assignRes.body.data.conversation.assignedAgentName).toBe('Frank Agent');

    // Least-active auto assignment picks an agent with 0 open assigned chats (agent_4 or owner_user_3)
    const convId2 = 'conv_team_test_2';
    store.seedConversation({
      id: convId2,
      tenantId,
      botId: null,
      whatsappPhoneNumberId: 'phone_123',
      contactId: null,
      contactPhoneNumber: '+15557654321',
      contactName: 'Henry Customer',
      status: 'open',
      handlingMode: 'AI_ACTIVE',
      assignedAgentId: null,
      assignedAgentName: null,
      lastMessagePreview: 'Hi there',
      lastMessageAt: twoMinAgo,
      lastCustomerMessageAt: twoMinAgo,
      unreadCount: 1,
      createdAt: twoMinAgo,
      updatedAt: twoMinAgo,
    });

    const leastActiveRes = await request(app)
      .post(`/api/v1/inbox/conversations/${convId2}/assign`)
      .set('Authorization', 'Bearer owner_user_3:owner:owner3@example.com')
      .send({ mode: 'least_active' });
    expect(leastActiveRes.status).toBe(200);
    expect(leastActiveRes.body.data.assignment.agentId).not.toBe('agent_3');

    // Round-robin assignment rotates deterministically
    const rrRes = await request(app)
      .post(`/api/v1/inbox/conversations/${convId2}/assign`)
      .set('Authorization', 'Bearer owner_user_3:owner:owner3@example.com')
      .send({ mode: 'round_robin' });
    expect(rrRes.status).toBe(200);

    // Assignment history is recorded
    const historyRes = await request(app)
      .get(`/api/v1/inbox/conversations/${convId2}/assignment-history`)
      .set('Authorization', 'Bearer owner_user_3:owner:owner3@example.com');
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.history.length).toBeGreaterThanOrEqual(2);

    // 2. Change status to PENDING then RESOLVED (normalized lowercase)
    const pendingRes = await request(app)
      .patch(`/api/v1/inbox/conversations/${convId}/status`)
      .set('Authorization', 'Bearer owner_user_3:owner:owner3@example.com')
      .send({ status: 'pending' });
    expect(pendingRes.status).toBe(200);
    expect(pendingRes.body.data.conversation.status).toBe('pending');

    const statusRes = await request(app)
      .patch(`/api/v1/inbox/conversations/${convId}/status`)
      .set('Authorization', 'Bearer owner_user_3:owner:owner3@example.com')
      .send({ status: 'RESOLVED' });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.conversation.status).toBe('resolved');

    // 3. Post an internal note with @mention — never creates an outbound customer message
    const noteRes = await request(app)
      .post(`/api/v1/inbox/conversations/${convId}/notes`)
      .set('Authorization', 'Bearer owner_user_3:owner:owner3@example.com')
      .send({
        content: 'Customer wants enterprise plan callback. @Frank Agent please follow up.',
      });
    expect(noteRes.status).toBe(201);
    expect(noteRes.body.data.note.content).toContain('enterprise plan');
    expect(noteRes.body.data.note.mentions).toContain('agent_3');

    // Verify Frank received an in-app notification for the mention and assignment
    const notifsRes = await request(app)
      .get('/api/v1/team/notifications')
      .set('Authorization', 'Bearer agent_3:agent:agent3@example.com');
    expect(notifsRes.status).toBe(200);
    expect(notifsRes.body.data.notifications.length).toBeGreaterThanOrEqual(2);

    // Mark one notification read and mark remaining all read
    const firstNotifId = notifsRes.body.data.notifications[0].id;
    const markOneRes = await request(app)
      .patch(`/api/v1/team/notifications/${firstNotifId}/read`)
      .set('Authorization', 'Bearer agent_3:agent:agent3@example.com');
    expect(markOneRes.status).toBe(200);
    expect(markOneRes.body.data.notification.read).toBe(true);

    const markAllRes = await request(app)
      .post('/api/v1/team/notifications/read-all')
      .set('Authorization', 'Bearer agent_3:agent:agent3@example.com');
    expect(markAllRes.status).toBe(200);

    // Notification preferences read & update
    const prefUpdateRes = await request(app)
      .patch('/api/v1/team/notification-preferences')
      .set('Authorization', 'Bearer agent_3:agent:agent3@example.com')
      .send({ emailAlerts: false, mentionAlerts: true });
    expect(prefUpdateRes.status).toBe(200);
    expect(prefUpdateRes.body.data.preferences.emailAlerts).toBe(false);

    // 4. Handover to human takeover & audit log retrieval
    const handoverRes = await request(app)
      .post(`/api/v1/inbox/conversations/${convId}/handover`)
      .set('Authorization', 'Bearer owner_user_3:owner:owner3@example.com')
      .send({ reason: 'VIP escalation' });
    expect(handoverRes.status).toBe(200);
    expect(handoverRes.body.data.handover.action).toBe('human_takeover');

    // Resume AI control
    const resumeRes = await request(app)
      .post(`/api/v1/inbox/conversations/${convId}/resume-ai`)
      .set('Authorization', 'Bearer owner_user_3:owner:owner3@example.com')
      .send({ reason: 'Issue resolved' });
    expect(resumeRes.status).toBe(200);
    expect(resumeRes.body.data.handover.action).toBe('resume_ai');

    const handoversListRes = await request(app)
      .get(`/api/v1/inbox/conversations/${convId}/handovers`)
      .set('Authorization', 'Bearer owner_user_3:owner:owner3@example.com');
    expect(handoversListRes.status).toBe(200);
    expect(handoversListRes.body.data.handovers.length).toBe(2);

    // 5. Update agent presence
    const presenceRes = await request(app)
      .patch('/api/v1/team/presence')
      .set('Authorization', 'Bearer owner_user_3:owner:owner3@example.com')
      .send({ status: 'busy' });
    expect(presenceRes.status).toBe(200);
    expect(presenceRes.body.data.presence.status).toBe('busy');

    // 6. Query team analytics (real computed metrics)
    const analyticsRes = await request(app)
      .get('/api/v1/inbox/analytics')
      .set('Authorization', 'Bearer owner_user_3:owner:owner3@example.com');
    expect(analyticsRes.status).toBe(200);
    const analytics = analyticsRes.body.data.analytics;
    expect(analytics.totalConversations).toBe(2);
    expect(analytics.resolvedConversations).toBe(1);
    expect(analytics.openConversations).toBe(1);
    expect(analytics.messageVolume).toEqual({ incoming: 1, outgoing: 1 });
    expect(analytics.avgFirstResponseMinutes).toBeCloseTo(3, 1);
    expect(Array.isArray(analytics.workloadByAgent)).toBe(true);
    expect(analytics.workloadByAgent.find((w: any) => w.agentId === 'agent_3')?.resolvedCount).toBe(1);
  });

  it('4. Reports truthful email delivery status and sends transactional invites when configured', async () => {
    const store = new TeamInMemoryStore();
    const envConfig = validateEnv({
      SUPABASE_JWT_SECRET: 'test-team-project',
      META_APP_SECRET: 'test_meta_app_secret_32_characters_ok',
      META_WEBHOOK_VERIFY_TOKEN: 'verify_token_123',
      CREDENTIAL_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
    });

    const verifyIdToken = async (token: string): Promise<VerifiedToken> => {
      const [uid, role = 'owner', email = 'owner-email@example.com'] = token.split(':');
      return {
        uid,
        email,
        name: 'Owner User',
        email_verified: true,
        auth_time: Math.floor(Date.now() / 1000),
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 3600,
        aud: 'test-team-project',
        iss: 'https://securetoken.google.com/test-team-project',
        sub: uid,
        role,
        firebase: { identities: {}, sign_in_provider: 'password' },
      } as unknown as VerifiedToken;
    };

    const ownerBoot = await store.bootstrapUserAndTenant({
      firebaseUid: 'owner_email_1',
      email: 'owner-email@example.com',
      emailVerified: true,
      fullName: 'Grace Owner',
      workspaceName: 'Grace Store',
      avatarUrl: null,
    });
    expect(ownerBoot.created).toBe(true);

    // 1. Unconfigured email provider returns not_configured truthfully
    const appNoEmail = createApiApp({ envConfig, store, verifyIdToken });
    const unconfRes = await request(appNoEmail)
      .post('/api/v1/team/invitations')
      .set('Authorization', 'Bearer owner_email_1:owner:owner-email@example.com')
      .send({ email: 'teammate1@example.com', role: 'agent' });
    expect(unconfRes.status).toBe(201);
    expect(unconfRes.body.data.emailSent).toBe(false);
    expect(unconfRes.body.data.emailStatus).toBe('not_configured');

    // 2. Configured email provider receives invitation payload and reports sent
    const sentPayloads: any[] = [];
    const appWithEmail = createApiApp({
      envConfig,
      store,
      verifyIdToken,
      emailService: {
        isConfigured: () => true,
        sendTeamInvitationEmail: async (input) => {
          sentPayloads.push(input);
          return { sent: true, status: 'sent', provider: 'resend', messageId: 're_test_123' };
        },
      },
    });

    const sentRes = await request(appWithEmail)
      .post('/api/v1/team/invitations')
      .set('Authorization', 'Bearer owner_email_1:owner:owner-email@example.com')
      .send({ email: 'teammate2@example.com', role: 'manager' });

    expect(sentRes.status).toBe(201);
    expect(sentRes.body.data.emailSent).toBe(true);
    expect(sentRes.body.data.emailStatus).toBe('sent');
    expect(sentPayloads).toHaveLength(1);
    expect(sentPayloads[0].toEmail).toBe('teammate2@example.com');
    expect(sentPayloads[0].workspaceName).toBe('Grace Store');
    expect(sentPayloads[0].inviteUrl).toContain('/auth/accept-invite?token=');
  });
});

