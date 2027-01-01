import crypto from 'node:crypto';
import type { ActivityEvent as PrismaActivityEvent, Tenant, TenantMember } from '@prisma/client';
import { UsersModule } from './users.ts';
import type { UpdateTenantSettingsInput } from '../datastore.interface.ts';
import { NotFoundError } from '../../utils/errors.ts';
import type {
  ActivityEvent,
  PaginatedResult,
  TenantMembership,
  TenantWorkspace,
} from '../../../../../packages/shared/src/index.ts';

/**
 * Tenant workspace, membership and activity-event persistence.
 *
 * Ported from the Firestore REST implementation. Authentication and tenant
 * isolation now happen in Express middleware, so the legacy `token` parameter
 * is kept only for interface compatibility and is intentionally unused.
 */
export class TenantsModule extends UsersModule {
  private mapTenant(tenant: Tenant): TenantWorkspace {
    return {
      id: tenant.id,
      name: tenant.name,
      businessName: tenant.businessName,
      slug: tenant.slug,
      ownerId: tenant.ownerId,
      status: tenant.status,
      subscriptionPlan: tenant.subscriptionPlan,
      businessEmail: tenant.businessEmail,
      website: tenant.website,
      country: tenant.country,
      timezone: tenant.timezone,
      createdAt: this.toIsoString(tenant.createdAt),
      updatedAt: this.toIsoString(tenant.updatedAt),
    };
  }

  private mapMembership(member: TenantMember): TenantMembership {
    const invitationId = member.invitationId;
    return {
      id: member.id,
      tenantId: member.tenantId,
      userId: member.userId,
      role: member.role,
      email: member.email,
      fullName: member.fullName,
      invitationStatus: member.invitationStatus,
      ...(invitationId ? { invitationId } : {}),
      joinedAt: this.toIsoString(member.joinedAt),
      createdAt: this.toIsoString(member.createdAt),
    };
  }

  private mapActivityEvent(event: PrismaActivityEvent): ActivityEvent {
    return {
      id: event.id,
      tenantId: event.tenantId,
      actorId: event.actorId,
      action: event.action,
      summary: event.summary,
      createdAt: this.toIsoString(event.createdAt),
    };
  }

  async getTenantById(tenantId: string, _token?: string): Promise<TenantWorkspace | null> {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) return null;
    return this.mapTenant(tenant);
  }

  async getTenantMembership(
    tenantId: string,
    userId: string,
    _token?: string,
  ): Promise<TenantMembership | null> {
    const member = await this.prisma.tenantMember.findUnique({
      where: { tenantId_userId: { tenantId, userId } },
    });
    if (!member) return null;
    return this.mapMembership(member);
  }

  async updateTenantSettings(
    tenantId: string,
    input: UpdateTenantSettingsInput,
    _token: string,
  ): Promise<TenantWorkspace> {
    let updated: Tenant;
    try {
      updated = await this.prisma.tenant.update({
        where: { id: tenantId },
        data: {
          name: input.name,
          businessName: this.optionalTrimmed(input.businessName),
          businessEmail: this.optionalTrimmed(input.businessEmail),
          website: this.optionalTrimmed(input.website),
          country: this.optionalTrimmed(input.country),
          timezone: this.optionalTrimmed(input.timezone),
        },
      });
    } catch (error) {
      if ((error as { code?: string } | null)?.code === 'P2025') {
        throw new NotFoundError('Tenant workspace not found');
      }
      throw error;
    }
    return this.mapTenant(updated);
  }

  async listTenantMembers(
    tenantId: string,
    page: number,
    limit: number,
    _token?: string,
  ): Promise<PaginatedResult<TenantMembership>> {
    const members = await this.prisma.tenantMember.findMany({
      where: { tenantId },
      orderBy: { joinedAt: 'asc' },
    });

    const all = members.map((member) => this.mapMembership(member));
    const total = all.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;

    return {
      items: all.slice(offset, offset + limit),
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  async listTenantActivity(
    tenantId: string,
    page: number,
    limit: number,
    _token: string,
  ): Promise<PaginatedResult<ActivityEvent>> {
    const events = await this.prisma.activityEvent.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });

    const all = events.map((event) => this.mapActivityEvent(event));
    const total = all.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;

    return {
      items: all.slice(offset, offset + limit),
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  async recordActivityEvent(
    tenantId: string,
    actorId: string,
    action: string,
    summary: string,
    _token?: string,
  ): Promise<ActivityEvent> {
    const eventId = `act_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;

    const event = await this.prisma.activityEvent.create({
      data: {
        id: eventId,
        tenantId,
        actorId,
        action,
        summary: summary.slice(0, 240),
      },
    });

    return this.mapActivityEvent(event);
  }
}
