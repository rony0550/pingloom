/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Router, type RequestHandler } from 'express';
import {
  CreateKnowledgeBaseSchema,
  UpdateKnowledgeBaseSchema,
  SearchKnowledgeSchema,
  AssignBotKnowledgeBaseSchema,
} from '../../../../../packages/shared/src/index.ts';
import { ValidationError } from '../../utils/errors.ts';
import type { KnowledgeBaseService } from './knowledge-base.service.ts';

export function createKnowledgeBaseRouter(
  kbService: KnowledgeBaseService,
  requireAuth: RequestHandler,
  requireTenant: RequestHandler,
): Router {
  const router = Router();

  router.get('/', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const kbs = await kbService.listKnowledgeBases(req.tenant!.id, req.auth!.rawToken);
      res.status(200).json({
        success: true,
        data: {
          knowledgeBases: kbs.knowledgeBases,
          usage: kbs.usage,
        },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const parseResult = CreateKnowledgeBaseSchema.safeParse(req.body);
      if (!parseResult.success) {
        throw new ValidationError('Invalid knowledge base parameters', parseResult.error.flatten());
      }

      const kb = await kbService.createKnowledgeBase(
        req.tenant!.id,
        parseResult.data,
        req.auth!.rawToken,
      );
      res.status(201).json({
        success: true,
        data: { knowledgeBase: kb },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/usage', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const usage = await kbService.getUsageSummary(req.tenant!.id, req.auth!.rawToken);
      res.status(200).json({
        success: true,
        data: { usage },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const kbData = await kbService.getKnowledgeBaseById(
        req.tenant!.id,
        String(req.params.id),
        req.auth!.rawToken,
      );
      if (!kbData) {
        res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Knowledge base not found' } });
        return;
      }
      res.status(200).json({
        success: true,
        data: { knowledgeBase: kbData.knowledgeBase, sources: kbData.sources },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const parseResult = UpdateKnowledgeBaseSchema.safeParse(req.body);
      if (!parseResult.success) {
        throw new ValidationError('Invalid update parameters', parseResult.error.flatten());
      }

      const kb = await kbService.updateKnowledgeBase(
        req.tenant!.id,
        String(req.params.id),
        parseResult.data,
        req.auth!.rawToken,
      );
      res.status(200).json({
        success: true,
        data: { knowledgeBase: kb },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/:id', requireAuth, requireTenant, async (req, res, next) => {
    try {
      await kbService.deleteKnowledgeBase(
        req.tenant!.id,
        String(req.params.id),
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
  });

  router.get('/:id/sources', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const sources = await kbService.listKnowledgeSources(
        req.tenant!.id,
        String(req.params.id),
        req.auth!.rawToken,
      );
      res.status(200).json({
        success: true,
        data: { sources },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/sources', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const { title, type, rawContent, sourceUrl, fileUrl, fileSize, mimeType } = req.body;
      if (!title || typeof title !== 'string') {
        throw new ValidationError('Source title is required');
      }

      const sourceType = typeof type === 'string' && type.trim() ? type.trim().toLowerCase() : 'txt';
      if (!rawContent && !sourceUrl) {
        throw new ValidationError('Provide text content or a website URL to index');
      }

      const source = await kbService.createKnowledgeSource(
        req.tenant!.id,
        String(req.params.id),
        {
          title,
          type: sourceType,
          rawContent,
          sourceUrl,
          fileUrl,
          fileSize,
          mimeType,
        },
        req.auth!.rawToken,
      );

      res.status(201).json({
        success: true,
        data: { source },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/:id/sources/:sourceId', requireAuth, requireTenant, async (req, res, next) => {
    try {
      await kbService.deleteKnowledgeSource(
        req.tenant!.id,
        String(req.params.id),
        String(req.params.sourceId),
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
  });

  router.post('/:id/search', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const parseResult = SearchKnowledgeSchema.safeParse(req.body);
      if (!parseResult.success) {
        throw new ValidationError('Invalid search parameters', parseResult.error.flatten());
      }

      const results = await kbService.searchKnowledge({
        tenantId: req.tenant!.id,
        knowledgeBaseId: String(req.params.id),
        query: parseResult.data.query,
        similarityThreshold: parseResult.data.similarityThreshold,
        topK: parseResult.data.topK,
        token: req.auth!.rawToken,
      });

      res.status(200).json({
        success: true,
        data: { results },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

export function createBotKnowledgeBaseRouter(
  kbService: KnowledgeBaseService,
  requireAuth: RequestHandler,
  requireTenant: RequestHandler,
): Router {
  const router = Router({ mergeParams: true });

  router.get('/', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const botId = String(req.params.botId);
      const assignments = await kbService.listBotKnowledgeBases(
        req.tenant!.id,
        botId,
        req.auth!.rawToken,
      );
      res.status(200).json({
        success: true,
        data: { assignments },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const botId = String(req.params.botId);
      const parseResult = AssignBotKnowledgeBaseSchema.safeParse(req.body);
      if (!parseResult.success) {
        throw new ValidationError('Invalid assignment parameters', parseResult.error.flatten());
      }

      const assignment = await kbService.assignBotKnowledgeBase(
        req.tenant!.id,
        botId,
        parseResult.data,
        req.auth!.rawToken,
      );
      res.status(201).json({
        success: true,
        data: { assignment },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/:knowledgeBaseId', requireAuth, requireTenant, async (req, res, next) => {
    try {
      const botId = String(req.params.botId);
      const knowledgeBaseId = String(req.params.knowledgeBaseId);
      await kbService.unassignBotKnowledgeBase(
        req.tenant!.id,
        botId,
        knowledgeBaseId,
        req.auth!.rawToken,
      );
      res.status(200).json({
        success: true,
        data: { unassigned: true },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
