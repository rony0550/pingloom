import crypto from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { VerifiedToken } from '../config/supabaseAuth.ts';
import { createApiApp } from '../app.ts';
import { validateEnv } from '../config/env.ts';
import { InMemoryDataStore } from './inMemoryDataStore.ts';
import { PayozaApiError, type IPayozaService } from '../modules/billing/payoza.service.ts';
import type { TenantMembership, TenantWorkspace, UserProfile } from '../../../../packages/shared/src/index.ts';

class BillingTestStore extends InMemoryDataStore {
  users = new Map<string, UserProfile>();
  tenants = new Map<string, TenantWorkspace>();
  memberships = new Map<string, TenantMembership>();

  protected override async resolveAuthToken(): Promise<string | null> {
    return null;
  }

  override async getUserByUid(uid: string): Promise<UserProfile | null> {
    return this.users.get(uid) ?? null;
  }

  override async getTenantById(tenantId: string): Promise<TenantWorkspace | null> {
    const t = this.tenants.get(tenantId);
    if (!t) return null;
    const plan = await this.getRuntimePlanOverride(tenantId);
    return plan ? { ...t, subscriptionPlan: plan } : t;
  }

  private async getRuntimePlanOverride(tenantId: string) {
    const orders = await this.listBillingOrders(tenantId);
    const paid = orders.find((o) => o.status === 'paid');
    return paid ? paid.planId : null;
  }

  override async getTenantMembership(
    tenantId: string,
    userId: string,
  ): Promise<TenantMembership | null> {
    return this.memberships.get(`${tenantId}:${userId}`) ?? null;
  }

  override async getPlatformSettings() {
    const now = new Date().toISOString();
    return {
      id: 'global',
      allowNewSignups: true,
      maintenanceMode: false,
      defaultPlan: 'free' as const,
      announcementBanner: '',
      updatedBy: 'system',
      updatedAt: now,
    };
  }
}

function seedFixture() {
  const store = new BillingTestStore();
  const now = new Date().toISOString();

  store.users.set('uid_owner', {
    id: 'uid_owner',
    firebaseUid: 'uid_owner',
    email: 'owner@pingloom.test',
    emailVerified: true,
    fullName: 'Owner User',
    avatarUrl: null,
    role: 'owner',
    status: 'active',
    defaultTenantId: 'ten_a',
    lastLoginAt: now,
    profileUpdatedAt: now,
    createdAt: now,
    updatedAt: now,
  });
  store.users.set('uid_agent', {
    id: 'uid_agent',
    firebaseUid: 'uid_agent',
    email: 'agent@pingloom.test',
    emailVerified: true,
    fullName: 'Agent User',
    avatarUrl: null,
    role: 'agent',
    status: 'active',
    defaultTenantId: 'ten_a',
    lastLoginAt: now,
    profileUpdatedAt: now,
    createdAt: now,
    updatedAt: now,
  });
  store.users.set('uid_other', {
    id: 'uid_other',
    firebaseUid: 'uid_other',
    email: 'other@pingloom.test',
    emailVerified: true,
    fullName: 'Other Tenant Owner',
    avatarUrl: null,
    role: 'owner',
    status: 'active',
    defaultTenantId: 'ten_b',
    lastLoginAt: now,
    profileUpdatedAt: now,
    createdAt: now,
    updatedAt: now,
  });

  store.tenants.set('ten_a', {
    id: 'ten_a',
    name: 'Alpha Studio',
    businessName: 'Alpha Studio',
    slug: 'alpha-studio',
    ownerId: 'uid_owner',
    status: 'active',
    subscriptionPlan: 'free',
    businessEmail: 'owner@pingloom.test',
    website: null,
    country: 'BD',
    timezone: 'Asia/Dhaka',
    createdAt: now,
    updatedAt: now,
  });
  store.tenants.set('ten_b', {
    id: 'ten_b',
    name: 'Beta Co',
    businessName: 'Beta Co',
    slug: 'beta-co',
    ownerId: 'uid_other',
    status: 'active',
    subscriptionPlan: 'free',
    businessEmail: 'other@pingloom.test',
    website: null,
    country: 'US',
    timezone: 'UTC',
    createdAt: now,
    updatedAt: now,
  });

  store.memberships.set('ten_a:uid_owner', {
    id: 'uid_owner',
    tenantId: 'ten_a',
    userId: 'uid_owner',
    role: 'owner',
    email: 'owner@pingloom.test',
    fullName: 'Owner User',
    invitationStatus: 'active',
    joinedAt: now,
    createdAt: now,
  });
  store.memberships.set('ten_a:uid_agent', {
    id: 'uid_agent',
    tenantId: 'ten_a',
    userId: 'uid_agent',
    role: 'agent',
    email: 'agent@pingloom.test',
    fullName: 'Agent User',
    invitationStatus: 'active',
    joinedAt: now,
    createdAt: now,
  });
  store.memberships.set('ten_b:uid_other', {
    id: 'uid_other',
    tenantId: 'ten_b',
    userId: 'uid_other',
    role: 'owner',
    email: 'other@pingloom.test',
    fullName: 'Other Tenant Owner',
    invitationStatus: 'active',
    joinedAt: now,
    createdAt: now,
  });

  const verifyIdToken = async (token: string): Promise<VerifiedToken> => {
    const emailMap: Record<string, string> = {
      uid_owner: 'owner@pingloom.test',
      uid_agent: 'agent@pingloom.test',
      uid_other: 'other@pingloom.test',
    };
    if (!emailMap[token]) throw new Error('Invalid token');
    return {
      uid: token,
      email: emailMap[token],
      email_verified: true,
    } as unknown as VerifiedToken;
  };

  return { store, verifyIdToken };
}

function createFakePayoza(webhookSecret = 'payoza_test_secret_1234567890'): IPayozaService {
  return {
    baseUrl: 'https://payoza.onrender.com',
    websiteId: 'site_buil_studio',
    isWebhookConfigured: () => webhookSecret.length >= 8,
    createCheckoutRequest: vi.fn(async (input) => ({
      success: true,
      request: {
        requestId: `req_${input.orderId}`,
        status: 'awaiting_otp',
        amountMinor: Math.round(Number(input.amountUsd) * 100),
        currency: 'USD',
        expiresAtUtc: new Date(Date.now() + 10 * 60_000).toISOString(),
        otpExpiresAtUtc: new Date(Date.now() + 60_000).toISOString(),
      },
    })),
    verifyOtp: vi.fn(async (requestId, otp) => {
      if (otp === '111111') {
        return {
          success: true,
          verified: true,
          settled: true,
          settlement: {
            attempted: true,
            settled: true,
            paymentId: `pay_${requestId}`,
            transactionId: `txn_${requestId}`,
            receiptNumber: `RCP-2027-001`,
            webhookStatus: 'delivered',
          },
          request: {
            requestId,
            status: 'settled',
            paymentId: `pay_${requestId}`,
            transactionId: `txn_${requestId}`,
            receiptNumber: `RCP-2027-001`,
          },
        };
      }
      if (otp === '222222') {
        return {
          success: true,
          verified: true,
          settled: false,
          settlement: {
            attempted: true,
            settled: false,
            error: 'Insufficient USD wallet balance.',
          },
          request: {
            requestId,
            status: 'awaiting_otp',
          },
        };
      }
      if (otp === '999999') {
        throw new PayozaApiError(400, 'PAYOZA_OTP_ERROR', 'Too many wrong attempts. Request locked.');
      }
      throw new PayozaApiError(400, 'PAYOZA_OTP_ERROR', 'Invalid OTP code.');
    }),
    getCheckoutRequest: vi.fn(async (requestId) => ({
      success: true,
      request: {
        requestId,
        status: 'settled',
        paymentId: `pay_poll_${requestId}`,
        transactionId: `txn_poll_${requestId}`,
        receiptNumber: 'RCP-POLL-009',
      },
    })),
    verifyWebhookSignature: (rawBody, signatureHeader) => {
      if (!webhookSecret || !signatureHeader) return false;
      const provided = signatureHeader.replace(/^sha256=/i, '').trim().toLowerCase();
      const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
      if (provided.length !== expected.length) return false;
      return crypto.timingSafeEqual(Buffer.from(provided, 'hex'), Buffer.from(expected, 'hex'));
    },
  };
}

describe('Payoza (USD Wallet) Billing API', () => {
  it('returns plans with authoritative Payoza metadata and enforces owner/admin RBAC', async () => {
    const { store, verifyIdToken } = seedFixture();
    const payoza = createFakePayoza();
    const app = createApiApp({
      envConfig: validateEnv({ NODE_ENV: 'test', PAYOZA_WEBSITE_ID: 'site_buil_studio' }),
      store,
      verifyIdToken,
      payozaService: payoza,
    });

    const plansRes = await request(app)
      .get('/api/v1/billing/plans')
      .set('Authorization', 'Bearer uid_owner');
    expect(plansRes.status).toBe(200);
    expect(plansRes.body.data.provider).toBe('payoza');
    expect(plansRes.body.data.websiteId).toBe('site_buil_studio');
    expect(plansRes.body.data.plans.find((p: { id: string }) => p.id === 'pro').priceUsd).toBe('25.00');

    // Agent cannot create checkout
    const forbiddenRes = await request(app)
      .post('/api/v1/billing/payoza/checkout')
      .set('Authorization', 'Bearer uid_agent')
      .send({ planId: 'pro' });
    expect(forbiddenRes.status).toBe(403);
  });

  it('creates Payoza checkout, settles via OTP immediately, and handles idempotent webhook replay', async () => {
    const { store, verifyIdToken } = seedFixture();
    const webhookSecret = 'payoza_test_secret_1234567890';
    const payoza = createFakePayoza(webhookSecret);
    const app = createApiApp({
      envConfig: validateEnv({ NODE_ENV: 'test', PAYOZA_WEBHOOK_SECRET: webhookSecret }),
      store,
      verifyIdToken,
      payozaService: payoza,
    });

    const createRes = await request(app)
      .post('/api/v1/billing/payoza/checkout')
      .set('Authorization', 'Bearer uid_owner')
      .send({ planId: 'pro', customerEmail: 'buyer@payoza.test' });
    expect(createRes.status).toBe(201);
    const order = createRes.body.data.order;
    expect(order.amountUsd).toBe('25.00');
    expect(order.status).toBe('awaiting_otp');

    // Cross-tenant cannot verify another workspace's order
    const crossTenant = await request(app)
      .post(`/api/v1/billing/payoza/orders/${order.id}/verify-otp`)
      .set('Authorization', 'Bearer uid_other')
      .send({ otp: '111111' });
    expect(crossTenant.status).toBe(404);

    // Valid OTP settles instantly
    const verifyRes = await request(app)
      .post(`/api/v1/billing/payoza/orders/${order.id}/verify-otp`)
      .set('Authorization', 'Bearer uid_owner')
      .send({ otp: '111111' });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.settled).toBe(true);
    expect(verifyRes.body.data.order.status).toBe('paid');
    expect(verifyRes.body.data.order.receiptNumber).toBe('RCP-2027-001');
    expect(verifyRes.body.data.subscriptionPlan).toBe('pro');

    // Signed webhook replay is idempotent by paymentId
    const webhookPayload = JSON.stringify({
      event: 'payment.succeeded',
      data: {
        orderId: order.id,
        requestId: order.payozaRequestId,
        paymentId: `pay_${order.payozaRequestId}`,
        transactionId: `txn_${order.payozaRequestId}`,
        receiptNumber: 'RCP-2027-001',
        amountMinor: 2500,
      },
    });
    const sig = crypto
      .createHmac('sha256', webhookSecret)
      .update(Buffer.from(webhookPayload, 'utf8'))
      .digest('hex');

    const badSigRes = await request(app)
      .post('/api/v1/webhooks/payoza')
      .set('Content-Type', 'application/json')
      .set('x-payoza-signature', '0'.repeat(64))
      .send(webhookPayload);
    expect(badSigRes.status).toBe(401);

    const goodHookRes = await request(app)
      .post('/api/v1/webhooks/payoza')
      .set('Content-Type', 'application/json')
      .set('x-payoza-signature', `sha256=${sig}`)
      .send(webhookPayload);
    expect(goodHookRes.status).toBe(200);
    expect(goodHookRes.body.data.alreadyActivated).toBe(true);
  });

  it('keeps order awaiting_otp when balance is insufficient and handles OTP lock/errors + polling fallback', async () => {
    const { store, verifyIdToken } = seedFixture();
    const payoza = createFakePayoza();
    const app = createApiApp({
      envConfig: validateEnv({ NODE_ENV: 'test' }),
      store,
      verifyIdToken,
      payozaService: payoza,
    });

    const createRes = await request(app)
      .post('/api/v1/billing/payoza/checkout')
      .set('Authorization', 'Bearer uid_owner')
      .send({ planId: 'enterprise' });
    const order = createRes.body.data.order;
    expect(order.amountUsd).toBe('99.00');

    // Insufficient balance
    const lowBalanceRes = await request(app)
      .post(`/api/v1/billing/payoza/orders/${order.id}/verify-otp`)
      .set('Authorization', 'Bearer uid_owner')
      .send({ otp: '222222' });
    expect(lowBalanceRes.status).toBe(200);
    expect(lowBalanceRes.body.data.settled).toBe(false);
    expect(lowBalanceRes.body.data.order.status).toBe('awaiting_otp');
    expect(lowBalanceRes.body.data.error).toContain('Insufficient USD wallet balance');

    // Wrong OTP 400
    const badOtp = await request(app)
      .post(`/api/v1/billing/payoza/orders/${order.id}/verify-otp`)
      .set('Authorization', 'Bearer uid_owner')
      .send({ otp: '123456' });
    expect(badOtp.status).toBe(400);
    expect(badOtp.body.error.message).toContain('Invalid OTP');

    // Optional polling fallback activates when Payoza reports settled
    const pollRes = await request(app)
      .get(`/api/v1/billing/payoza/orders/${order.id}/status`)
      .set('Authorization', 'Bearer uid_owner');
    expect(pollRes.status).toBe(200);
    expect(pollRes.body.data.settled).toBe(true);
    expect(pollRes.body.data.order.receiptNumber).toBe('RCP-POLL-009');
    expect(pollRes.body.data.subscriptionPlan).toBe('enterprise');
  });

  it('rejects webhook with mismatched amount and fails closed when webhook secret is missing', async () => {
    const { store, verifyIdToken } = seedFixture();
    const webhookSecret = 'payoza_test_secret_1234567890';
    const appNoSecret = createApiApp({
      envConfig: validateEnv({ NODE_ENV: 'test' }),
      store,
      verifyIdToken,
      payozaService: createFakePayoza(''),
    });
    const unconfRes = await request(appNoSecret)
      .post('/api/v1/webhooks/payoza')
      .send({ event: 'payment.succeeded' });
    expect(unconfRes.status).toBe(503);

    const app = createApiApp({
      envConfig: validateEnv({ NODE_ENV: 'test', PAYOZA_WEBHOOK_SECRET: webhookSecret }),
      store,
      verifyIdToken,
      payozaService: createFakePayoza(webhookSecret),
    });
    const createRes = await request(app)
      .post('/api/v1/billing/payoza/checkout')
      .set('Authorization', 'Bearer uid_owner')
      .send({ planId: 'pro' });
    const order = createRes.body.data.order;

    const tamperedPayload = JSON.stringify({
      event: 'payment.succeeded',
      data: {
        orderId: order.id,
        requestId: order.payozaRequestId,
        paymentId: 'pay_tampered',
        amountMinor: 50,
      },
    });
    const sig = crypto
      .createHmac('sha256', webhookSecret)
      .update(Buffer.from(tamperedPayload, 'utf8'))
      .digest('hex');

    const mismatchRes = await request(app)
      .post('/api/v1/webhooks/payoza')
      .set('Content-Type', 'application/json')
      .set('x-payoza-signature', sig)
      .send(tamperedPayload);
    expect(mismatchRes.status).toBe(400);
    expect(mismatchRes.body.error.code).toBe('AMOUNT_MISMATCH');
  });
});
