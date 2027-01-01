import crypto from 'node:crypto';
import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  CreatePayozaCheckoutSchema,
  PAYOZA_OTP_DASHBOARD_URL,
  PLAN_ENTITLEMENTS,
  VerifyPayozaOtpSchema,
  type BillingOrderStatus,
  type BillingPlansResponse,
  type PaidSubscriptionPlan,
} from '../../../../../packages/shared/src/index.ts';
import { requireRole } from '../../middleware/tenant.ts';
import { validateBody } from '../../middleware/validate.ts';
import type { DataStore } from '../../services/datastore.interface.ts';
import { AppError, NotFoundError, ValidationError } from '../../utils/errors.ts';
import { logStructured } from '../../utils/logger.ts';
import { PayozaApiError, type IPayozaService } from './payoza.service.ts';

function normalizePayozaOrderStatus(rawStatus: string | undefined): BillingOrderStatus {
  const s = (rawStatus || '').trim().toLowerCase();
  if (s === 'settled' || s === 'paid') return 'paid';
  if (s === 'otp_generated') return 'otp_generated';
  if (s === 'otp_verified') return 'otp_verified';
  if (s === 'expired') return 'expired';
  if (s === 'locked') return 'locked';
  if (s === 'failed') return 'failed';
  return 'awaiting_otp';
}

function generateOrderId(): string {
  return `ord_${crypto.randomBytes(10).toString('hex')}`;
}

export function createBillingRouter(
  store: DataStore,
  payozaService: IPayozaService,
  requireAuth: RequestHandler,
  requireTenant: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth, requireTenant);

  router.get('/plans', (req, res) => {
    const canManageBilling =
      req.tenantMembership?.role === 'owner' || req.tenantMembership?.role === 'admin';
    const payload: BillingPlansResponse = {
      provider: 'payoza',
      providerLabel: 'Pay with Payoza (USD Wallet)',
      websiteId: payozaService.websiteId,
      otpDashboardUrl: PAYOZA_OTP_DASHBOARD_URL,
      webhookConfigured: payozaService.isWebhookConfigured(),
      plans: [PLAN_ENTITLEMENTS.free, PLAN_ENTITLEMENTS.pro, PLAN_ENTITLEMENTS.enterprise],
      currentPlan: req.tenant!.subscriptionPlan,
      canManageBilling,
    };

    res.status(200).json({
      success: true,
      data: payload,
      requestId: req.requestId,
    });
  });

  router.get('/orders', async (req, res, next) => {
    try {
      const items = await store.listBillingOrders(req.tenant!.id, req.auth!.rawToken);
      res.status(200).json({
        success: true,
        data: { items, total: items.length },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/payoza/checkout',
    requireRole('owner', 'admin'),
    validateBody(CreatePayozaCheckoutSchema),
    async (req, res, next) => {
      try {
        const body = req.body as { planId: PaidSubscriptionPlan; customerEmail?: string };
        const plan = PLAN_ENTITLEMENTS[body.planId];
        if (!plan) {
          next(new ValidationError('Invalid subscription plan selected'));
          return;
        }

        // Authoritative server-side pricing — never trust client-supplied amounts
        const amountUsd = Number(plan.priceUsd).toFixed(2);
        const amountMinor = Math.round(Number(amountUsd) * 100);
        const customerEmail = (body.customerEmail || req.auth!.email || '').trim().toLowerCase();
        if (!customerEmail) {
          next(new ValidationError('A valid Payoza account email address is required'));
          return;
        }

        const orderId = generateOrderId();
        const serviceName = `Pingloom ${plan.label} Plan (${req.tenant!.name})`.slice(0, 120);

        const payozaRes = await payozaService.createCheckoutRequest({
          customerEmail,
          amountUsd,
          serviceName,
          orderId,
        });

        const order = await store.createBillingOrder(
          {
            id: orderId,
            tenantId: req.tenant!.id,
            userId: req.auth!.uid,
            customerEmail,
            planId: body.planId,
            serviceName,
            amountUsd,
            amountMinor: payozaRes.request.amountMinor ?? amountMinor,
            currency: 'USD',
            provider: 'payoza',
            payozaRequestId: payozaRes.request.requestId,
            status: normalizePayozaOrderStatus(payozaRes.request.status),
            otpExpiresAtUtc: payozaRes.request.otpExpiresAtUtc ?? null,
            expiresAtUtc: payozaRes.request.expiresAtUtc ?? null,
          },
          req.auth!.rawToken,
        );

        res.status(201).json({
          success: true,
          data: {
            order,
            request: payozaRes.request,
            otpDashboardUrl: PAYOZA_OTP_DASHBOARD_URL,
          },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/payoza/orders/:orderId/verify-otp',
    requireRole('owner', 'admin'),
    validateBody(VerifyPayozaOtpSchema),
    async (req, res, next) => {
      try {
        const orderId = req.params.orderId?.trim() || '';
        const { otp } = req.body as { otp: string };

        const existing = await store.getBillingOrderById(
          req.tenant!.id,
          orderId,
          req.auth!.rawToken,
        );
        if (!existing) {
          next(new NotFoundError('Billing order not found in this workspace'));
          return;
        }

        if (existing.status === 'paid' && existing.paymentId) {
          res.status(200).json({
            success: true,
            data: {
              verified: true,
              settled: true,
              alreadyPaid: true,
              order: existing,
              subscriptionPlan: existing.planId,
            },
            requestId: req.requestId,
          });
          return;
        }

        let verifyResult;
        try {
          verifyResult = await payozaService.verifyOtp(existing.payozaRequestId, otp);
        } catch (err) {
          if (err instanceof PayozaApiError && err.statusCode >= 400 && err.statusCode < 500) {
            const lowerMsg = err.message.toLowerCase();
            const inferredStatus: BillingOrderStatus = lowerMsg.includes('lock')
              ? 'locked'
              : lowerMsg.includes('expir')
                ? 'expired'
                : existing.status;
            const detailsObj =
              err.details && typeof err.details === 'object'
                ? (err.details as { request?: { status?: string } })
                : undefined;
            const nextStatus = detailsObj?.request?.status
              ? normalizePayozaOrderStatus(detailsObj.request.status)
              : inferredStatus;

            await store.updateBillingOrder(
              req.tenant!.id,
              existing.id,
              {
                status: nextStatus,
                lastError: err.message.slice(0, 400),
              },
              req.auth!.rawToken,
            );
          }
          next(err);
          return;
        }

        if (verifyResult.settled) {
          const paymentId =
            verifyResult.settlement?.paymentId ||
            verifyResult.request.paymentId ||
            `pay_${existing.payozaRequestId}`;
          const transactionId =
            verifyResult.settlement?.transactionId || verifyResult.request.transactionId || null;
          const receiptNumber =
            verifyResult.settlement?.receiptNumber || verifyResult.request.receiptNumber || null;
          const webhookStatus = verifyResult.settlement?.webhookStatus || null;

          const activation = await store.activatePaidBillingOrder(
            {
              tenantId: existing.tenantId,
              orderId: existing.id,
              paymentId,
              transactionId,
              receiptNumber,
              webhookStatus,
              actorUid: req.auth!.uid,
              source: 'verify_otp',
            },
            req.auth!.rawToken,
          );

          res.status(200).json({
            success: true,
            data: {
              verified: true,
              settled: true,
              alreadyPaid: activation.alreadyActivated,
              settlement: verifyResult.settlement,
              request: verifyResult.request,
              order: activation.order,
              subscriptionPlan: activation.tenantPlan,
              persistedPlanToDb: activation.persistedPlanToDb,
            },
            requestId: req.requestId,
          });
          return;
        }

        // Wallet could not be charged (e.g., insufficient balance) — do NOT fulfill order
        const settlementError =
          verifyResult.settlement?.error ||
          verifyResult.error ||
          'Wallet settlement could not be completed. Please top up your Payoza USD wallet and request a fresh OTP.';
        const updatedOrder = await store.updateBillingOrder(
          existing.tenantId,
          existing.id,
          {
            status: 'awaiting_otp',
            lastError: settlementError.slice(0, 400),
            webhookStatus: verifyResult.settlement?.webhookStatus ?? existing.webhookStatus,
          },
          req.auth!.rawToken,
        );

        res.status(200).json({
          success: true,
          data: {
            verified: verifyResult.verified,
            settled: false,
            settlement: verifyResult.settlement,
            request: verifyResult.request,
            order: updatedOrder,
            error: settlementError,
          },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get(
    '/payoza/orders/:orderId/status',
    requireRole('owner', 'admin'),
    async (req, res, next) => {
      try {
        const orderId = req.params.orderId?.trim() || '';
        const existing = await store.getBillingOrderById(
          req.tenant!.id,
          orderId,
          req.auth!.rawToken,
        );
        if (!existing) {
          next(new NotFoundError('Billing order not found in this workspace'));
          return;
        }

        if (existing.status === 'paid' && existing.paymentId) {
          res.status(200).json({
            success: true,
            data: {
              order: existing,
              settled: true,
              subscriptionPlan: existing.planId,
            },
            requestId: req.requestId,
          });
          return;
        }

        const statusRes = await payozaService.getCheckoutRequest(existing.payozaRequestId);
        const mappedStatus = normalizePayozaOrderStatus(statusRes.request.status);

        if (mappedStatus === 'paid') {
          const paymentId = statusRes.request.paymentId || `pay_${existing.payozaRequestId}`;
          const activation = await store.activatePaidBillingOrder(
            {
              tenantId: existing.tenantId,
              orderId: existing.id,
              paymentId,
              transactionId: statusRes.request.transactionId ?? null,
              receiptNumber: statusRes.request.receiptNumber ?? null,
              actorUid: req.auth!.uid,
              source: 'poll',
            },
            req.auth!.rawToken,
          );

          res.status(200).json({
            success: true,
            data: {
              order: activation.order,
              request: statusRes.request,
              settled: true,
              subscriptionPlan: activation.tenantPlan,
              persistedPlanToDb: activation.persistedPlanToDb,
            },
            requestId: req.requestId,
          });
          return;
        }

        const updatedOrder = await store.updateBillingOrder(
          existing.tenantId,
          existing.id,
          {
            status: mappedStatus,
            otpExpiresAtUtc: statusRes.request.otpExpiresAtUtc ?? existing.otpExpiresAtUtc,
            expiresAtUtc: statusRes.request.expiresAtUtc ?? existing.expiresAtUtc,
          },
          req.auth!.rawToken,
        );

        res.status(200).json({
          success: true,
          data: {
            order: updatedOrder,
            request: statusRes.request,
            settled: false,
          },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}

const PayozaWebhookPayloadSchema = z.object({
  event: z.string().trim().min(1).max(100),
  data: z.record(z.string(), z.unknown()).optional(),
  paymentId: z.string().optional(),
  transactionId: z.string().optional(),
  receiptNumber: z.string().optional(),
  orderId: z.string().optional(),
  requestId: z.string().optional(),
  amountMinor: z.number().optional(),
  amountUsd: z.union([z.string(), z.number()]).optional(),
});

export function createPayozaWebhookRouter(
  store: DataStore,
  payozaService: IPayozaService,
): Router {
  const router = Router();

  router.post('/payoza', async (req: Request, res, next) => {
    try {
      if (!payozaService.isWebhookConfigured()) {
        next(
          new AppError(
            503,
            'PAYOZA_WEBHOOK_NOT_CONFIGURED',
            'Payoza webhook signing secret is not configured on this server.',
          ),
        );
        return;
      }

      const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
      const signatureHeader =
        req.header('x-payoza-signature') ||
        req.header('x-webhook-signature') ||
        req.header('x-signature') ||
        req.header('x-hub-signature-256');

      if (!payozaService.verifyWebhookSignature(rawBody, signatureHeader)) {
        logStructured('warn', 'Rejected Payoza webhook with invalid signature', {
          requestId: req.requestId,
          hasSignature: Boolean(signatureHeader),
        });
        next(new AppError(401, 'INVALID_PAYOZA_SIGNATURE', 'Invalid Payoza webhook signature'));
        return;
      }

      const parsed = PayozaWebhookPayloadSchema.safeParse(req.body);
      if (!parsed.success) {
        next(new ValidationError('Malformed Payoza webhook payload'));
        return;
      }

      if (parsed.data.event !== 'payment.succeeded') {
        res.status(200).json({
          success: true,
          data: { ignored: true, event: parsed.data.event },
          requestId: req.requestId,
        });
        return;
      }

      const dataObj = parsed.data.data ?? {};
      const orderId =
        (typeof dataObj.orderId === 'string' ? dataObj.orderId : parsed.data.orderId)?.trim() ||
        undefined;
      const requestId =
        (typeof dataObj.requestId === 'string'
          ? dataObj.requestId
          : parsed.data.requestId)?.trim() || undefined;
      const paymentId =
        (typeof dataObj.paymentId === 'string'
          ? dataObj.paymentId
          : parsed.data.paymentId)?.trim() || '';
      const transactionId =
        (typeof dataObj.transactionId === 'string'
          ? dataObj.transactionId
          : parsed.data.transactionId)?.trim() || null;
      const receiptNumber =
        (typeof dataObj.receiptNumber === 'string'
          ? dataObj.receiptNumber
          : parsed.data.receiptNumber)?.trim() || null;

      if (!paymentId || (!orderId && !requestId)) {
        next(
          new ValidationError(
            'Webhook payment.succeeded requires paymentId and either orderId or requestId',
          ),
        );
        return;
      }

      const order = await store.findBillingOrderByPayozaRef({ orderId, requestId });
      if (!order) {
        logStructured('warn', 'Payoza webhook referenced unknown billing order', {
          requestId: req.requestId,
          orderId: orderId ?? null,
          payozaRequestId: requestId ?? null,
        });
        res.status(200).json({
          success: true,
          data: { matched: false },
          requestId: req.requestId,
        });
        return;
      }

      // Verify webhook amount matches order amount when provided
      const webhookAmountMinor =
        typeof dataObj.amountMinor === 'number'
          ? dataObj.amountMinor
          : typeof parsed.data.amountMinor === 'number'
            ? parsed.data.amountMinor
            : null;
      if (webhookAmountMinor !== null && webhookAmountMinor !== order.amountMinor) {
        logStructured('warn', 'Payoza webhook amount mismatch rejected', {
          orderId: order.id,
          expectedMinor: order.amountMinor,
          receivedMinor: webhookAmountMinor,
        });
        next(new AppError(400, 'AMOUNT_MISMATCH', 'Webhook payment amount does not match order'));
        return;
      }

      const activation = await store.activatePaidBillingOrder({
        tenantId: order.tenantId,
        orderId: order.id,
        paymentId,
        transactionId,
        receiptNumber,
        webhookStatus: 'delivered',
        actorUid: 'payoza_webhook',
        source: 'webhook',
      });

      res.status(200).json({
        success: true,
        data: {
          matched: true,
          alreadyActivated: activation.alreadyActivated,
          orderId: activation.order.id,
          status: activation.order.status,
          subscriptionPlan: activation.tenantPlan,
        },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
