import { Router, type Request, type RequestHandler } from 'express';
import {
  AssignConversationSchema,
  ConversationHandoverSchema,
  CreateInternalNoteSchema,
  TeamAnalyticsQuerySchema,
  UpdateInboxConversationStatusSchema,
  UpdateInternalNoteSchema,
  type TeamRole,
} from '../../../../../packages/shared/src/index.ts';
import { requireRole } from '../../middleware/tenant.ts';
import { validateBody } from '../../middleware/validate.ts';
import type { DataStore } from '../../services/datastore.interface.ts';
import { InboxService, type InboxActorContext } from './inbox.service.ts';

function buildInboxActor(req: Request): InboxActorContext {
  return {
    actorId: req.auth!.uid,
    actorName: req.auth!.name || req.auth!.email || req.auth!.uid,
    role: (req.tenantMembership?.role as TeamRole) || 'agent',
    token: req.auth!.rawToken,
  };
}

export function createInboxRouter(
  store: DataStore,
  inboxService: InboxService,
  requireAuth: RequestHandler,
  requireTenant: RequestHandler,
): Router {
  const router = Router();

  router.patch(
    '/conversations/:conversationId/status',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager', 'agent'),
    validateBody(UpdateInboxConversationStatusSchema),
    async (req, res, next) => {
      try {
        const status = req.body.status;
        const updated = await inboxService.setConversationStatus(
          req.tenant!.id,
          String(req.params.conversationId),
          status,
          buildInboxActor(req),
        );
        res.status(200).json({ success: true, data: { conversation: updated }, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/conversations/:conversationId/assign',
    requireAuth,
    requireTenant,
    validateBody(AssignConversationSchema),
    async (req, res, next) => {
      try {
        const result = await inboxService.assignConversation(
          req.tenant!.id,
          String(req.params.conversationId),
          req.body,
          buildInboxActor(req),
        );
        res.status(200).json({ success: true, data: result, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.delete(
    '/conversations/:conversationId/assign',
    requireAuth,
    requireTenant,
    async (req, res, next) => {
      try {
        const result = await inboxService.assignConversation(
          req.tenant!.id,
          String(req.params.conversationId),
          { agentId: null, mode: 'manual' },
          buildInboxActor(req),
        );
        res.status(200).json({ success: true, data: result, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get(
    '/conversations/:conversationId/assignment-history',
    requireAuth,
    requireTenant,
    async (req, res, next) => {
      try {
        const history = await inboxService.listAssignmentHistory(
          req.tenant!.id,
          String(req.params.conversationId),
          req.auth!.rawToken,
        );
        res.status(200).json({ success: true, data: { history }, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get(
    '/conversations/:conversationId/notes',
    requireAuth,
    requireTenant,
    async (req, res, next) => {
      try {
        const notes = await inboxService.listInternalNotes(
          req.tenant!.id,
          String(req.params.conversationId),
          req.auth!.rawToken,
        );
        res.status(200).json({ success: true, data: { notes }, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/conversations/:conversationId/notes',
    requireAuth,
    requireTenant,
    validateBody(CreateInternalNoteSchema),
    async (req, res, next) => {
      try {
        const note = await inboxService.addInternalNote(
          req.tenant!.id,
          String(req.params.conversationId),
          req.body,
          buildInboxActor(req),
        );
        res.status(201).json({ success: true, data: { note }, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    '/notes/:noteId',
    requireAuth,
    requireTenant,
    validateBody(UpdateInternalNoteSchema),
    async (req, res, next) => {
      try {
        const note = await inboxService.updateInternalNote(
          req.tenant!.id,
          String(req.params.noteId),
          req.body.content,
          buildInboxActor(req),
        );
        res.status(200).json({ success: true, data: { note }, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.delete(
    '/notes/:noteId',
    requireAuth,
    requireTenant,
    async (req, res, next) => {
      try {
        await inboxService.deleteInternalNote(
          req.tenant!.id,
          String(req.params.noteId),
          buildInboxActor(req),
        );
        res.status(200).json({ success: true, data: { deleted: true }, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/conversations/:conversationId/handover',
    requireAuth,
    requireTenant,
    validateBody(ConversationHandoverSchema),
    async (req, res, next) => {
      try {
        const handover = await inboxService.setHandover(
          req.tenant!.id,
          String(req.params.conversationId),
          'human_takeover',
          req.body.reason ?? null,
          buildInboxActor(req),
        );
        res.status(200).json({ success: true, data: { handover }, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/conversations/:conversationId/resume-ai',
    requireAuth,
    requireTenant,
    validateBody(ConversationHandoverSchema),
    async (req, res, next) => {
      try {
        const handover = await inboxService.setHandover(
          req.tenant!.id,
          String(req.params.conversationId),
          'resume_ai',
          req.body.reason ?? null,
          buildInboxActor(req),
        );
        res.status(200).json({ success: true, data: { handover }, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get(
    '/conversations/:conversationId/handovers',
    requireAuth,
    requireTenant,
    async (req, res, next) => {
      try {
        const handovers = await inboxService.listHandovers(
          req.tenant!.id,
          String(req.params.conversationId),
          req.auth!.rawToken,
        );
        res.status(200).json({ success: true, data: { handovers }, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/analytics', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const parsed = TeamAnalyticsQuerySchema.safeParse(req.query);
      const query = parsed.success ? parsed.data : {};
      const analytics = await inboxService.getAnalytics(
        req.tenant!.id,
        query,
        req.auth!.rawToken,
      );
      res.status(200).json({ success: true, data: { analytics }, requestId: req.requestId });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
