import { Router, type Request, type RequestHandler } from 'express';
import {
  AssignContactTagsSchema,
  CreateContactNoteSchema,
  CreateContactSchema,
  ImportCsvContactsSchema,
  ListContactsQuerySchema,
  UpdateContactConsentSchema,
  UpdateContactSchema,
  UpdateLeadStatusSchema,
} from '../../../../../packages/shared/src/index.ts';
import { requireRole } from '../../middleware/tenant.ts';
import { validateBody } from '../../middleware/validate.ts';
import type { DataStore } from '../../services/datastore.interface.ts';
import { NotFoundError, ValidationError } from '../../utils/errors.ts';
import type { CrmImportExportService } from './crm-import-export.service.ts';
import type { CrmActorContext, CrmService } from './crm.service.ts';

function buildUserActor(req: Request): CrmActorContext {
  return {
    actorId: req.auth!.uid,
    actorType: 'user',
    actorName: req.auth!.name || req.auth!.email || req.auth!.uid,
    token: req.auth!.rawToken,
  };
}

export function createContactsRouter(
  store: DataStore,
  crmService: CrmService,
  importExportService: CrmImportExportService,
  requireAuth: RequestHandler,
  requireTenant: RequestHandler,
): Router {
  const router = Router();

  router.get('/', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const parsed = ListContactsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        next(parsed.error);
        return;
      }

      const result = await crmService.listContacts(req.tenant!.id, parsed.data, req.auth!.rawToken);

      res.status(200).json({
        success: true,
        data: result,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/stats', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const stats = await crmService.getContactStats(req.tenant!.id, req.auth!.rawToken);
      res.status(200).json({
        success: true,
        data: { stats },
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
    validateBody(CreateContactSchema),
    async (req, res, next) => {
      try {
        const contact = await crmService.createContact(
          req.tenant!.id,
          req.body,
          buildUserActor(req),
        );
        res.status(201).json({
          success: true,
          data: { contact },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/import',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    validateBody(ImportCsvContactsSchema),
    async (req, res, next) => {
      try {
        const result = await importExportService.importCsvContacts(
          req.tenant!.id,
          req.body,
          buildUserActor(req),
        );
        res.status(req.body.dryRun ? 200 : 201).json({
          success: true,
          data: result,
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/import/:jobId', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const tenantId = req.tenant!.id;
      const jobId = String(req.params.jobId);
      const token = req.auth!.rawToken;
      const job = await store.getContactImportJobById(tenantId, jobId, token);
      if (!job || job.tenantId !== tenantId) {
        next(new NotFoundError('Import job not found in this workspace'));
        return;
      }
      const rows = await store.listContactImportRows(tenantId, jobId, token);
      res.status(200).json({
        success: true,
        data: { job, rows },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/export', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const tenantId = req.tenant!.id;
      const token = req.auth!.rawToken;
      const parsed = ListContactsQuerySchema.safeParse({
        ...req.query,
        page: 1,
        limit: 100,
      });
      if (!parsed.success) {
        next(parsed.error);
        return;
      }

      const idsParam = typeof req.query.ids === 'string' ? req.query.ids.trim() : '';
      const selectedIds = idsParam
        ? new Set(idsParam.split(',').map((s) => s.trim()).filter(Boolean))
        : null;

      const customFieldsParam =
        typeof req.query.customFields === 'string' ? req.query.customFields.trim() : '';
      const selectedCustomFieldKeys = customFieldsParam
        ? customFieldsParam.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;

      // Gather up to 5000 matching contacts across pages
      const collected = [];
      let page = 1;
      let totalPages = 1;
      do {
        const result = await crmService.listContacts(
          tenantId,
          { ...parsed.data, page, limit: 100 },
          token,
        );
        collected.push(...result.items);
        totalPages = result.pagination.totalPages;
        page += 1;
      } while (page <= totalPages && collected.length < 5000);

      const finalContacts = selectedIds
        ? collected.filter((c) => selectedIds.has(c.id))
        : collected;

      const exported = await importExportService.exportContactsCsv(
        tenantId,
        finalContacts,
        selectedCustomFieldKeys,
        token,
      );

      if (req.query.format === 'json') {
        res.status(200).json({
          success: true,
          data: exported,
          requestId: req.requestId,
        });
        return;
      }

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${exported.fileName}"`);
      res.status(200).send(exported.csv);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:contactId', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const profile = await crmService.getContactProfile(
        req.tenant!.id,
        String(req.params.contactId),
        req.auth!.rawToken,
      );

      res.status(200).json({
        success: true,
        data: profile,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    '/:contactId',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager', 'agent'),
    validateBody(UpdateContactSchema),
    async (req, res, next) => {
      try {
        const updated = await crmService.updateContact(
          req.tenant!.id,
          String(req.params.contactId),
          req.body,
          buildUserActor(req),
        );

        res.status(200).json({
          success: true,
          data: { contact: updated },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.delete(
    '/:contactId',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager'),
    async (req, res, next) => {
      try {
        await crmService.deleteContact(
          req.tenant!.id,
          String(req.params.contactId),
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

  router.post(
    '/:contactId/archive',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager', 'agent'),
    async (req, res, next) => {
      try {
        const contact = await crmService.archiveContact(
          req.tenant!.id,
          String(req.params.contactId),
          buildUserActor(req),
        );
        res.status(200).json({
          success: true,
          data: { contact },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/:contactId/restore',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager', 'agent'),
    async (req, res, next) => {
      try {
        const contact = await crmService.restoreContact(
          req.tenant!.id,
          String(req.params.contactId),
          buildUserActor(req),
        );
        res.status(200).json({
          success: true,
          data: { contact },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/:contactId/tags',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager', 'agent'),
    validateBody(AssignContactTagsSchema),
    async (req, res, next) => {
      try {
        if (!req.body.tagIds?.length && !req.body.tagNames?.length) {
          next(new ValidationError('Provide tagIds or tagNames to assign.'));
          return;
        }
        const contact = await crmService.assignTagsToContact(
          req.tenant!.id,
          String(req.params.contactId),
          req.body,
          buildUserActor(req),
        );
        res.status(200).json({
          success: true,
          data: { contact },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.delete(
    '/:contactId/tags/:tagId',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager', 'agent'),
    async (req, res, next) => {
      try {
        const contact = await crmService.removeTagFromContact(
          req.tenant!.id,
          String(req.params.contactId),
          String(req.params.tagId),
          buildUserActor(req),
        );
        res.status(200).json({
          success: true,
          data: { contact },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    '/:contactId/lead-status',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager', 'agent'),
    validateBody(UpdateLeadStatusSchema),
    async (req, res, next) => {
      try {
        const contact = await crmService.updateContact(
          req.tenant!.id,
          String(req.params.contactId),
          { leadStatus: req.body.leadStatus },
          buildUserActor(req),
        );
        res.status(200).json({
          success: true,
          data: { contact },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    '/:contactId/consent',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager', 'agent'),
    validateBody(UpdateContactConsentSchema),
    async (req, res, next) => {
      try {
        const result = await crmService.updateContactConsent(
          req.tenant!.id,
          String(req.params.contactId),
          req.body,
          buildUserActor(req),
        );
        res.status(200).json({
          success: true,
          data: result,
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/:contactId/activities', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const limit = Math.min(200, Math.max(1, Number(req.query.limit || 100)));
      const activities = await crmService.listContactActivities(
        req.tenant!.id,
        String(req.params.contactId),
        limit,
        req.auth!.rawToken,
      );
      res.status(200).json({
        success: true,
        data: { activities },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:contactId/notes', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const notes = await crmService.listContactNotes(
        req.tenant!.id,
        String(req.params.contactId),
        req.auth!.rawToken,
      );
      res.status(200).json({
        success: true,
        data: { notes },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/:contactId/notes',
    requireAuth,
    requireTenant,
    requireRole('owner', 'admin', 'manager', 'agent'),
    validateBody(CreateContactNoteSchema),
    async (req, res, next) => {
      try {
        const note = await crmService.addContactNote(
          req.tenant!.id,
          String(req.params.contactId),
          req.body.content,
          buildUserActor(req),
        );
        res.status(201).json({
          success: true,
          data: { note },
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
