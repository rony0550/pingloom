import { Router, type RequestHandler } from 'express';
import {
  CreateContactSegmentSchema,
  CreateCustomFieldSchema,
  CreateTagSchema,
  UpdateContactSegmentSchema,
  UpdateCustomFieldSchema,
  UpdatePipelineStagesSchema,
  UpdateTagSchema,
} from '../../../../../packages/shared/src/index.ts';
import { requireRole } from '../../middleware/tenant.ts';
import { validateBody } from '../../middleware/validate.ts';
import type { DataStore } from '../../services/datastore.interface.ts';
import type { CrmService } from './crm.service.ts';

export function createContactTagsRouter(
  store: DataStore,
  crmService: CrmService,
  requireAuth: RequestHandler,
  requireTenant: RequestHandler,
): Router {
  const router = Router();

  router.get('/', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const tenantId = req.tenant!.id;
      const token = req.auth!.rawToken;
      const [tags, contactsPage] = await Promise.all([
        store.listTags(tenantId, token),
        store.listContacts(tenantId, { page: 1, limit: 100, archived: 'all' }, token),
      ]);
      const counts = new Map<string, number>();
      for (const c of contactsPage.items) {
        for (const name of c.tags ?? []) {
          const key = name.toLowerCase();
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
      }
      const enriched = tags.map((tag) => ({
        ...tag,
        contactCount: counts.get(tag.name.toLowerCase()) ?? tag.contactCount ?? 0,
      }));
      res.status(200).json({
        success: true,
        data: { tags: enriched },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager', 'agent'),
    validateBody(CreateTagSchema),
    async (req, res, next) => {
      try {
        const tag = await crmService.createTag(req.tenant!.id, req.body, req.auth!.rawToken);
        res.status(201).json({
          success: true,
          data: { tag },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    '/:tagId',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager', 'agent'),
    validateBody(UpdateTagSchema),
    async (req, res, next) => {
      try {
        const tag = await crmService.updateTag(
          req.tenant!.id,
          String(req.params.tagId),
          req.body,
          req.auth!.rawToken,
        );
        res.status(200).json({
          success: true,
          data: { tag },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.delete(
    '/:tagId',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    async (req, res, next) => {
      try {
        await store.deleteTag(req.tenant!.id, String(req.params.tagId), req.auth!.rawToken);
        res.status(200).json({
          success: true,
          data: { deleted: true },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}

export function createContactCustomFieldsRouter(
  store: DataStore,
  crmService: CrmService,
  requireAuth: RequestHandler,
  requireTenant: RequestHandler,
): Router {
  const router = Router();

  router.get('/', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const fields = await store.listCustomFields(req.tenant!.id, req.auth!.rawToken);
      res.status(200).json({
        success: true,
        data: { fields },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    validateBody(CreateCustomFieldSchema),
    async (req, res, next) => {
      try {
        const field = await crmService.createCustomField(
          req.tenant!.id,
          req.body,
          req.auth!.rawToken,
        );
        res.status(201).json({
          success: true,
          data: { field },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    '/:fieldId',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    validateBody(UpdateCustomFieldSchema),
    async (req, res, next) => {
      try {
        const field = await store.updateCustomField(
          req.tenant!.id,
          String(req.params.fieldId),
          req.body,
          req.auth!.rawToken,
        );
        res.status(200).json({
          success: true,
          data: { field },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.delete(
    '/:fieldId',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    async (req, res, next) => {
      try {
        await store.deleteCustomField(req.tenant!.id, String(req.params.fieldId), req.auth!.rawToken);
        res.status(200).json({
          success: true,
          data: { deleted: true },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}

export function createContactPipelineRouter(
  store: DataStore,
  crmService: CrmService,
  requireAuth: RequestHandler,
  requireTenant: RequestHandler,
): Router {
  const router = Router();

  router.get('/', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const pipeline = await crmService.getContactPipeline(req.tenant!.id, req.auth!.rawToken);
      res.status(200).json({
        success: true,
        data: pipeline,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  const handleUpdateStages: RequestHandler = async (req, res, next) => {
    try {
      const stages = await store.upsertLeadStatusStages(
        req.tenant!.id,
        req.body.stages,
        req.auth!.rawToken,
      );
      res.status(200).json({
        success: true,
        data: { stages },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  };

  router.put(
    '/statuses',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    validateBody(UpdatePipelineStagesSchema),
    handleUpdateStages,
  );

  router.patch(
    '/statuses',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    validateBody(UpdatePipelineStagesSchema),
    handleUpdateStages,
  );

  return router;
}

export function createContactSegmentsRouter(
  store: DataStore,
  crmService: CrmService,
  requireAuth: RequestHandler,
  requireTenant: RequestHandler,
): Router {
  const router = Router();

  router.get('/', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const segments = await crmService.listSegmentsWithCounts(req.tenant!.id, req.auth!.rawToken);
      res.status(200).json({
        success: true,
        data: { segments },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager', 'agent'),
    validateBody(CreateContactSegmentSchema),
    async (req, res, next) => {
      try {
        const segment = await crmService.createSegment(
          req.tenant!.id,
          {
            ...req.body,
            createdBy: req.auth!.uid,
          },
          req.auth!.rawToken,
        );
        res.status(201).json({
          success: true,
          data: { segment },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    '/:segmentId',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager', 'agent'),
    validateBody(UpdateContactSegmentSchema),
    async (req, res, next) => {
      try {
        const segment = await store.updateSegment(
          req.tenant!.id,
          String(req.params.segmentId),
          req.body,
          req.auth!.rawToken,
        );
        res.status(200).json({
          success: true,
          data: { segment },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.delete(
    '/:segmentId',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    async (req, res, next) => {
      try {
        await store.deleteSegment(
          req.tenant!.id,
          String(req.params.segmentId),
          req.auth!.rawToken,
        );
        res.status(200).json({
          success: true,
          data: { deleted: true },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/:segmentId/contacts', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
      const data = await crmService.getSegmentContacts(
        req.tenant!.id,
        String(req.params.segmentId),
        page,
        limit,
        req.auth!.rawToken,
      );
      res.status(200).json({
        success: true,
        data,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
