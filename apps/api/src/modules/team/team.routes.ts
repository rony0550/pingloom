import { Router, type Request, type RequestHandler } from 'express';
import {
  AcceptInvitationSchema,
  CreateInvitationSchema,
  UpdateAgentNotificationPreferenceSchema,
  UpdateMemberRoleSchema,
  UpdateMemberStatusSchema,
  UpdatePresenceSchema,
  type TeamRole,
} from '../../../../../packages/shared/src/index.ts';
import { requireRole } from '../../middleware/tenant.ts';
import { validateBody } from '../../middleware/validate.ts';
import type { DataStore } from '../../services/datastore.interface.ts';
import { TeamService, type TeamActorContext } from './team.service.ts';

function resolveRequestOrigin(req: Request): string | undefined {
  const origin = req.header('origin');
  if (origin) return origin;
  const host = req.header('x-forwarded-host') || req.header('host');
  if (!host) return undefined;
  const proto = req.header('x-forwarded-proto') || req.protocol || 'https';
  return `${proto}://${host}`;
}

function buildTeamActor(req: Request): TeamActorContext {
  return {
    actorId: req.auth!.uid,
    actorName: req.auth!.name || req.auth!.email || req.auth!.uid,
    role: (req.tenantMembership?.role as TeamRole) || 'agent',
    token: req.auth!.rawToken,
    baseUrl: resolveRequestOrigin(req),
  };
}

export function createTeamRouter(
  store: DataStore,
  teamService: TeamService,
  requireAuth: RequestHandler,
  requireTenant: RequestHandler,
): Router {
  const router = Router();

  router.get('/members', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const members = await teamService.listTeamMembers(req.tenant!.id, req.auth!.rawToken);
      res.status(200).json({ success: true, data: { members }, requestId: req.requestId });
    } catch (error) {
      next(error);
    }
  });

  router.get('/invitations', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const invitations = await teamService.listInvitations(req.tenant!.id, req.auth!.rawToken);
      res.status(200).json({ success: true, data: { invitations }, requestId: req.requestId });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/invitations',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin'),
    validateBody(CreateInvitationSchema),
    async (req, res, next) => {
      try {
        const result = await teamService.createInvitation(req.tenant!.id, req.body, buildTeamActor(req));
        res.status(201).json({ success: true, data: result, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/invitations/:invitationId/resend',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin'),
    async (req, res, next) => {
      try {
        const result = await teamService.resendInvitation(
          req.tenant!.id,
          String(req.params.invitationId),
          buildTeamActor(req),
        );
        res.status(200).json({ success: true, data: result, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.delete(
    '/invitations/:invitationId',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin'),
    async (req, res, next) => {
      try {
        await teamService.revokeInvitation(
          req.tenant!.id,
          String(req.params.invitationId),
          buildTeamActor(req),
        );
        res.status(200).json({ success: true, data: { revoked: true }, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/invitations/accept',
    requireAuth,
    validateBody(AcceptInvitationSchema),
    async (req, res, next) => {
      try {
        const membership = await teamService.acceptInvitation(req.body.token, {
          uid: req.auth!.uid,
          email: req.auth!.email || '',
          fullName: req.auth!.name || req.auth!.email || 'New Member',
          rawToken: req.auth!.rawToken,
        });
        res.status(200).json({ success: true, data: { membership }, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    '/members/:memberId/role',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin'),
    validateBody(UpdateMemberRoleSchema),
    async (req, res, next) => {
      try {
        const updated = await teamService.updateMemberRole(
          req.tenant!.id,
          String(req.params.memberId),
          req.body.role,
          buildTeamActor(req),
        );
        res.status(200).json({ success: true, data: { member: updated }, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    '/members/:memberId/status',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin'),
    validateBody(UpdateMemberStatusSchema),
    async (req, res, next) => {
      try {
        const updated = await teamService.updateMemberStatus(
          req.tenant!.id,
          String(req.params.memberId),
          req.body.status,
          buildTeamActor(req),
        );
        res.status(200).json({ success: true, data: { member: updated }, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.delete(
    '/members/:memberId',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin'),
    async (req, res, next) => {
      try {
        const result = await teamService.removeMember(
          req.tenant!.id,
          String(req.params.memberId),
          buildTeamActor(req),
        );
        res.status(200).json({ success: true, data: result, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/presence', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const presence = await teamService.getPresence(req.tenant!.id, req.auth!.rawToken);
      res.status(200).json({ success: true, data: { presence }, requestId: req.requestId });
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    '/presence',
    requireAuth,
    requireTenant,
    validateBody(UpdatePresenceSchema),
    async (req, res, next) => {
      try {
        const presence = await teamService.updatePresence(
          req.tenant!.id,
          req.auth!.uid,
          req.body.status,
          req.auth!.rawToken,
        );
        res.status(200).json({ success: true, data: { presence }, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/notifications', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const notifications = await teamService.listNotifications(
        req.tenant!.id,
        req.auth!.uid,
        req.auth!.rawToken,
      );
      res.status(200).json({ success: true, data: { notifications }, requestId: req.requestId });
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    '/notifications/:notificationId/read',
    requireAuth,
    requireTenant,
    async (req, res, next) => {
      try {
        const notification = await teamService.markNotificationRead(
          req.tenant!.id,
          req.auth!.uid,
          String(req.params.notificationId),
          req.auth!.rawToken,
        );
        res.status(200).json({ success: true, data: { notification }, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post('/notifications/read-all', requireAuth, requireTenant, async (req, res, next) => {
    try {
      await teamService.markAllNotificationsRead(
        req.tenant!.id,
        req.auth!.uid,
        req.auth!.rawToken,
      );
      res.status(200).json({ success: true, data: { markedAllRead: true }, requestId: req.requestId });
    } catch (error) {
      next(error);
    }
  });

  router.get('/notification-preferences', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const preferences = await teamService.getAgentNotificationPreferences(
        req.tenant!.id,
        req.auth!.uid,
        req.auth!.rawToken,
      );
      res.status(200).json({ success: true, data: { preferences }, requestId: req.requestId });
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    '/notification-preferences',
    requireAuth,
    requireTenant,
    validateBody(UpdateAgentNotificationPreferenceSchema),
    async (req, res, next) => {
      try {
        const preferences = await teamService.updateAgentNotificationPreferences(
          req.tenant!.id,
          req.auth!.uid,
          req.body,
          req.auth!.rawToken,
        );
        res.status(200).json({ success: true, data: { preferences }, requestId: req.requestId });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
