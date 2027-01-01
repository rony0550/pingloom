import type { BillingOrder, Prisma } from '@prisma/client';
import type {
  BillingOrderRecord,
  BillingOrderStatus,
  PaidSubscriptionPlan,
  SubscriptionPlan,
} from '../../../../../packages/shared/src/index.ts';
import { NotFoundError } from '../../utils/errors.ts';
import { AdminModule } from './admin.ts';

/**
 * Payoza billing orders and paid-plan activation.
 *
 * Ported from the Firestore REST implementation. The Firestore version kept an
 * in-memory runtime cache plus a best-effort commit; here the Postgres/Prisma
 * tables are the single source of truth, so every read/write goes straight to
 * the database. Authentication and tenant isolation now happen in Express
 * middleware, so the legacy `token` parameter is kept only for interface
 * compatibility and is intentionally unused.
 */
export class BillingModule extends AdminModule {
  async createBillingOrder(
    input: {
      id: string;
      tenantId: string;
      userId: string;
      customerEmail: string;
      planId: PaidSubscriptionPlan;
      serviceName: string;
      amountUsd: string;
      amountMinor: number;
      currency: 'USD';
      provider: 'payoza';
      payozaRequestId: string;
      status: BillingOrderStatus;
      otpExpiresAtUtc: string | null;
      expiresAtUtc: string | null;
    },
    token?: string,
  ): Promise<BillingOrderRecord> {
    void token;
    const created = await this.prisma.billingOrder.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        userId: input.userId,
        customerEmail: input.customerEmail,
        planId: input.planId,
        serviceName: input.serviceName,
        amountUsd: input.amountUsd,
        amountMinor: Math.trunc(input.amountMinor),
        currency: input.currency,
        provider: input.provider,
        payozaRequestId: input.payozaRequestId,
        status: input.status,
        otpExpiresAtUtc: this.parseDate(input.otpExpiresAtUtc),
        expiresAtUtc: this.parseDate(input.expiresAtUtc),
      },
    });

    return this.billMapOrder(created);
  }

  async getBillingOrderById(
    tenantId: string,
    orderId: string,
    token?: string,
  ): Promise<BillingOrderRecord | null> {
    void token;
    const order = await this.prisma.billingOrder.findFirst({ where: { id: orderId, tenantId } });
    return order ? this.billMapOrder(order) : null;
  }

  async findBillingOrderByPayozaRef(
    ref: { orderId?: string; requestId?: string },
    token?: string,
  ): Promise<BillingOrderRecord | null> {
    void token;
    if (ref.orderId) {
      const byId = await this.prisma.billingOrder.findUnique({ where: { id: ref.orderId } });
      if (byId) return this.billMapOrder(byId);
    }
    if (ref.requestId) {
      const byRequest = await this.prisma.billingOrder.findFirst({
        where: { payozaRequestId: ref.requestId },
        orderBy: { createdAt: 'desc' },
      });
      if (byRequest) return this.billMapOrder(byRequest);
    }
    return null;
  }

  async listBillingOrders(tenantId: string, token?: string): Promise<BillingOrderRecord[]> {
    void token;
    const orders = await this.prisma.billingOrder.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
    return orders.map((order) => this.billMapOrder(order));
  }

  async updateBillingOrder(
    tenantId: string,
    orderId: string,
    patch: Partial<
      Pick<
        BillingOrderRecord,
        | 'status'
        | 'otpExpiresAtUtc'
        | 'expiresAtUtc'
        | 'paymentId'
        | 'transactionId'
        | 'receiptNumber'
        | 'webhookStatus'
        | 'lastError'
        | 'settledAt'
      >
    >,
    token?: string,
  ): Promise<BillingOrderRecord> {
    void token;
    const existing = await this.getBillingOrderById(tenantId, orderId);
    if (!existing) {
      throw new NotFoundError('Billing order not found');
    }

    const data: Prisma.BillingOrderUpdateInput = {};
    if (patch.status !== undefined) data.status = patch.status;
    if (patch.otpExpiresAtUtc !== undefined)
      data.otpExpiresAtUtc = this.parseDate(patch.otpExpiresAtUtc);
    if (patch.expiresAtUtc !== undefined) data.expiresAtUtc = this.parseDate(patch.expiresAtUtc);
    if (patch.paymentId !== undefined) data.paymentId = patch.paymentId;
    if (patch.transactionId !== undefined) data.transactionId = patch.transactionId;
    if (patch.receiptNumber !== undefined) data.receiptNumber = patch.receiptNumber;
    if (patch.webhookStatus !== undefined) data.webhookStatus = patch.webhookStatus;
    if (patch.lastError !== undefined) data.lastError = patch.lastError;
    if (patch.settledAt !== undefined) data.settledAt = this.parseDate(patch.settledAt);

    const updated = await this.prisma.billingOrder.update({ where: { id: orderId }, data });
    return this.billMapOrder(updated);
  }

  async activatePaidBillingOrder(
    input: {
      tenantId: string;
      orderId: string;
      paymentId: string;
      transactionId?: string | null;
      receiptNumber?: string | null;
      webhookStatus?: string | null;
      actorUid: string;
      source: 'verify_otp' | 'webhook' | 'poll';
    },
    token?: string,
  ): Promise<{
    alreadyActivated: boolean;
    order: BillingOrderRecord;
    tenantPlan: SubscriptionPlan;
    persistedPlanToDb: boolean;
  }> {
    void token;
    const existing = await this.getBillingOrderById(input.tenantId, input.orderId);
    if (!existing) {
      throw new NotFoundError('Billing order not found');
    }

    if (existing.status === 'paid' && existing.paymentId === input.paymentId) {
      const merged =
        input.webhookStatus && input.webhookStatus !== existing.webhookStatus
          ? await this.updateBillingOrder(existing.tenantId, existing.id, {
              webhookStatus: input.webhookStatus,
            })
          : existing;
      return {
        alreadyActivated: true,
        order: merged,
        tenantPlan: existing.planId,
        persistedPlanToDb: true,
      };
    }

    const nowIso = new Date().toISOString();
    const updatedOrder = await this.updateBillingOrder(existing.tenantId, existing.id, {
      status: 'paid',
      paymentId: input.paymentId,
      transactionId: input.transactionId ?? existing.transactionId,
      receiptNumber: input.receiptNumber ?? existing.receiptNumber,
      webhookStatus: input.webhookStatus ?? existing.webhookStatus,
      lastError: null,
      settledAt: existing.settledAt ?? nowIso,
    });

    let persistedPlanToDb = false;
    try {
      await this.prisma.tenant.update({
        where: { id: existing.tenantId },
        data: { subscriptionPlan: existing.planId },
      });
      persistedPlanToDb = true;
    } catch {
      // Tenant row missing or plan mutation rejected — activation still stands.
      persistedPlanToDb = false;
    }

    return {
      alreadyActivated: false,
      order: updatedOrder,
      tenantPlan: existing.planId,
      persistedPlanToDb,
    };
  }

  private billMapOrder(order: BillingOrder): BillingOrderRecord {
    return {
      id: order.id,
      tenantId: order.tenantId,
      userId: order.userId,
      customerEmail: order.customerEmail,
      planId: order.planId,
      serviceName: order.serviceName,
      amountUsd: order.amountUsd,
      amountMinor: order.amountMinor,
      currency: order.currency as 'USD',
      provider: order.provider as 'payoza',
      payozaRequestId: order.payozaRequestId,
      status: order.status,
      otpExpiresAtUtc: this.toNullableIsoString(order.otpExpiresAtUtc),
      expiresAtUtc: this.toNullableIsoString(order.expiresAtUtc),
      paymentId: order.paymentId,
      transactionId: order.transactionId,
      receiptNumber: order.receiptNumber,
      webhookStatus: order.webhookStatus,
      lastError: order.lastError,
      settledAt: this.toNullableIsoString(order.settledAt),
      createdAt: this.toIsoString(order.createdAt),
      updatedAt: this.toIsoString(order.updatedAt),
    };
  }
}
