import crypto from 'node:crypto';
import type {
  PlatformAdmin,
  PlatformAuditLog,
  PlatformSettings,
  Prisma,
  Tenant as PrismaTenant,
  User as PrismaUser,
} from '@prisma/client';
import type {
  AdminTenantListItem,
  AdminUserListItem,
  PlatformAdminRecord,
  PlatformAuditLogRecord,
  PlatformSettingsRecord,
  SubscriptionPlan,
  TenantStatus,
  TenantWorkspace,
  UserProfile,
  UserRole,
  UserStatus,
} from '../../../../../packages/shared/src/index.ts';
import { ConflictError, NotFoundError } from '../../utils/errors.ts';
import { env } from '../../config/env.ts';
import { TeamModule } from './team.ts';

function toIso(value: Date | null | undefined): string {
  return value instanceof Date ? value.toISOString() : '';
}

function toNullableIso(value: Date | null | undefined): string | null {
  return value instanceof Date ? value.toISOString() : null;
}

function mapTenant(tenant: PrismaTenant): TenantWorkspace {
  return {
    id: tenant.id,
    name: tenant.name,
    businessName: tenant.businessName,
    slug: tenant.slug,
    ownerId: tenant.ownerId,
    status: tenant.status as TenantStatus,
    subscriptionPlan: tenant.subscriptionPlan as SubscriptionPlan,
    businessEmail: tenant.businessEmail,
    website: tenant.website,
    country: tenant.country,
    timezone: tenant.timezone,
    createdAt: toIso(tenant.createdAt),
    updatedAt: toIso(tenant.updatedAt),
  };
}

function mapUser(user: PrismaUser): UserProfile {
  return {
    id: user.id,
    firebaseUid: user.authUserId,
    email: user.email,
    emailVerified: user.emailVerified,
    fullName: user.fullName,
    avatarUrl: user.avatarUrl,
    role: user.role as UserRole,
    status: user.status as UserStatus,
    defaultTenantId: user.defaultTenantId,
    lastLoginAt: toNullableIso(user.lastLoginAt),
    profileUpdatedAt: toNullableIso(user.profileUpdatedAt),
    createdAt: toIso(user.createdAt),
    updatedAt: toIso(user.updatedAt),
  };
}

function mapPlatformAdmin(admin: PlatformAdmin): PlatformAdminRecord {
  return {
    id: admin.id,
    email: admin.email.toLowerCase(),
    uid: admin.uid,
    source: admin.source === 'env' ? 'env' : 'database',
    addedByEmail: admin.addedByEmail || 'system',
    createdAt: toIso(admin.createdAt),
  };
}

function mapPlatformSettings(settings: PlatformSettings | null): PlatformSettingsRecord {
  if (!settings) {
    return {
      id: 'global',
      allowNewSignups: true,
      maintenanceMode: false,
      defaultPlan: 'free',
      announcementBanner: '',
      updatedBy: 'system',
      updatedAt: new Date().toISOString(),
    };
  }
  return {
    id: settings.id || 'global',
    allowNewSignups: settings.allowNewSignups,
    maintenanceMode: settings.maintenanceMode,
    defaultPlan: settings.defaultPlan as SubscriptionPlan,
    announcementBanner: settings.announcementBanner,
    updatedBy: settings.updatedBy || 'system',
    updatedAt: toIso(settings.updatedAt) || new Date().toISOString(),
  };
}

function mapPlatformAuditLog(log: PlatformAuditLog): PlatformAuditLogRecord {
  const targetType: PlatformAuditLogRecord['targetType'] =
    log.targetType === 'user' || log.targetType === 'settings' || log.targetType === 'admin'
      ? log.targetType
      : 'tenant';
  return {
    id: log.id,
    actorUid: log.actorUid,
    actorEmail: log.actorEmail,
    action: log.action,
    targetType,
    targetId: log.targetId,
    summary: log.summary,
    createdAt: toIso(log.createdAt),
  };
}

/** Parses the comma-separated SUPER_ADMIN_EMAILS allowlist (case-insensitive). */
function envSuperAdminEmails(): string[] {
  return Array.from(
    new Set(
      (env.SUPER_ADMIN_EMAILS || '')
        .split(',')
        .map((entry) => entry.trim().toLowerCase())
        .filter(Boolean),
    ),
  );
}

/**
 * Platform Super Admin panel persistence: admins, global settings, audit logs
 * and the cross-tenant admin listings.
 *
 * Ported from the Firestore REST implementation. Authentication/authorization
 * now happen in Express middleware, so the legacy `token` parameter is kept
 * only for interface compatibility and is intentionally unused.
 */
export class AdminModule extends TeamModule {
  async isPlatformAdmin(email: string, uid?: string, token?: string): Promise<boolean> {
    void uid;
    void token;
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) return false;

    if (envSuperAdminEmails().includes(normalizedEmail)) {
      return true;
    }

    const admin = await this.prisma.platformAdmin.findUnique({ where: { email: normalizedEmail } });
    return Boolean(admin);
  }

  async listPlatformAdmins(token?: string): Promise<PlatformAdminRecord[]> {
    void token;
    const admins = await this.prisma.platformAdmin.findMany({ orderBy: { createdAt: 'desc' } });
    return admins.map((admin) => mapPlatformAdmin(admin));
  }

  async addPlatformAdmin(
    input: { email: string; addedByEmail: string },
    token?: string,
  ): Promise<PlatformAdminRecord> {
    void token;
    const normalizedEmail = input.email.trim().toLowerCase();

    const existingAdmins = await this.listPlatformAdmins(token);
    if (existingAdmins.some((admin) => admin.email.toLowerCase() === normalizedEmail)) {
      throw new ConflictError('This email already has platform Super Admin access');
    }

    const matchedUser = await this.prisma.user.findUnique({ where: { email: normalizedEmail } });
    const matchedUid = matchedUser?.authUserId ?? null;
    const adminId = matchedUid || this.deterministicId('pa', normalizedEmail);

    const created = await this.prisma.platformAdmin.create({
      data: {
        id: adminId,
        email: normalizedEmail,
        uid: matchedUid,
        source: 'database',
        addedByEmail: input.addedByEmail.trim().toLowerCase(),
      },
    });

    return mapPlatformAdmin(created);
  }

  async removePlatformAdmin(adminId: string, token?: string): Promise<void> {
    void token;
    await this.prisma.platformAdmin.deleteMany({ where: { id: adminId } });
  }

  async getPlatformSettings(token?: string): Promise<PlatformSettingsRecord> {
    void token;
    const existing = await this.prisma.platformSettings.findUnique({ where: { id: 'global' } });
    if (existing) return mapPlatformSettings(existing);

    try {
      const created = await this.prisma.platformSettings.create({
        data: {
          id: 'global',
          allowNewSignups: true,
          maintenanceMode: false,
          defaultPlan: 'free',
          announcementBanner: '',
          updatedBy: 'system',
        },
      });
      return mapPlatformSettings(created);
    } catch (error) {
      if ((error as { code?: string } | null)?.code !== 'P2002') {
        throw error;
      }
    }

    const created = await this.prisma.platformSettings.findUnique({ where: { id: 'global' } });
    return mapPlatformSettings(created);
  }

  async updatePlatformSettings(
    patch: Partial<
      Pick<
        PlatformSettingsRecord,
        'allowNewSignups' | 'maintenanceMode' | 'defaultPlan' | 'announcementBanner'
      >
    >,
    updatedBy: string,
    token?: string,
  ): Promise<PlatformSettingsRecord> {
    void token;
    const current = await this.getPlatformSettings(token);

    const data: Prisma.PlatformSettingsUpdateInput = {
      allowNewSignups:
        patch.allowNewSignups !== undefined ? patch.allowNewSignups : current.allowNewSignups,
      maintenanceMode:
        patch.maintenanceMode !== undefined ? patch.maintenanceMode : current.maintenanceMode,
      defaultPlan: patch.defaultPlan ?? current.defaultPlan,
      announcementBanner:
        patch.announcementBanner !== undefined
          ? patch.announcementBanner.trim().slice(0, 300)
          : current.announcementBanner,
      updatedBy: updatedBy.trim().slice(0, 320) || 'system',
    };

    const saved = await this.prisma.platformSettings.upsert({
      where: { id: 'global' },
      update: data,
      create: {
        id: 'global',
        allowNewSignups: data.allowNewSignups as boolean,
        maintenanceMode: data.maintenanceMode as boolean,
        defaultPlan: data.defaultPlan as SubscriptionPlan,
        announcementBanner: data.announcementBanner as string,
        updatedBy: data.updatedBy as string,
      },
    });

    return mapPlatformSettings(saved);
  }

  async recordPlatformAuditLog(
    input: {
      actorUid: string;
      actorEmail: string;
      action: string;
      targetType: 'tenant' | 'user' | 'settings' | 'admin';
      targetId: string;
      summary: string;
    },
    token?: string,
  ): Promise<PlatformAuditLogRecord> {
    void token;
    const id = `pal_${crypto.randomBytes(10).toString('hex')}`;
    const created = await this.prisma.platformAuditLog.create({
      data: {
        id,
        actorUid: input.actorUid,
        actorEmail: input.actorEmail.trim().slice(0, 320),
        action: input.action.trim().slice(0, 80),
        targetType: input.targetType,
        targetId: input.targetId.trim().slice(0, 128),
        summary: input.summary.trim().slice(0, 300),
      },
    });

    return mapPlatformAuditLog(created);
  }

  async listPlatformAuditLogs(limit = 50, token?: string): Promise<PlatformAuditLogRecord[]> {
    void token;
    const safeLimit = Math.min(Math.max(limit, 1), 200);
    const logs = await this.prisma.platformAuditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
    });
    return logs.map((log) => mapPlatformAuditLog(log));
  }

  async listAllTenantsForAdmin(
    query: { search?: string; status?: string; plan?: string } = {},
    token?: string,
  ): Promise<AdminTenantListItem[]> {
    void token;
    const [tenants, users] = await Promise.all([
      this.prisma.tenant.findMany(),
      this.prisma.user.findMany(),
    ]);

    const userById = new Map<string, UserProfile>();
    for (const user of users) {
      const mapped = mapUser(user);
      userById.set(mapped.id, mapped);
      if (mapped.firebaseUid) userById.set(mapped.firebaseUid, mapped);
    }

    const searchLower = query.search?.trim().toLowerCase() || '';

    return tenants
      .map((tenant) => {
        const mapped = mapTenant(tenant);
        const owner = userById.get(mapped.ownerId);
        const item: AdminTenantListItem = {
          ...mapped,
          ownerEmail: owner?.email ?? null,
          ownerName: owner?.fullName ?? null,
        };
        return item;
      })
      .filter((item) => {
        if (query.status && item.status !== query.status) return false;
        if (query.plan && item.subscriptionPlan !== query.plan) return false;
        if (searchLower) {
          const hay = [
            item.name,
            item.businessName ?? '',
            item.slug,
            item.ownerEmail ?? '',
            item.ownerName ?? '',
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async adminUpdateTenant(
    tenantId: string,
    patch: { status?: TenantStatus; subscriptionPlan?: SubscriptionPlan },
    token?: string,
  ): Promise<TenantWorkspace> {
    void token;
    const existing = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!existing) {
      throw new NotFoundError('Workspace not found');
    }

    const data: Prisma.TenantUpdateInput = {};
    if (patch.status) data.status = patch.status;
    if (patch.subscriptionPlan) data.subscriptionPlan = patch.subscriptionPlan;

    if (Object.keys(data).length === 0) {
      return mapTenant(existing);
    }

    const updated = await this.prisma.tenant.update({ where: { id: tenantId }, data });
    return mapTenant(updated);
  }

  async listAllUsersForAdmin(
    query: { search?: string; status?: string } = {},
    token?: string,
  ): Promise<AdminUserListItem[]> {
    void token;
    const [users, tenants] = await Promise.all([
      this.prisma.user.findMany(),
      this.prisma.tenant.findMany(),
    ]);

    const tenantById = new Map<string, TenantWorkspace>();
    for (const tenant of tenants) {
      const mapped = mapTenant(tenant);
      tenantById.set(mapped.id, mapped);
    }

    const searchLower = query.search?.trim().toLowerCase() || '';

    return users
      .map((user) => {
        const mapped = mapUser(user);
        const workspace = mapped.defaultTenantId ? tenantById.get(mapped.defaultTenantId) : undefined;
        const item: AdminUserListItem = {
          ...mapped,
          workspaceName: workspace?.name ?? null,
          workspaceStatus: workspace?.status ?? null,
        };
        return item;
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
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async adminUpdateUser(
    userId: string,
    patch: { status?: UserStatus },
    token?: string,
  ): Promise<UserProfile> {
    void token;
    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ id: userId }, { authUserId: userId }] },
    });
    if (!existing) {
      throw new NotFoundError('User not found');
    }

    if (!patch.status) {
      return mapUser(existing);
    }

    const updated = await this.prisma.user.update({
      where: { id: existing.id },
      data: { status: patch.status },
    });
    return mapUser(updated);
  }
}
