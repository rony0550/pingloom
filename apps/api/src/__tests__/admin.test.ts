import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { VerifiedToken } from '../config/supabaseAuth.ts';
import type {
  AdminTenantListItem,
  AdminUserListItem,
  SubscriptionPlan,
  TenantMembership,
  TenantStatus,
  TenantWorkspace,
  UserNotificationPreference,
  UserProfile,
  UserStatus,
} from '../../../../packages/shared/src/index.ts';
import { createApiApp } from '../app.ts';
import { validateEnv } from '../config/env.ts';
import { INITIAL_SUPER_ADMIN_EMAIL } from '../middleware/superAdmin.ts';
import type { DataStore } from '../services/datastore.interface.ts';
import { InMemoryDataStore } from './inMemoryDataStore.ts';
import { NotFoundError } from '../utils/errors.ts';

class AdminInMemoryStore extends InMemoryDataStore implements DataStore {
  protected override async resolveAuthToken(): Promise<string | null> {
    return null;
  }

  public users = new Map<string, UserProfile>();
  public tenants = new Map<string, TenantWorkspace>();
  public memberships = new Map<string, TenantMembership>();

  override async getUserByUid(uid: string): Promise<UserProfile | null> {
    return this.users.get(uid) ?? null;
  }

  override async syncUserLoginState(uid: string, emailVerified: boolean): Promise<UserProfile | null> {
    const existing = this.users.get(uid);
    if (!existing) return null;
    const updated = { ...existing, emailVerified, updatedAt: new Date().toISOString() };
    this.users.set(uid, updated);
    return updated;
  }

  override async getTenantById(tenantId: string): Promise<TenantWorkspace | null> {
    return this.tenants.get(tenantId) ?? null;
  }

  override async getTenantMembership(tenantId: string, userId: string): Promise<TenantMembership | null> {
    return this.memberships.get(`${tenantId}:${userId}`) ?? null;
  }

  override async getNotificationPreferences(uid: string): Promise<UserNotificationPreference> {
    const now = new Date().toISOString();
    return {
      userId: uid,
      emailNotifications: true,
      whatsappNotifications: true,
      automationAlerts: true,
      billingAlerts: true,
      createdAt: now,
      updatedAt: now,
    };
  }

  override async listAllTenantsForAdmin(
    query: { search?: string; status?: string; plan?: string } = {},
  ): Promise<AdminTenantListItem[]> {
    const searchLower = query.search?.trim().toLowerCase() || '';
    return Array.from(this.tenants.values())
      .map((t) => {
        const owner = this.users.get(t.ownerId);
        return {
          ...t,
          ownerEmail: owner?.email ?? null,
          ownerName: owner?.fullName ?? null,
        };
      })
      .filter((item) => {
        if (query.status && item.status !== query.status) return false;
        if (query.plan && item.subscriptionPlan !== query.plan) return false;
        if (searchLower) {
          const hay = [item.name, item.slug, item.ownerEmail ?? '', item.ownerName ?? '']
            .join(' ')
            .toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      });
  }

  override async adminUpdateTenant(
    tenantId: string,
    patch: { status?: TenantStatus; subscriptionPlan?: SubscriptionPlan },
  ): Promise<TenantWorkspace> {
    const existing = this.tenants.get(tenantId);
    if (!existing) throw new NotFoundError('Workspace not found');
    const updated: TenantWorkspace = {
      ...existing,
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.subscriptionPlan ? { subscriptionPlan: patch.subscriptionPlan } : {}),
      updatedAt: new Date().toISOString(),
    };
    this.tenants.set(tenantId, updated);
    return updated;
  }

  override async listAllUsersForAdmin(
    query: { search?: string; status?: string } = {},
  ): Promise<AdminUserListItem[]> {
    const searchLower = query.search?.trim().toLowerCase() || '';
    return Array.from(this.users.values())
      .map((u) => {
        const ws = u.defaultTenantId ? this.tenants.get(u.defaultTenantId) : undefined;
        return {
          ...u,
          workspaceName: ws?.name ?? null,
          workspaceStatus: ws?.status ?? null,
        };
      })
      .filter((item) => {
        if (query.status && item.status !== query.status) return false;
        if (searchLower) {
          const hay = [item.fullName, item.email, item.workspaceName ?? '']
            .join(' ')
            .toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      });
  }

  override async adminUpdateUser(
    userId: string,
    patch: { status?: UserStatus },
  ): Promise<UserProfile> {
    const existing = this.users.get(userId);
    if (!existing) throw new NotFoundError('User not found');
    const updated: UserProfile = {
      ...existing,
      ...(patch.status ? { status: patch.status } : {}),
      updatedAt: new Date().toISOString(),
    };
    this.users.set(userId, updated);
    return updated;
  }

  public seedUserAndTenant(input: {
    uid: string;
    email: string;
    fullName: string;
    tenantId: string;
    workspaceName: string;
    emailVerified?: boolean;
    plan?: SubscriptionPlan;
  }) {
    const now = new Date().toISOString();
    this.users.set(input.uid, {
      id: input.uid,
      firebaseUid: input.uid,
      email: input.email,
      emailVerified: input.emailVerified ?? true,
      fullName: input.fullName,
      avatarUrl: null,
      role: 'owner',
      status: 'active',
      defaultTenantId: input.tenantId,
      lastLoginAt: now,
      profileUpdatedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    this.tenants.set(input.tenantId, {
      id: input.tenantId,
      name: input.workspaceName,
      businessName: input.workspaceName,
      slug: input.tenantId,
      ownerId: input.uid,
      status: 'active',
      subscriptionPlan: input.plan ?? 'free',
      businessEmail: input.email,
      website: null,
      country: 'BD',
      timezone: 'Asia/Dhaka',
      createdAt: now,
      updatedAt: now,
    });
    this.memberships.set(`${input.tenantId}:${input.uid}`, {
      id: input.uid,
      tenantId: input.tenantId,
      userId: input.uid,
      role: 'owner',
      email: input.email,
      fullName: input.fullName,
      invitationStatus: 'active',
      joinedAt: now,
      createdAt: now,
    });
  }
}

function makeVerifier(tokens: Record<string, Partial<VerifiedToken>>) {
  return async (token: string): Promise<VerifiedToken> => {
    const claims = tokens[token];
    if (!claims) throw new Error('Invalid token');
    return claims as VerifiedToken;
  };
}

describe('Platform Super Admin Console API', () => {
  const setup = () => {
    const store = new AdminInMemoryStore();
    store.seedUserAndTenant({
      uid: 'uid_admin',
      email: INITIAL_SUPER_ADMIN_EMAIL,
      fullName: 'Platform Owner',
      tenantId: 'ten_admin',
      workspaceName: 'RelayDesk HQ',
      emailVerified: true,
      plan: 'enterprise',
    });
    store.seedUserAndTenant({
      uid: 'uid_customer',
      email: 'customer@acme.test',
      fullName: 'Customer Owner',
      tenantId: 'ten_customer',
      workspaceName: 'Acme Store',
      emailVerified: true,
      plan: 'free',
    });
    store.seedUserAndTenant({
      uid: 'uid_helper',
      email: 'helper@relaydesk.test',
      fullName: 'Ops Helper',
      tenantId: 'ten_helper',
      workspaceName: 'Helper WS',
      emailVerified: true,
      plan: 'pro',
    });

    const app = createApiApp({
      store,
      envConfig: validateEnv({ NODE_ENV: 'test', SUPER_ADMIN_EMAILS: '' }),
      verifyIdToken: makeVerifier({
        tok_admin: {
          uid: 'uid_admin',
          email: INITIAL_SUPER_ADMIN_EMAIL,
          email_verified: true,
        },
        tok_admin_unverified: {
          uid: 'uid_admin',
          email: INITIAL_SUPER_ADMIN_EMAIL,
          email_verified: false,
        },
        tok_customer: {
          uid: 'uid_customer',
          email: 'customer@acme.test',
          email_verified: true,
        },
        tok_helper: {
          uid: 'uid_helper',
          email: 'helper@relaydesk.test',
          email_verified: true,
        },
      }),
    });

    return { app, store };
  };

  it('enforces strict auth, email verification, and Super Admin RBAC', async () => {
    const { app } = setup();

    // Unauthenticated -> 401
    await request(app).get('/api/v1/admin/overview').expect(401);

    // Non-admin user -> 403 + isSuperAdmin: false on /users/me
    const customerMe = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', 'Bearer tok_customer')
      .expect(200);
    expect(customerMe.body.data.isSuperAdmin).toBe(false);
    await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', 'Bearer tok_customer')
      .expect(403);

    // Unverified initial admin -> 403 + isSuperAdmin: false
    const unverifiedMe = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', 'Bearer tok_admin_unverified')
      .expect(200);
    expect(unverifiedMe.body.data.isSuperAdmin).toBe(false);
    await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', 'Bearer tok_admin_unverified')
      .expect(403);

    // Verified initial admin -> 200 + isSuperAdmin: true
    const adminMe = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', 'Bearer tok_admin')
      .expect(200);
    expect(adminMe.body.data.isSuperAdmin).toBe(true);

    const overview = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', 'Bearer tok_admin')
      .expect(200);
    expect(overview.body.data.totalTenants).toBe(3);
    expect(overview.body.data.totalUsers).toBe(3);
    expect(overview.body.data.platformAdminsCount).toBe(1);
    expect(overview.body.data.planBreakdown).toEqual({ free: 1, pro: 1, enterprise: 1 });
  });

  it('manages workspaces, users, self-suspend protection, platform settings, admins, and audit logs', async () => {
    const { app } = setup();

    // Workspace search + plan update + suspend
    const listTenants = await request(app)
      .get('/api/v1/admin/tenants?search=acme')
      .set('Authorization', 'Bearer tok_admin')
      .expect(200);
    expect(listTenants.body.data.items).toHaveLength(1);
    expect(listTenants.body.data.items[0].id).toBe('ten_customer');

    const updatedTenant = await request(app)
      .patch('/api/v1/admin/tenants/ten_customer')
      .set('Authorization', 'Bearer tok_admin')
      .send({ subscriptionPlan: 'pro', status: 'suspended', reason: 'Manual review' })
      .expect(200);
    expect(updatedTenant.body.data.tenant.subscriptionPlan).toBe('pro');
    expect(updatedTenant.body.data.tenant.status).toBe('suspended');

    // User self-suspend blocked
    await request(app)
      .patch('/api/v1/admin/users/uid_admin')
      .set('Authorization', 'Bearer tok_admin')
      .send({ status: 'suspended' })
      .expect(400);

    // Suspend & reactivate another user
    const suspendedUser = await request(app)
      .patch('/api/v1/admin/users/uid_customer')
      .set('Authorization', 'Bearer tok_admin')
      .send({ status: 'suspended' })
      .expect(200);
    expect(suspendedUser.body.data.user.status).toBe('suspended');

    // Update platform settings
    const updatedSettings = await request(app)
      .patch('/api/v1/admin/settings')
      .set('Authorization', 'Bearer tok_admin')
      .send({
        allowNewSignups: false,
        maintenanceMode: true,
        defaultPlan: 'pro',
        announcementBanner: 'Scheduled maintenance tonight',
      })
      .expect(200);
    expect(updatedSettings.body.data.allowNewSignups).toBe(false);
    expect(updatedSettings.body.data.maintenanceMode).toBe(true);
    expect(updatedSettings.body.data.defaultPlan).toBe('pro');
    expect(updatedSettings.body.data.announcementBanner).toBe('Scheduled maintenance tonight');

    // Duplicate env admin rejected
    await request(app)
      .post('/api/v1/admin/admins')
      .set('Authorization', 'Bearer tok_admin')
      .send({ email: INITIAL_SUPER_ADMIN_EMAIL })
      .expect(409);

    // Add DB admin -> helper gains access
    const addHelper = await request(app)
      .post('/api/v1/admin/admins')
      .set('Authorization', 'Bearer tok_admin')
      .send({ email: 'helper@relaydesk.test' })
      .expect(201);
    const helperAdminId = addHelper.body.data.admin.id as string;

    await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', 'Bearer tok_helper')
      .expect(200);

    // Cannot delete env admin
    const adminsList = await request(app)
      .get('/api/v1/admin/admins')
      .set('Authorization', 'Bearer tok_admin')
      .expect(200);
    const envAdmin = adminsList.body.data.items.find((a: { source: string }) => a.source === 'env');
    await request(app)
      .delete(`/api/v1/admin/admins/${envAdmin.id}`)
      .set('Authorization', 'Bearer tok_admin')
      .expect(400);

    // Remove DB admin -> helper loses access
    await request(app)
      .delete(`/api/v1/admin/admins/${helperAdminId}`)
      .set('Authorization', 'Bearer tok_admin')
      .expect(200);
    await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', 'Bearer tok_helper')
      .expect(403);

    // Verify audit logs captured all mutations
    const logsRes = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', 'Bearer tok_admin')
      .expect(200);
    const actions = logsRes.body.data.items.map((l: { action: string }) => l.action);
    expect(actions).toContain('tenant.suspended');
    expect(actions).toContain('user.suspended');
    expect(actions).toContain('settings.updated');
    expect(actions).toContain('admin.added');
    expect(actions).toContain('admin.removed');
  });

  it('enforces platform settings (signups toggle, maintenance mode, banner) and suspended user blocking', async () => {
    const store = new AdminInMemoryStore();
    store.seedUserAndTenant({
      uid: 'uid_admin',
      email: INITIAL_SUPER_ADMIN_EMAIL,
      fullName: 'Platform Owner',
      tenantId: 'ten_admin',
      workspaceName: 'RelayDesk HQ',
      emailVerified: true,
      plan: 'enterprise',
    });
    store.seedUserAndTenant({
      uid: 'uid_customer',
      email: 'customer@acme.test',
      fullName: 'Customer Owner',
      tenantId: 'ten_customer',
      workspaceName: 'Acme Store',
      emailVerified: true,
      plan: 'free',
    });

    const app = createApiApp({
      store,
      envConfig: validateEnv({ NODE_ENV: 'test', SUPER_ADMIN_EMAILS: '' }),
      verifyIdToken: makeVerifier({
        tok_admin: {
          uid: 'uid_admin',
          email: INITIAL_SUPER_ADMIN_EMAIL,
          email_verified: true,
        },
        tok_customer: {
          uid: 'uid_customer',
          email: 'customer@acme.test',
          email_verified: true,
        },
        tok_newbie: {
          uid: 'uid_newbie',
          email: 'newbie@test.example',
          email_verified: true,
        },
      }),
    });

    // Enable maintenance mode, pause signups, set banner
    await request(app)
      .patch('/api/v1/admin/settings')
      .set('Authorization', 'Bearer tok_admin')
      .send({
        allowNewSignups: false,
        maintenanceMode: true,
        announcementBanner: 'Deploying upgrade tonight',
      })
      .expect(200);

    // /users/me exposes safe platform notice
    const customerMe = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', 'Bearer tok_customer')
      .expect(200);
    expect(customerMe.body.data.platform.maintenanceMode).toBe(true);
    expect(customerMe.body.data.platform.allowNewSignups).toBe(false);
    expect(customerMe.body.data.platform.announcementBanner).toBe('Deploying upgrade tonight');

    // New user signup blocked
    const signupRes = await request(app)
      .post('/api/v1/users/bootstrap')
      .set('Authorization', 'Bearer tok_newbie')
      .send({ fullName: 'New User', businessName: 'New Biz' })
      .expect(403);
    expect(signupRes.body.error.code).toBe('SIGNUPS_DISABLED');

    // Customer blocked on tenant-scoped route during maintenance mode
    const maintRes = await request(app)
      .get('/api/v1/dashboard/overview')
      .set('Authorization', 'Bearer tok_customer')
      .expect(503);
    expect(maintRes.body.error.code).toBe('MAINTENANCE_MODE');

    // Super Admin bypasses maintenance mode cleanly
    await request(app)
      .get('/api/v1/dashboard/overview')
      .set('Authorization', 'Bearer tok_admin')
      .expect(200);

    // Disable maintenance mode, then suspend customer account
    await request(app)
      .patch('/api/v1/admin/settings')
      .set('Authorization', 'Bearer tok_admin')
      .send({ maintenanceMode: false })
      .expect(200);

    await request(app)
      .patch('/api/v1/admin/users/uid_customer')
      .set('Authorization', 'Bearer tok_admin')
      .send({ status: 'suspended' })
      .expect(200);

    const suspendedRes = await request(app)
      .get('/api/v1/dashboard/overview')
      .set('Authorization', 'Bearer tok_customer')
      .expect(403);
    expect(suspendedRes.body.error.code).toBe('USER_SUSPENDED');
  });
});
