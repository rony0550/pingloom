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
import { assertSafePublicHttpUrl } from '../modules/knowledge-base/knowledge-rag.ts';
import type { BootstrapInput, DataStore } from '../services/datastore.interface.ts';
import { InMemoryDataStore } from './inMemoryDataStore.ts';

class KbInMemoryStore extends InMemoryDataStore implements DataStore {
  protected override async resolveAuthToken(): Promise<string | null> {
    return null;
  }

  public users = new Map<string, UserProfile>();
  public tenants = new Map<string, TenantWorkspace>();
  public override memberships = new Map<string, TenantMembership>();

  async getUserByUid(uid: string): Promise<UserProfile | null> {
    return this.users.get(uid) ?? null;
  }

  async syncUserLoginState(uid: string): Promise<UserProfile | null> {
    return this.users.get(uid) ?? null;
  }

  override async bootstrapUserAndTenant(input: BootstrapInput): Promise<{
    user: UserProfile;
    tenant: TenantWorkspace;
    membership: TenantMembership;
    notificationPreferences: any;
    created: boolean;
  }> {
    const tenantId = `ten_${input.firebaseUid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 14)}`;
    const now = new Date().toISOString();
    const user: UserProfile = {
      id: input.firebaseUid,
      firebaseUid: input.firebaseUid,
      email: input.email,
      emailVerified: input.emailVerified,
      fullName: input.fullName,
      avatarUrl: null,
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
      name: `${input.fullName} Workspace`,
      slug: tenantId,
      businessName: input.fullName,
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
    this.users.set(uidKey(user.firebaseUid), user);
    this.tenants.set(tenant.id, tenant);
    this.memberships.set(`${tenantId}:${user.firebaseUid}`, membership);
    return {
      user,
      tenant,
      membership,
      notificationPreferences: await this.getNotificationPreferences(input.firebaseUid, ''),
      created: true,
    };
  }

  async getTenantById(tenantId: string): Promise<TenantWorkspace | null> {
    return this.tenants.get(tenantId) ?? null;
  }

  async getTenantMembership(tenantId: string, userId: string): Promise<TenantMembership | null> {
    return this.memberships.get(`${tenantId}:${userId}`) ?? null;
  }
}

function uidKey(uid: string) {
  return uid;
}

function createKbTestContext() {
  const store = new KbInMemoryStore();
  const envConfig = validateEnv({
    SUPABASE_JWT_SECRET: 'test-kb-project',
    META_APP_SECRET: 'test_meta_app_secret_32_characters_ok',
    META_WEBHOOK_VERIFY_TOKEN: 'verify_token_123',
    CREDENTIAL_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
  });

  const verifyIdToken = async (token: string): Promise<VerifiedToken> => {
    const [uid, role = 'owner', email = 'kb@example.com'] = token.split(':');
    return {
      uid,
      email,
      name: `User ${uid}`,
      email_verified: true,
      auth_time: Math.floor(Date.now() / 1000),
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
      aud: 'test-kb-project',
      iss: 'https://securetoken.google.com/test-kb-project',
      sub: uid,
      role,
      firebase: { identities: {}, sign_in_provider: 'password' },
    } as unknown as VerifiedToken;
  };

  const app = createApiApp({ envConfig, store, verifyIdToken });
  return { store, app };
}

describe('Phase 6 — Knowledge Base & Grounded RAG Engine', () => {
  it('1. Rejects unsafe/private URLs to prevent SSRF in URL knowledge sources', async () => {
    await expect(assertSafePublicHttpUrl('http://localhost:3000/secret')).rejects.toThrow();
    await expect(assertSafePublicHttpUrl('http://127.0.0.1/api/v1/health')).rejects.toThrow();
    await expect(assertSafePublicHttpUrl('http://169.254.169.254/latest/meta-data')).rejects.toThrow();
    await expect(assertSafePublicHttpUrl('http://192.168.1.10/internal')).rejects.toThrow();
    await expect(assertSafePublicHttpUrl('ftp://example.com/file.txt')).rejects.toThrow();
  });

  it('2. Performs real chunking, similarity ranking, bot RAG assignment, and cleanup without fake seed strings', async () => {
    const { store, app } = createKbTestContext();
    const boot = await store.bootstrapUserAndTenant({
      firebaseUid: 'kb_owner_1',
      email: 'kb@example.com',
      emailVerified: true,
      fullName: 'KB Owner',
      avatarUrl: null,
    });
    const authHeader = 'Bearer kb_owner_1:owner:kb@example.com';

    // 1. Fresh tenant starts with 0 KBs (no fake General Business FAQs seeded)
    const emptyList = await request(app).get('/api/v1/knowledge-bases').set('Authorization', authHeader);
    expect(emptyList.status).toBe(200);
    expect(emptyList.body.data.knowledgeBases).toEqual([]);

    // 2. Create Knowledge Base
    const createKb = await request(app)
      .post('/api/v1/knowledge-bases')
      .set('Authorization', authHeader)
      .send({
        name: 'Store Policies & Warranty',
        description: 'Official return, refund, and warranty policies',
        category: 'policies',
      });
    expect(createKb.status).toBe(201);
    const kbId = createKb.body.data.knowledgeBase.id;

    // 3. Add two distinct sources
    const refundSource = await request(app)
      .post(`/api/v1/knowledge-bases/${kbId}/sources`)
      .set('Authorization', authHeader)
      .send({
        title: 'Refund & Return Policy',
        type: 'txt',
        rawContent:
          'Customers may request a full refund within 14 days of delivery if the product seal is unopened. Refunds are processed to the original payment method within 5 business days.',
      });
    expect(refundSource.status).toBe(201);
    expect(refundSource.body.data.source.chunkCount).toBeGreaterThanOrEqual(1);

    const warrantySource = await request(app)
      .post(`/api/v1/knowledge-bases/${kbId}/sources`)
      .set('Authorization', authHeader)
      .send({
        title: 'Hardware Warranty',
        type: 'txt',
        rawContent:
          'All smart thermostats carry a 24-month manufacturer hardware warranty covering battery and Wi-Fi radio defects.',
      });
    expect(warrantySource.status).toBe(201);

    // 4. Semantic + lexical search ranks the Refund source highest for refund questions
    const searchRes = await request(app)
      .post(`/api/v1/knowledge-bases/${kbId}/search`)
      .set('Authorization', authHeader)
      .send({
        query: 'How many days do I have to ask for a refund?',
        similarityThreshold: 0.15,
        topK: 3,
      });
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.results.length).toBeGreaterThanOrEqual(1);
    expect(searchRes.body.data.results[0].sourceName).toBe('Refund & Return Policy');
    expect(searchRes.body.data.results[0].content).toContain('14 days');

    // Unrelated query yields empty list at strict threshold
    const noMatchRes = await request(app)
      .post(`/api/v1/knowledge-bases/${kbId}/search`)
      .set('Authorization', authHeader)
      .send({
        query: 'quantum superconductor propulsion schematics',
        similarityThreshold: 0.5,
        topK: 3,
      });
    expect(noMatchRes.status).toBe(200);
    expect(noMatchRes.body.data.results).toEqual([]);

    // 5. Bot with no KB linked gets [] instead of fake context
    const unassignedCtx = await store.getRelevantKnowledgeContext(
      boot.tenant.id,
      'bot_kb_test_1',
      'What is the warranty period?',
    );
    expect(unassignedCtx).toEqual([]);

    // 6. Link KB to bot and verify grounded RAG retrieval
    const assignRes = await request(app)
      .post('/api/v1/ai-bots/bot_kb_test_1/knowledge-bases')
      .set('Authorization', authHeader)
      .send({
        knowledgeBaseId: kbId,
        enabled: true,
        similarityThreshold: 0.15,
        topK: 2,
      });
    expect(assignRes.status).toBe(201);
    expect(assignRes.body.data.assignment.knowledgeBaseId).toBe(kbId);

    const groundedCtx = await store.getRelevantKnowledgeContext(
      boot.tenant.id,
      'bot_kb_test_1',
      'smart thermostat hardware warranty',
    );
    expect(groundedCtx.length).toBeGreaterThanOrEqual(1);
    expect(groundedCtx[0]).toContain('24-month manufacturer hardware warranty');

    // 7. Deleting KB removes it and bot link cleanly
    const delRes = await request(app)
      .delete(`/api/v1/knowledge-bases/${kbId}`)
      .set('Authorization', authHeader);
    expect(delRes.status).toBe(200);

    const listAfterDel = await request(app).get('/api/v1/knowledge-bases').set('Authorization', authHeader);
    expect(listAfterDel.body.data.knowledgeBases).toEqual([]);
  });
});
