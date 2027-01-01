import crypto from 'node:crypto';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import type { VerifiedToken } from '../config/supabaseAuth.ts';
import type {
  ActivityEvent,
  PaginatedResult,
  TenantMembership,
  TenantWorkspace,
  UserNotificationPreference,
  UserProfile,
  WebhookEventRecord,
  WhatsAppAccountSummary,
  WhatsAppPhoneNumberSummary,
} from '../../../../packages/shared/src/index.ts';
import { createApiApp } from '../app.ts';
import { validateEnv } from '../config/env.ts';
import type { AIProviderAdapter } from '../modules/ai/providers/ai-provider.interface.ts';
import type {
  IWhatsAppCloudApiClient,
  SendWhatsAppInteractiveParams,
  SendWhatsAppTemplateParams,
  SendWhatsAppTextParams,
} from '../modules/whatsapp/clients/whatsapp-cloud-api.client.ts';
import type { WhatsAppQueueService } from '../modules/whatsapp/services/whatsapp-queue.service.ts';
import type {
  BootstrapInput,
  DataStore,
  EncryptedWhatsAppCredentialRecord,
  RecordWebhookEventInput,
  UpdateNotificationPreferencesInput,
  UpdateTenantSettingsInput,
  UpdateUserProfileInput,
} from '../services/datastore.interface.ts';
import { InMemoryDataStore } from './inMemoryDataStore.ts';
import { encryptCredential } from '../utils/crypto.ts';

class CrmInMemoryStore extends InMemoryDataStore implements DataStore {
  protected override async resolveAuthToken(): Promise<string | null> {
    return null;
  }

  public users = new Map<string, UserProfile>();
  public tenants = new Map<string, TenantWorkspace>();
  public memberships = new Map<string, TenantMembership>();
  public notifications = new Map<string, UserNotificationPreference>();
  public activity = new Map<string, ActivityEvent[]>();
  public whatsappAccounts = new Map<string, WhatsAppAccountSummary[]>();
  public whatsappPhones = new Map<string, WhatsAppPhoneNumberSummary[]>();
  public whatsappCredentials = new Map<string, EncryptedWhatsAppCredentialRecord>();
  public webhookEvents: WebhookEventRecord[] = [];

  async getUserByUid(uid: string): Promise<UserProfile | null> {
    return this.users.get(uid) ?? null;
  }

  async syncUserLoginState(uid: string, emailVerified: boolean): Promise<UserProfile | null> {
    const existing = this.users.get(uid);
    if (!existing) return null;
    const updated = { ...existing, emailVerified, updatedAt: new Date().toISOString() };
    this.users.set(uid, updated);
    return updated;
  }

  async bootstrapUserAndTenant(input: BootstrapInput) {
    const now = new Date().toISOString();
    const tenantId = `ten_${input.firebaseUid}`;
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
    const workspaceName = input.workspaceName || input.businessName || `${input.fullName} Workspace`;
    const tenant: TenantWorkspace = {
      id: tenantId,
      name: workspaceName,
      slug: tenantId,
      businessName: input.businessName || input.fullName,
      ownerId: input.firebaseUid,
      subscriptionPlan: 'free',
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
    const prefs: UserNotificationPreference = {
      userId: input.firebaseUid,
      emailNotifications: true,
      whatsappNotifications: true,
      automationAlerts: true,
      billingAlerts: true,
      createdAt: now,
      updatedAt: now,
    };
    this.users.set(input.firebaseUid, user);
    this.tenants.set(tenantId, tenant);
    this.memberships.set(`${tenantId}:${input.firebaseUid}`, membership);
    this.notifications.set(input.firebaseUid, prefs);
    return { user, tenant, membership, notificationPreferences: prefs, created: true };
  }

  async updateUserProfile(uid: string, input: UpdateUserProfileInput): Promise<UserProfile> {
    const u = this.users.get(uid)!;
    const updated = { ...u, fullName: input.fullName, updatedAt: new Date().toISOString() };
    this.users.set(uid, updated);
    return updated;
  }

  async getNotificationPreferences(uid: string): Promise<UserNotificationPreference> {
    return this.notifications.get(uid)!;
  }

  async updateNotificationPreferences(
    uid: string,
    input: UpdateNotificationPreferencesInput,
  ): Promise<UserNotificationPreference> {
    const existing = this.notifications.get(uid);
    const now = new Date().toISOString();
    const updated: UserNotificationPreference = {
      userId: uid,
      ...input,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.notifications.set(uid, updated);
    return updated;
  }

  async getTenantById(tenantId: string): Promise<TenantWorkspace | null> {
    return this.tenants.get(tenantId) ?? null;
  }

  async getTenantMembership(tenantId: string, userId: string): Promise<TenantMembership | null> {
    return this.memberships.get(`${tenantId}:${userId}`) ?? null;
  }

  async updateTenantSettings(tenantId: string, input: UpdateTenantSettingsInput): Promise<TenantWorkspace> {
    const existing = this.tenants.get(tenantId)!;
    const updated = { ...existing, ...input, updatedAt: new Date().toISOString() };
    this.tenants.set(tenantId, updated);
    return updated;
  }

  async listTenantMembers(tenantId: string, page: number, limit: number): Promise<PaginatedResult<TenantMembership>> {
    const items = Array.from(this.memberships.values()).filter((m) => m.tenantId === tenantId);
    return {
      items: items.slice((page - 1) * limit, page * limit),
      pagination: { page, limit, total: items.length, totalPages: Math.max(1, Math.ceil(items.length / limit)) },
    };
  }

  async listTenantActivity(tenantId: string, page: number, limit: number): Promise<PaginatedResult<ActivityEvent>> {
    const items = this.activity.get(tenantId) ?? [];
    return {
      items: items.slice((page - 1) * limit, page * limit),
      pagination: { page, limit, total: items.length, totalPages: Math.max(1, Math.ceil(items.length / limit)) },
    };
  }

  async recordActivityEvent(tenantId: string, actorId: string, action: string, summary: string): Promise<ActivityEvent> {
    const evt: ActivityEvent = {
      id: `act_${crypto.randomBytes(6).toString('hex')}`,
      tenantId,
      actorId,
      action,
      summary,
      createdAt: new Date().toISOString(),
    };
    const list = this.activity.get(tenantId) ?? [];
    this.activity.set(tenantId, [evt, ...list]);
    return evt;
  }

  async listWhatsAppAccounts(tenantId: string): Promise<WhatsAppAccountSummary[]> {
    return this.whatsappAccounts.get(tenantId) ?? [];
  }

  async getWhatsAppAccountById(tenantId: string, accountId: string): Promise<WhatsAppAccountSummary | null> {
    return (this.whatsappAccounts.get(tenantId) ?? []).find((a) => a.id === accountId) ?? null;
  }

  async listWhatsAppPhoneNumbers(tenantId: string, accountId: string): Promise<WhatsAppPhoneNumberSummary[]> {
    return (this.whatsappPhones.get(tenantId) ?? []).filter((p) => p.whatsappAccountId === accountId);
  }

  async listTenantWhatsAppPhoneNumbers(tenantId: string): Promise<WhatsAppPhoneNumberSummary[]> {
    return this.whatsappPhones.get(tenantId) ?? [];
  }

  async getTenantPhoneNumberByMetaId(tenantId: string, phoneNumberId: string): Promise<WhatsAppPhoneNumberSummary | null> {
    return (this.whatsappPhones.get(tenantId) ?? []).find((p) => p.phoneNumberId === phoneNumberId) ?? null;
  }

  async getEncryptedWhatsAppCredential(tenantId: string, accountId: string): Promise<EncryptedWhatsAppCredentialRecord | null> {
    return this.whatsappCredentials.get(`${tenantId}_${accountId}`) ?? null;
  }

  async resolveTenantByMetaAssets(params: { wabaId?: string | null; phoneNumberId?: string | null }) {
    for (const [tenantId, phones] of this.whatsappPhones.entries()) {
      const match = phones.find((p) => p.phoneNumberId === params.phoneNumberId);
      if (match) return { tenantId, whatsappAccountId: match.whatsappAccountId };
    }
    return null;
  }

  async recordWebhookEvent(input: RecordWebhookEventInput) {
    const dup = this.webhookEvents.find((e) => e.eventId === input.eventId);
    if (dup) return { event: dup, duplicate: true };
    const event: WebhookEventRecord = {
      id: `whk_${crypto.randomBytes(6).toString('hex')}`,
      tenantId: input.tenantId,
      whatsappAccountId: input.whatsappAccountId,
      eventType: input.eventType,
      eventCategory: input.eventCategory,
      eventId: input.eventId,
      wabaId: input.wabaId,
      phoneNumberId: input.phoneNumberId,
      matched: input.matched,
      processingStatus: input.processingStatus,
      payloadSummary: input.payloadSummary,
      errorMessage: input.errorMessage ?? null,
      receivedAt: new Date().toISOString(),
      processedAt: new Date().toISOString(),
    };
    this.webhookEvents.unshift(event);
    return { event, duplicate: false };
  }
}

function createTestEnv() {
  return validateEnv({
    NODE_ENV: 'test',
    PORT: '3000',
    WEB_PORT: '3000',
    API_PORT: '4000',
    CREDENTIAL_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    META_WEBHOOK_VERIFY_TOKEN: 'verify_secret',
    META_WEBHOOK_APP_SECRET: 'app_webhook_secret',
    GEMINI_API_KEY: 'test-gemini-key',
  });
}

function signMetaPayload(body: string, appSecret: string): string {
  const sig = crypto.createHmac('sha256', appSecret).update(body).digest('hex');
  return `sha256=${sig}`;
}

function createCrmTestSetup() {
  const store = new CrmInMemoryStore();
  const envConfig = createTestEnv();

  const textCalls: SendWhatsAppTextParams[] = [];
  const templateCalls: SendWhatsAppTemplateParams[] = [];
  const interactiveCalls: SendWhatsAppInteractiveParams[] = [];

  const mockCloudApiClient: IWhatsAppCloudApiClient = {
    async sendTextMessage(params) {
      textCalls.push(params);
      return { metaMessageId: `wamid.out.${textCalls.length}`, waId: params.to };
    },
    async sendTemplateMessage(params) {
      templateCalls.push(params);
      return { metaMessageId: `wamid.tpl.${templateCalls.length}`, waId: params.to };
    },
    async sendInteractiveMessage(params) {
      interactiveCalls.push(params);
      return { metaMessageId: `wamid.int.${interactiveCalls.length}`, waId: params.to };
    },
  };

  const mockGeminiAdapter: AIProviderAdapter = {
    providerId: 'gemini',
    async generateResponse(req) {
      return {
        provider: 'gemini',
        modelId: req.modelId,
        text: `AI Reply: ${req.userMessage.slice(0, 40)}`,
        inputTokens: 30,
        outputTokens: 15,
        finishReason: 'stop',
        latencyMs: 10,
      };
    },
  };

  const verifyIdToken = async (token: string): Promise<VerifiedToken> => {
    const uid = token.replace('token_', '') || 'user_a';
    return {
      uid,
      email: `${uid}@example.com`,
      email_verified: true,
      name: uid,
    } as unknown as VerifiedToken;
  };

  const app = createApiApp({
    envConfig,
    store,
    verifyIdToken,
    cloudApiClient: mockCloudApiClient,
    aiAdapters: { gemini: mockGeminiAdapter },
  });

  return { app, store, envConfig, textCalls, templateCalls, interactiveCalls };
}

async function seedTenantWithPhone(
  app: ReturnType<typeof createApiApp>,
  store: CrmInMemoryStore,
  envConfig: ReturnType<typeof createTestEnv>,
  uid: string,
  metaPhoneId: string,
) {
  await request(app)
    .post('/api/v1/users/bootstrap')
    .set('Authorization', `Bearer token_${uid}`)
    .send({ fullName: `Owner ${uid}`, businessName: `Business ${uid}` })
    .expect(201);

  const tenantId = `ten_${uid}`;
  const now = new Date().toISOString();
  const accountId = `waba_acc_${uid}`;
  const phoneInternalId = `ph_${uid}`;

  store.whatsappAccounts.set(tenantId, [
    {
      id: accountId,
      tenantId,
      wabaId: `waba_${uid}`,
      businessPortfolioId: `bp_${uid}`,
      displayName: `WA ${uid}`,
      phoneNumber: '+1 555 888 0000',
      phoneNumberId: metaPhoneId,
      status: 'connected',
      connectedAt: now,
      disconnectedAt: null,
      lastValidatedAt: now,
      errorMessage: null,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  store.whatsappPhones.set(tenantId, [
    {
      id: phoneInternalId,
      tenantId,
      whatsappAccountId: accountId,
      phoneNumberId: metaPhoneId,
      displayPhoneNumber: '+1 555 888 0000',
      verifiedName: `Business ${uid}`,
      qualityRating: 'GREEN',
      codeVerificationStatus: 'VERIFIED',
      status: 'verified',
      registrationStatus: 'registered',
      pinRequired: false,
      lastRegisteredAt: now,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  const enc = encryptCredential('meta-live-token-secret', envConfig.CREDENTIAL_ENCRYPTION_KEY);
  store.whatsappCredentials.set(`${tenantId}_${accountId}`, {
    id: `cred_${uid}`,
    tenantId,
    whatsappAccountId: accountId,
    encryptedAccessToken: enc.ciphertext,
    encryptionIv: enc.iv,
    encryptionAuthTag: enc.authTag,
    encryptionAlgorithm: 'aes-256-gcm',
    encryptionKeyVersion: 'v1',
    tokenType: 'bearer',
    tokenExpiresAt: null,
    lastValidatedAt: now,
    revokedAt: null,
    createdAt: now,
    updatedAt: now,
  });

  return { tenantId, phoneInternalId, metaPhoneId, token: `token_${uid}` };
}

function addTenantMember(
  store: CrmInMemoryStore,
  tenantId: string,
  uid: string,
  role: TenantMembership['role'],
  fullName: string,
) {
  const now = new Date().toISOString();
  store.users.set(uid, {
    id: uid,
    firebaseUid: uid,
    email: `${uid}@example.com`,
    emailVerified: true,
    fullName,
    avatarUrl: null,
    role,
    status: 'active',
    defaultTenantId: tenantId,
    lastLoginAt: now,
    profileUpdatedAt: null,
    createdAt: now,
    updatedAt: now,
  });
  store.memberships.set(`${tenantId}:${uid}`, {
    id: uid,
    tenantId,
    userId: uid,
    role,
    email: `${uid}@example.com`,
    fullName,
    invitationStatus: 'active',
    joinedAt: now,
    createdAt: now,
  });
}

describe('Phase 8 — Complete Contact Management & CRM System', () => {
  afterEach(() => {
    // fresh in-memory stores per test
  });

  it('1. Contact CRUD, phone normalization, duplicate phone prevention, archive/restore & delete RBAC', async () => {
    const { app, store, envConfig } = createCrmTestSetup();
    const { tenantId, token } = await seedTenantWithPhone(app, store, envConfig, 'crm_u1', '1001');
    addTenantMember(store, tenantId, 'crm_agent1', 'agent', 'Agent One');

    const created = await request(app)
      .post('/api/v1/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({
        phoneNumber: '+1 (415) 555-0199',
        displayName: 'Maya Lin',
        email: 'maya@acme.io',
        companyName: 'Acme Corp',
        source: 'manual',
        location: 'San Francisco, CA',
        leadStatus: 'QUALIFIED',
        optInStatus: 'opted_in',
      })
      .expect(201);

    const contact = created.body.data.contact;
    expect(contact.phoneNumber).toBe('+14155550199');
    expect(contact.waId).toBe('14155550199');
    expect(contact.leadStatus).toBe('QUALIFIED');

    // Duplicate phone in different format must fail with 409 DUPLICATE_CONTACT_PHONE
    const dup = await request(app)
      .post('/api/v1/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({
        phoneNumber: '001 415 555 0199',
        displayName: 'Duplicate Maya',
      })
      .expect(409);
    expect(dup.body.error.code).toBe('DUPLICATE_CONTACT_PHONE');

    // Update contact + assign owner
    const updated = await request(app)
      .patch(`/api/v1/contacts/${contact.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        companyName: 'Acme Global',
        assignedAgentId: 'crm_agent1',
      })
      .expect(200);
    expect(updated.body.data.contact.companyName).toBe('Acme Global');
    expect(updated.body.data.contact.assignedAgentName).toBe('Agent One');

    // Archive & verify stats track archived
    const archived = await request(app)
      .post(`/api/v1/contacts/${contact.id}/archive`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(archived.body.data.contact.archivedAt).toBeTruthy();

    const statsRes = await request(app)
      .get('/api/v1/contacts/stats')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(statsRes.body.data.stats.archived).toBe(1);

    // Restore
    const restored = await request(app)
      .post(`/api/v1/contacts/${contact.id}/restore`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(restored.body.data.contact.archivedAt).toBeNull();

    // Agent cannot hard delete (403)
    await request(app)
      .delete(`/api/v1/contacts/${contact.id}`)
      .set('Authorization', 'Bearer token_crm_agent1')
      .expect(403);

    // Owner can hard delete (200)
    await request(app)
      .delete(`/api/v1/contacts/${contact.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    await request(app)
      .get(`/api/v1/contacts/${contact.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
  });

  it('2. Search, filtering, sorting, pagination & strict cross-tenant isolation', async () => {
    const { app, store, envConfig } = createCrmTestSetup();
    const tenantA = await seedTenantWithPhone(app, store, envConfig, 'crm_ta', '2001');
    const tenantB = await seedTenantWithPhone(app, store, envConfig, 'crm_tb', '2002');

    const c1 = await request(app)
      .post('/api/v1/contacts')
      .set('Authorization', `Bearer ${tenantA.token}`)
      .send({
        phoneNumber: '+14155551001',
        displayName: 'Alpha Buyer',
        companyName: 'Alpha Holdings',
        leadStatus: 'QUALIFIED',
        source: 'whatsapp',
        optInStatus: 'opted_in',
        tags: ['enterprise', 'vip'],
      })
      .expect(201);

    await request(app)
      .post('/api/v1/contacts')
      .set('Authorization', `Bearer ${tenantA.token}`)
      .send({
        phoneNumber: '+14155551002',
        displayName: 'Beta Prospect',
        companyName: 'Beta LLC',
        leadStatus: 'NEW',
        source: 'csv_import',
        optInStatus: 'unknown',
        tags: ['newsletter'],
      })
      .expect(201);

    const cAId = c1.body.data.contact.id;

    // Filter by leadStatus + tags
    const filtered = await request(app)
      .get('/api/v1/contacts')
      .query({ leadStatus: 'QUALIFIED', tags: 'vip', search: 'Alpha' })
      .set('Authorization', `Bearer ${tenantA.token}`)
      .expect(200);
    expect(filtered.body.data.items.length).toBe(1);
    expect(filtered.body.data.items[0].id).toBe(cAId);

    // Pagination check
    const page1 = await request(app)
      .get('/api/v1/contacts')
      .query({ page: 1, limit: 1, sortBy: 'name', sortDir: 'asc' })
      .set('Authorization', `Bearer ${tenantA.token}`)
      .expect(200);
    expect(page1.body.data.items.length).toBe(1);
    expect(page1.body.data.pagination.total).toBe(2);
    expect(page1.body.data.pagination.totalPages).toBe(2);

    // Tenant B must NEVER access Tenant A contacts, notes, or delete them
    await request(app)
      .get(`/api/v1/contacts/${cAId}`)
      .set('Authorization', `Bearer ${tenantB.token}`)
      .expect(404);

    await request(app)
      .patch(`/api/v1/contacts/${cAId}`)
      .set('Authorization', `Bearer ${tenantB.token}`)
      .send({ displayName: 'Tampered' })
      .expect(404);

    await request(app)
      .post(`/api/v1/contacts/${cAId}/notes`)
      .set('Authorization', `Bearer ${tenantB.token}`)
      .send({ content: 'Cross-tenant snooping' })
      .expect(404);

    await request(app)
      .delete(`/api/v1/contacts/${cAId}`)
      .set('Authorization', `Bearer ${tenantB.token}`)
      .expect(404);

    const tenantBList = await request(app)
      .get('/api/v1/contacts')
      .set('Authorization', `Bearer ${tenantB.token}`)
      .expect(200);
    expect(tenantBList.body.data.items.length).toBe(0);
  });

  it('3. Tags CRUD, slug generation, contact assignment/removal & contact counts', async () => {
    const { app, store, envConfig } = createCrmTestSetup();
    const { token } = await seedTenantWithPhone(app, store, envConfig, 'crm_tags', '3001');

    const tagRes = await request(app)
      .post('/api/v1/contact-tags')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'High Value', color: '#047857' })
      .expect(201);
    const tagId = tagRes.body.data.tag.id;
    expect(tagRes.body.data.tag.slug).toBe('high-value');

    const contactRes = await request(app)
      .post('/api/v1/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({ phoneNumber: '+14155552001', displayName: 'Tag Target' })
      .expect(201);
    const contactId = contactRes.body.data.contact.id;

    // Assign both existing tagId and auto-created tagNames
    const assigned = await request(app)
      .post(`/api/v1/contacts/${contactId}/tags`)
      .set('Authorization', `Bearer ${token}`)
      .send({ tagIds: [tagId], tagNames: ['Warm Lead'] })
      .expect(200);
    expect(assigned.body.data.contact.tags).toEqual(expect.arrayContaining(['High Value', 'Warm Lead']));

    const tagsList = await request(app)
      .get('/api/v1/contact-tags')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const hv = tagsList.body.data.tags.find((t: { id: string }) => t.id === tagId);
    expect(hv.contactCount).toBe(1);

    // Remove tag
    const removed = await request(app)
      .delete(`/api/v1/contacts/${contactId}/tags/${tagId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(removed.body.data.contact.tags).not.toContain('High Value');
    expect(removed.body.data.contact.tags).toContain('Warm Lead');
  });

  it('4. Custom fields CRUD & strict type validation on contacts', async () => {
    const { app, store, envConfig } = createCrmTestSetup();
    const { token } = await seedTenantWithPhone(app, store, envConfig, 'crm_cf', '4001');

    await request(app)
      .post('/api/v1/contact-custom-fields')
      .set('Authorization', `Bearer ${token}`)
      .send({
        label: 'Annual Budget',
        fieldKey: 'annual_budget',
        fieldType: 'number',
        required: true,
      })
      .expect(201);

    await request(app)
      .post('/api/v1/contact-custom-fields')
      .set('Authorization', `Bearer ${token}`)
      .send({
        label: 'Plan Tier',
        fieldKey: 'plan_tier',
        fieldType: 'single_select',
        options: ['Starter', 'Growth', 'Enterprise'],
      })
      .expect(201);

    // Missing required field fails
    await request(app)
      .post('/api/v1/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({
        phoneNumber: '+14155553001',
        displayName: 'Missing Required',
      })
      .expect(400);

    // Wrong type for number fails
    await request(app)
      .post('/api/v1/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({
        phoneNumber: '+14155553001',
        displayName: 'Bad Number',
        customFields: { annual_budget: 'not-a-number' },
      })
      .expect(400);

    // Invalid option for single_select fails
    await request(app)
      .post('/api/v1/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({
        phoneNumber: '+14155553001',
        displayName: 'Bad Option',
        customFields: { annual_budget: 25000, plan_tier: 'UltraInvalid' },
      })
      .expect(400);

    // Valid creation passes
    const valid = await request(app)
      .post('/api/v1/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({
        phoneNumber: '+14155553001',
        displayName: 'Valid CF Contact',
        customFields: { annual_budget: 50000, plan_tier: 'Enterprise' },
      })
      .expect(201);
    expect(valid.body.data.contact.customFields.annual_budget).toBe(50000);
    expect(valid.body.data.contact.customFields.plan_tier).toBe('Enterprise');
  });

  it('5. Pipeline stages & moving lead status across Kanban columns', async () => {
    const { app, store, envConfig } = createCrmTestSetup();
    const { token } = await seedTenantWithPhone(app, store, envConfig, 'crm_pipe', '5001');

    const contactRes = await request(app)
      .post('/api/v1/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({ phoneNumber: '+14155554001', displayName: 'Pipeline Lead', leadStatus: 'NEW' })
      .expect(201);
    const contactId = contactRes.body.data.contact.id;

    // Customize stages (adding PROPOSAL stage)
    await request(app)
      .put('/api/v1/contact-pipeline/statuses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        stages: [
          { key: 'NEW', label: 'Inbound Lead', color: '#64748b', order: 0, isDefault: true },
          { key: 'CONTACTED', label: 'Contacted', color: '#2563eb', order: 1 },
          { key: 'QUALIFIED', label: 'Qualified', color: '#7c3aed', order: 2 },
          { key: 'PROPOSAL', label: 'Proposal Sent', color: '#d97706', order: 3 },
          { key: 'CUSTOMER', label: 'Customer', color: '#059669', order: 4 },
          { key: 'LOST', label: 'Closed Lost', color: '#dc2626', order: 5 },
        ],
      })
      .expect(200);

    // Move contact to PROPOSAL
    await request(app)
      .patch(`/api/v1/contacts/${contactId}/lead-status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ leadStatus: 'PROPOSAL' })
      .expect(200);

    const pipelineRes = await request(app)
      .get('/api/v1/contact-pipeline')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const proposalCol = pipelineRes.body.data.columns.find(
      (c: { stage: { key: string } }) => c.stage.key === 'PROPOSAL',
    );
    expect(proposalCol.stage.label).toBe('Proposal Sent');
    expect(proposalCol.count).toBe(1);
    expect(proposalCol.contacts[0].id).toBe(contactId);
  });

  it('6. Dynamic segments evaluate AND/OR rules accurately across attributes & tags', async () => {
    const { app, store, envConfig } = createCrmTestSetup();
    const { token } = await seedTenantWithPhone(app, store, envConfig, 'crm_seg', '6001');

    await request(app)
      .post('/api/v1/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({
        phoneNumber: '+14155555001',
        displayName: 'VIP Qualified OptedIn',
        leadStatus: 'QUALIFIED',
        optInStatus: 'opted_in',
        tags: ['vip'],
      })
      .expect(201);

    await request(app)
      .post('/api/v1/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({
        phoneNumber: '+14155555002',
        displayName: 'VIP OptedOut',
        leadStatus: 'QUALIFIED',
        optInStatus: 'opted_out',
        tags: ['vip'],
      })
      .expect(201);

    const segRes = await request(app)
      .post('/api/v1/contact-segments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Qualified Opted-In VIPs',
        description: 'Ready for broadcast',
        filterRules: {
          logic: 'AND',
          conditions: [
            { id: 'c1', field: 'leadStatus', operator: 'equals', value: 'QUALIFIED' },
            { id: 'c2', field: 'optInStatus', operator: 'equals', value: 'opted_in' },
            { id: 'c3', field: 'tag', operator: 'contains', value: 'vip' },
          ],
        },
      })
      .expect(201);
    const segmentId = segRes.body.data.segment.id;

    const listRes = await request(app)
      .get('/api/v1/contact-segments')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(listRes.body.data.segments[0].contactCount).toBe(1);

    const segContacts = await request(app)
      .get(`/api/v1/contact-segments/${segmentId}/contacts`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(segContacts.body.data.result.items.length).toBe(1);
    expect(segContacts.body.data.result.items[0].displayName).toBe('VIP Qualified OptedIn');
  });

  it('7. CSV import preview & execution (skip/update) + OWASP formula-safe CSV export', async () => {
    const { app, store, envConfig } = createCrmTestSetup();
    const { token } = await seedTenantWithPhone(app, store, envConfig, 'crm_csv', '7001');

    await request(app)
      .post('/api/v1/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({
        phoneNumber: '+14155556001',
        displayName: 'Existing Contact',
        companyName: 'Old Co',
      })
      .expect(201);

    const csvContent = [
      'name,phone,email,company,lead_status,tags',
      '"Existing Contact","+1 415 555 6001","updated@co.io","New Co","QUALIFIED","vip;renew"',
      '"=cmd|\' /C calc\'!A0","+1 415 555 6002","danger@co.io","Evil","NEW","test"',
      '"Bad Phone","not-a-phone","bad@co.io","Bad","NEW",""',
    ].join('\n');

    const columnMapping = {
      name: 'displayName',
      phone: 'phoneNumber',
      email: 'email',
      company: 'companyName',
      lead_status: 'leadStatus',
      tags: 'tags',
    };

    // Dry run preview does not mutate records
    const previewRes = await request(app)
      .post('/api/v1/contacts/import')
      .set('Authorization', `Bearer ${token}`)
      .send({
        csvContent,
        fileName: 'leads.csv',
        duplicateMode: 'update',
        dryRun: true,
        columnMapping,
      })
      .expect(200);

    expect(previewRes.body.data.dryRun).toBe(true);
    expect(previewRes.body.data.totalRows).toBe(3);
    expect(previewRes.body.data.validRows).toBe(2);
    expect(previewRes.body.data.invalidRows).toBe(1);

    // Execute real import
    const execRes = await request(app)
      .post('/api/v1/contacts/import')
      .set('Authorization', `Bearer ${token}`)
      .send({
        csvContent,
        fileName: 'leads.csv',
        duplicateMode: 'update',
        dryRun: false,
        columnMapping,
      })
      .expect(201);

    const jobId = execRes.body.data.job.id;
    expect(execRes.body.data.job.status).toBe('completed');
    expect(execRes.body.data.job.updatedCount).toBe(1);
    expect(execRes.body.data.job.createdCount).toBe(1);
    expect(execRes.body.data.job.failedCount).toBe(1);

    const jobDetail = await request(app)
      .get(`/api/v1/contacts/import/${jobId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(jobDetail.body.data.rows.length).toBe(3);
    expect(jobDetail.body.data.rows.find((r: { status: string }) => r.status === 'failed')).toBeTruthy();

    // CSV export must neutralize OWASP formula injection (`=`, `+`, `-`, `@`)
    const exportRes = await request(app)
      .get('/api/v1/contacts/export')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(exportRes.headers['content-type']).toContain('text/csv');
    expect(exportRes.text).toContain("'=cmd|");
    expect(exportRes.text).toContain('New Co');
  });

  it('8. Consent & block independence from CRM lead status + WhatsAppPolicyService enforcement', async () => {
    const { app, store, envConfig } = createCrmTestSetup();
    const { tenantId, phoneInternalId, token } = await seedTenantWithPhone(
      app,
      store,
      envConfig,
      'crm_consent',
      '8001',
    );

    const contactRes = await request(app)
      .post('/api/v1/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({
        phoneNumber: '+14155557001',
        displayName: 'OptOut Tester',
        leadStatus: 'QUALIFIED',
        optInStatus: 'opted_in',
      })
      .expect(201);
    const contactId = contactRes.body.data.contact.id;

    // Opt out contact
    await request(app)
      .patch(`/api/v1/contacts/${contactId}/consent`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        optInStatus: 'opted_out',
        optOutReason: 'Customer typed STOP',
        optInSource: 'whatsapp_stop',
      })
      .expect(200);

    // Changing CRM leadStatus to CUSTOMER must NOT clear opted_out!
    const moved = await request(app)
      .patch(`/api/v1/contacts/${contactId}/lead-status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ leadStatus: 'CUSTOMER' })
      .expect(200);
    expect(moved.body.data.contact.leadStatus).toBe('CUSTOMER');
    expect(moved.body.data.contact.optInStatus).toBe('opted_out');

    // Create conversation for this opted-out contact & verify outbound message is blocked (422)
    const conv = await store.findOrCreateWhatsAppConversation({
      tenantId,
      whatsappPhoneNumberId: phoneInternalId,
      contactPhoneNumber: '+14155557001',
      contactId,
      botId: null,
      isInboundCustomerMessage: true,
      lastInboundMessageAt: new Date().toISOString(),
      serviceWindowExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });

    const sendRes = await request(app)
      .post(`/api/v1/conversations/${conv.id}/messages`)
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'text', content: 'Hello again' })
      .expect(403);
    expect(sendRes.body.error.code).toBe('CONTACT_OPTED_OUT');
  });

  it('9. Contact notes, chronological activity timeline & unified profile aggregation', async () => {
    const { app, store, envConfig } = createCrmTestSetup();
    const { phoneInternalId, metaPhoneId, token } = await seedTenantWithPhone(
      app,
      store,
      envConfig,
      'crm_timeline',
      '9001',
    );

    const contactRes = await request(app)
      .post('/api/v1/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({
        phoneNumber: '+14155558001',
        displayName: 'Timeline Customer',
      })
      .expect(201);
    const contactId = contactRes.body.data.contact.id;

    await request(app)
      .post(`/api/v1/contacts/${contactId}/notes`)
      .set('Authorization', `Bearer ${token}`)
      .send({ content: 'Interested in 50 seats Q4 contract.' })
      .expect(201);

    await request(app)
      .patch(`/api/v1/contacts/${contactId}/lead-status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ leadStatus: 'CONTACTED' })
      .expect(200);

    // Simulate inbound WhatsApp webhook message from this contact
    const inboundPayload = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'waba_crm_timeline',
          changes: [
            {
              field: 'messages',
              value: {
                messaging_product: 'whatsapp',
                metadata: { phone_number_id: metaPhoneId, display_phone_number: '+15558880000' },
                contacts: [{ wa_id: '14155558001', profile: { name: 'Timeline Customer' } }],
                messages: [
                  {
                    from: '14155558001',
                    id: 'wamid.crm.timeline.1',
                    timestamp: String(Math.floor(Date.now() / 1000)),
                    type: 'text',
                    text: { body: 'Can you send the invoice?' },
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    await request(app)
      .post('/api/v1/webhooks/meta/whatsapp')
      .set('X-Hub-Signature-256', signMetaPayload(inboundPayload, envConfig.META_WEBHOOK_APP_SECRET))
      .set('Content-Type', 'application/json')
      .send(inboundPayload)
      .expect(200);
    await (app.locals.whatsappQueueService as WhatsAppQueueService).waitForIdle();

    const profileRes = await request(app)
      .get(`/api/v1/contacts/${contactId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const bundle = profileRes.body.data;
    expect(bundle.contact.id).toBe(contactId);
    expect(bundle.notes.length).toBe(1);
    expect(bundle.notes[0].content).toContain('50 seats');
    expect(bundle.conversations.length).toBe(1);
    expect(bundle.conversations[0].conversation.whatsappPhoneNumberId).toBe(phoneInternalId);
    const activityTypes = bundle.activities.map((a: { activityType: string }) => a.activityType);
    expect(activityTypes).toEqual(
      expect.arrayContaining(['created', 'note_added', 'lead_status_changed', 'whatsapp_message']),
    );
  });
});
