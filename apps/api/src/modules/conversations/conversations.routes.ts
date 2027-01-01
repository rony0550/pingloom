import { Router, type RequestHandler } from 'express';
import {
  ListConversationsQuerySchema,
  SendConversationMessageSchema,
  UpdateConversationSchema,
  UpdateHandlingModeSchema,
} from '../../../../../packages/shared/src/index.ts';
import { requireRole } from '../../middleware/tenant.ts';
import { validateBody } from '../../middleware/validate.ts';
import type { DataStore } from '../../services/datastore.interface.ts';
import { NotFoundError } from '../../utils/errors.ts';
import type { WhatsAppMessageService } from '../whatsapp/services/whatsapp-message.service.ts';
import { WhatsAppPolicyService } from '../whatsapp/services/whatsapp-policy.service.ts';

export function createConversationsRouter(
  store: DataStore,
  messageService: WhatsAppMessageService,
  requireAuth: RequestHandler,
  requireTenant: RequestHandler,
  authRateLimiter: RequestHandler,
): Router {
  const router = Router();
  const policyService = new WhatsAppPolicyService();

  // List tenant conversations with search, status, handlingMode, and unread filtering
  router.get('/', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const parsed = ListConversationsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        next(parsed.error);
        return;
      }

      const result = await store.listConversations(req.tenant!.id, parsed.data, req.auth!.rawToken);

      res.status(200).json({
        success: true,
        data: result,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  // Get single conversation details + contact + messages + live 24h window status
  router.get('/:conversationId', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const tenantId = req.tenant!.id;
      const conversationId = String(req.params.conversationId);
      const token = req.auth!.rawToken;

      const conversation = await store.getConversationById(tenantId, conversationId, token);
      if (!conversation || conversation.tenantId !== tenantId) {
        next(new NotFoundError('Conversation not found in this workspace'));
        return;
      }

      const [contact, messages] = await Promise.all([
        conversation.contactId
          ? store.getContactById(tenantId, conversation.contactId, token)
          : Promise.resolve(null),
        store.listConversationMessages(tenantId, conversationId, 100, token),
      ]);

      const serviceWindow = policyService.getServiceWindowState(conversation);

      res.status(200).json({
        success: true,
        data: {
          conversation,
          contact,
          messages,
          serviceWindow,
        },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  // Update conversation status, handlingMode, or clear unread count
  router.patch(
    '/:conversationId',
    requireAuth,
    requireTenant,
    validateBody(UpdateConversationSchema),
    async (req, res, next) => {
      try {
        const tenantId = req.tenant!.id;
        const conversationId = String(req.params.conversationId);
        const token = req.auth!.rawToken;
        const body = req.body as {
          status?: 'open' | 'closed' | 'archived';
          handlingMode?: 'AI_ACTIVE' | 'AI_PAUSED' | 'HUMAN_HANDLING';
          markRead?: boolean;
        };

        const existing = await store.getConversationById(tenantId, conversationId, token);
        if (!existing || existing.tenantId !== tenantId) {
          next(new NotFoundError('Conversation not found in this workspace'));
          return;
        }

        const updated = await store.updateConversation(
          tenantId,
          conversationId,
          {
            status: body.status,
            handlingMode: body.handlingMode,
            unreadCount: body.markRead ? 0 : undefined,
          },
          token,
        );

        res.status(200).json({
          success: true,
          data: { conversation: updated },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // Get messages inside a tenant conversation
  router.get('/:conversationId/messages', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const tenantId = req.tenant!.id;
      const conversationId = String(req.params.conversationId);
      const token = req.auth!.rawToken;
      const rawLimit = Number(req.query.limit ?? 100);
      const limit = Number.isFinite(rawLimit) ? Math.min(200, Math.max(1, Math.trunc(rawLimit))) : 100;

      const conversation = await store.getConversationById(tenantId, conversationId, token);
      if (!conversation || conversation.tenantId !== tenantId) {
        next(new NotFoundError('Conversation not found in this workspace'));
        return;
      }

      const messages = await store.listConversationMessages(tenantId, conversationId, limit, token);

      if (req.query.markRead === 'true' && conversation.unreadCount > 0) {
        await store.updateConversation(tenantId, conversationId, { unreadCount: 0 }, token);
      }

      res.status(200).json({
        success: true,
        data: {
          conversationId,
          messages,
          serviceWindow: policyService.getServiceWindowState(conversation),
        },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  // Send a manual text or approved template message over official WhatsApp Cloud API
  router.post(
    '/:conversationId/messages',
    authRateLimiter,
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager', 'agent'),
    validateBody(SendConversationMessageSchema),
    async (req, res, next) => {
      try {
        const tenant = req.tenant!;
        const auth = req.auth!;
        const conversationId = String(req.params.conversationId);

        const result = await messageService.sendManualMessage({
          tenantId: tenant.id,
          actorUid: auth.uid,
          conversationId,
          input: req.body,
          token: auth.rawToken,
        });

        await store.recordActivityEvent(
          tenant.id,
          auth.uid,
          'whatsapp.message.manual_sent',
          `Sent manual ${req.body.type} message in conversation ${conversationId}`,
          auth.rawToken,
        );

        res.status(201).json({
          success: true,
          data: result,
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // Switch conversation handling mode (AI_ACTIVE / AI_PAUSED / HUMAN_HANDLING)
  router.post(
    '/:conversationId/handling-mode',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager', 'agent'),
    validateBody(UpdateHandlingModeSchema),
    async (req, res, next) => {
      try {
        const tenantId = req.tenant!.id;
        const conversationId = String(req.params.conversationId);
        const token = req.auth!.rawToken;
        const { handlingMode } = req.body as {
          handlingMode: 'AI_ACTIVE' | 'AI_PAUSED' | 'HUMAN_HANDLING';
        };

        const existing = await store.getConversationById(tenantId, conversationId, token);
        if (!existing || existing.tenantId !== tenantId) {
          next(new NotFoundError('Conversation not found in this workspace'));
          return;
        }

        const updated = await store.updateConversation(
          tenantId,
          conversationId,
          { handlingMode },
          token,
        );

        await store.recordActivityEvent(
          tenantId,
          req.auth!.uid,
          'conversation.handling_mode.updated',
          `Changed conversation ${conversationId} handling mode to ${handlingMode}`,
          token,
        );

        res.status(200).json({
          success: true,
          data: { conversation: updated },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // Close a conversation
  router.post(
    '/:conversationId/close',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager', 'agent'),
    async (req, res, next) => {
      try {
        const tenantId = req.tenant!.id;
        const conversationId = String(req.params.conversationId);
        const token = req.auth!.rawToken;

        const existing = await store.getConversationById(tenantId, conversationId, token);
        if (!existing || existing.tenantId !== tenantId) {
          next(new NotFoundError('Conversation not found in this workspace'));
          return;
        }

        const updated = await store.updateConversation(
          tenantId,
          conversationId,
          { status: 'closed', unreadCount: 0 },
          token,
        );

        res.status(200).json({
          success: true,
          data: { conversation: updated },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // Reopen a closed or archived conversation
  router.post(
    '/:conversationId/reopen',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager', 'agent'),
    async (req, res, next) => {
      try {
        const tenantId = req.tenant!.id;
        const conversationId = String(req.params.conversationId);
        const token = req.auth!.rawToken;

        const existing = await store.getConversationById(tenantId, conversationId, token);
        if (!existing || existing.tenantId !== tenantId) {
          next(new NotFoundError('Conversation not found in this workspace'));
          return;
        }

        const updated = await store.updateConversation(
          tenantId,
          conversationId,
          { status: 'open' },
          token,
        );

        res.status(200).json({
          success: true,
          data: { conversation: updated },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
