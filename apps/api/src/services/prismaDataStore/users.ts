import crypto from 'node:crypto';
import type {
  Prisma,
  Tenant as PrismaTenant,
  TenantMember as PrismaTenantMember,
  User as PrismaUser,
  UserNotificationPreference as PrismaUserNotificationPreference,
} from '@prisma/client';
import type {
  InvitationStatus,
  SubscriptionPlan,
  TenantMembership,
  TenantStatus,
  TenantWorkspace,
  UserNotificationPreference,
  UserProfile,
  UserRole,
  UserStatus,
} from '../../../../../packages/shared/src/index.ts';
import type {
  BootstrapInput,
  UpdateNotificationPreferencesInput,
  UpdateUserProfileInput,
} from '../datastore.interface.ts';
import { AppError, NotFoundError } from '../../utils/errors.ts';
import { PrismaDataStoreBase } from './base.ts';

/** Builds a unique, URL-safe workspace slug, mirroring the Firestore reference. */
function slugifyWorkspace(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'workspace'}-${suffix}`;
}

function toIso(value: Date | null | undefined): string {
  return value instanceof Date ? value.toISOString() : '';
}

function toNullableIso(value: Date | null | undefined): string | null {
  return value instanceof Date ? value.toISOString() : null;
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

function mapMembership(member: PrismaTenantMember): TenantMembership {
  const invitationId = member.invitationId;
  return {
    id: member.id,
    tenantId: member.tenantId,
    userId: member.userId,
    role: member.role as UserRole,
    email: member.email,
    fullName: member.fullName,
    invitationStatus: member.invitationStatus as InvitationStatus,
    ...(invitationId ? { invitationId } : {}),
    joinedAt: toIso(member.joinedAt),
    createdAt: toIso(member.createdAt),
  };
}

function mapNotificationPreference(
  pref: PrismaUserNotificationPreference,
): UserNotificationPreference {
  return {
    userId: pref.userId,
    emailNotifications: pref.emailNotifications,
    whatsappNotifications: pref.whatsappNotifications,
    automationAlerts: pref.automationAlerts,
    billingAlerts: pref.billingAlerts,
    createdAt: toIso(pref.createdAt),
    updatedAt: toIso(pref.updatedAt),
  };
}

function defaultNotificationPreferenceData(userId: string): Prisma.UserNotificationPreferenceCreateInput {
  return {
    user: { connect: { id: userId } },
    emailNotifications: true,
    whatsappNotifications: true,
    automationAlerts: true,
    billingAlerts: true,
  };
}

/**
 * User profile, notification preferences and tenant bootstrap persistence.
 *
 * Ported from the Firestore REST implementation. Authentication and tenant
 * isolation now happen in Express middleware, so the legacy `token` parameter
 * is kept only for interface compatibility and is intentionally unused.
 *
 * The Supabase auth id (`uid`) is stored in `User.authUserId` and is also used
 * as the `User.id` primary key, so `user.id === user.authUserId === firebaseUid`
 * throughout the workspace — matching the legacy Firestore document layout.
 */
export class UsersModule extends PrismaDataStoreBase {
  async getUserByUid(uid: string, token: string): Promise<UserProfile | null> {
    void token;
    const user = await this.prisma.user.findUnique({ where: { authUserId: uid } });
    return user ? mapUser(user) : null;
  }

  async syncUserLoginState(
    uid: string,
    emailVerified: boolean,
    token: string,
  ): Promise<UserProfile | null> {
    void token;
    const existing = await this.prisma.user.findUnique({ where: { authUserId: uid } });
    if (!existing) return null;

    const updated = await this.prisma.user.update({
      where: { id: existing.id },
      data: { emailVerified, lastLoginAt: new Date() },
    });
    return mapUser(updated);
  }

  async getNotificationPreferences(
    uid: string,
    token: string,
  ): Promise<UserNotificationPreference> {
    void token;
    const existing = await this.prisma.userNotificationPreference.findUnique({
      where: { userId: uid },
    });
    if (existing) return mapNotificationPreference(existing);

    try {
      await this.prisma.userNotificationPreference.create({
        data: defaultNotificationPreferenceData(uid),
      });
    } catch (error) {
      // A concurrent writer already created the row; re-read below.
      if ((error as { code?: string } | null)?.code !== 'P2002') {
        throw error;
      }
    }

    const created = await this.prisma.userNotificationPreference.findUnique({
      where: { userId: uid },
    });
    if (!created) throw new NotFoundError('Notification preferences not found');
    return mapNotificationPreference(created);
  }

  async updateNotificationPreferences(
    uid: string,
    input: UpdateNotificationPreferencesInput,
    token: string,
  ): Promise<UserNotificationPreference> {
    void token;
    await this.getNotificationPreferences(uid, token);

    const updated = await this.prisma.userNotificationPreference.update({
      where: { userId: uid },
      data: {
        emailNotifications: input.emailNotifications,
        whatsappNotifications: input.whatsappNotifications,
        automationAlerts: input.automationAlerts,
        billingAlerts: input.billingAlerts,
      },
    });
    return mapNotificationPreference(updated);
  }

  async bootstrapUserAndTenant(
    input: BootstrapInput,
    token: string,
  ): Promise<{
    user: UserProfile;
    tenant: TenantWorkspace;
    membership: TenantMembership;
    notificationPreferences: UserNotificationPreference;
    created: boolean;
  }> {
    void token;
    const uid = input.firebaseUid;

    const existingUser = await this.prisma.user.findUnique({ where: { authUserId: uid } });
    if (existingUser && existingUser.defaultTenantId) {
      const tenantId = existingUser.defaultTenantId;
      const [syncedUser, existingTenant, existingMembership, prefs] = await Promise.all([
        this.syncUserLoginState(uid, input.emailVerified, token),
        this.prisma.tenant.findUnique({ where: { id: tenantId } }),
        this.prisma.tenantMember.findUnique({
          where: { tenantId_userId: { tenantId, userId: existingUser.id } },
        }),
        this.getNotificationPreferences(uid, token),
      ]);

      if (syncedUser && existingTenant && existingMembership) {
        return {
          user: syncedUser,
          tenant: mapTenant(existingTenant),
          membership: mapMembership(existingMembership),
          notificationPreferences: prefs,
          created: false,
        };
      }

      // Recover gracefully if the user exists but the owner membership was incomplete.
      if (syncedUser && existingTenant && !existingMembership) {
        try {
          const repaired = await this.prisma.tenantMember.create({
            data: {
              tenantId: existingTenant.id,
              userId: existingUser.id,
              role: 'owner',
              email: syncedUser.email || input.email,
              fullName: syncedUser.fullName || input.fullName,
              invitationStatus: 'active',
            },
          });
          return {
            user: syncedUser,
            tenant: mapTenant(existingTenant),
            membership: mapMembership(repaired),
            notificationPreferences: prefs,
            created: false,
          };
        } catch (error) {
          if ((error as { code?: string } | null)?.code !== 'P2002') {
            throw error;
          }
          const recovered = await this.prisma.tenantMember.findUnique({
            where: { tenantId_userId: { tenantId: existingTenant.id, userId: existingUser.id } },
          });
          if (recovered) {
            return {
              user: syncedUser,
              tenant: mapTenant(existingTenant),
              membership: mapMembership(recovered),
              notificationPreferences: prefs,
              created: false,
            };
          }
        }
      }
    }

    const businessName =
      input.businessName?.trim() ||
      input.workspaceName?.trim() ||
      `${input.fullName.split(' ')[0] || 'My'} Workspace`;
    const workspaceName = input.workspaceName?.trim() || businessName;
    const baseSlug = slugifyWorkspace(workspaceName);

    const generatedTenantId = this.randomId('ten');
    let resolvedTenantId = existingUser?.defaultTenantId || generatedTenantId;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const userRow = await this.prisma.user.findUnique({ where: { authUserId: uid } });
      const tenantId = userRow?.defaultTenantId || generatedTenantId;
      resolvedTenantId = tenantId;

      const [tenantRow, memberRow, prefsRow] = await Promise.all([
        this.prisma.tenant.findUnique({ where: { id: tenantId } }),
        this.prisma.tenantMember.findUnique({
          where: { tenantId_userId: { tenantId, userId: uid } },
        }),
        this.prisma.userNotificationPreference.findUnique({ where: { userId: uid } }),
      ]);

      const writes: Prisma.PrismaPromise<unknown>[] = [];

      if (!userRow) {
        writes.push(
          this.prisma.user.create({
            data: {
              id: uid,
              authUserId: uid,
              email: input.email,
              emailVerified: input.emailVerified,
              fullName: input.fullName,
              avatarUrl: input.avatarUrl,
              role: 'owner',
              status: 'active',
              defaultTenantId: tenantId,
              lastLoginAt: new Date(),
            },
          }),
        );
      }

      if (!tenantRow) {
        writes.push(
          this.prisma.tenant.create({
            data: {
              id: tenantId,
              name: workspaceName,
              businessName,
              slug: attempt === 0 ? baseSlug : slugifyWorkspace(workspaceName),
              ownerId: uid,
              status: 'active',
              subscriptionPlan: 'free',
              timezone: 'UTC',
            },
          }),
        );
      }

      if (!memberRow) {
        writes.push(
          this.prisma.tenantMember.create({
            data: {
              tenantId,
              userId: uid,
              role: 'owner',
              email: input.email,
              fullName: input.fullName,
              invitationStatus: 'active',
            },
          }),
        );
      }

      if (!prefsRow) {
        writes.push(
          this.prisma.userNotificationPreference.create({
            data: defaultNotificationPreferenceData(uid),
          }),
        );
      }

      if (writes.length > 0 && (!tenantRow || !memberRow)) {
        writes.push(
          this.prisma.activityEvent.create({
            data: {
              id: this.randomId('act'),
              tenantId,
              actorId: uid,
              action: 'workspace.created',
              summary: `Created workspace "${workspaceName}"`,
            },
          }),
        );
      }

      if (writes.length === 0) break;

      try {
        await this.prisma.$transaction(writes);
        break;
      } catch (error) {
        // Retry on a workspace slug collision; any other failure propagates.
        if ((error as { code?: string } | null)?.code === 'P2002' && attempt < 4) {
          continue;
        }
        throw error;
      }
    }

    const [user, tenant, membership, notificationPreferences] = await Promise.all([
      this.prisma.user.findUnique({ where: { authUserId: uid } }),
      this.prisma.tenant.findUnique({ where: { id: resolvedTenantId } }),
      this.prisma.tenantMember.findUnique({
        where: { tenantId_userId: { tenantId: resolvedTenantId, userId: uid } },
      }),
      this.getNotificationPreferences(uid, token),
    ]);

    if (!user || !tenant || !membership) {
      throw new AppError(500, 'BOOTSTRAP_FAILED', 'User workspace creation could not be verified');
    }

    return {
      user: mapUser(user),
      tenant: mapTenant(tenant),
      membership: mapMembership(membership),
      notificationPreferences,
      created: true,
    };
  }

  async updateUserProfile(
    uid: string,
    input: UpdateUserProfileInput,
    token: string,
  ): Promise<UserProfile> {
    void token;
    let updated: PrismaUser;
    try {
      updated = await this.prisma.user.update({
        where: { authUserId: uid },
        data: {
          fullName: input.fullName,
          avatarUrl: input.avatarUrl ?? null,
          profileUpdatedAt: new Date(),
        },
      });
    } catch (error) {
      if ((error as { code?: string } | null)?.code === 'P2025') {
        throw new NotFoundError('User profile not found');
      }
      throw error;
    }
    return mapUser(updated);
  }
}
