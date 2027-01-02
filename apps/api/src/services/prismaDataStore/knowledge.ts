import crypto from 'node:crypto';
import type { AIBotKnowledgeBase, KnowledgeBase, KnowledgeSource, Prisma } from '@prisma/client';
import type {
  AIBotKnowledgeBaseRecord,
  KnowledgeBaseCategory,
  KnowledgeBaseRecord,
  KnowledgeBaseUsageSummary,
  KnowledgeSearchResultItem,
  KnowledgeSourceRecord,
  KnowledgeSourceType,
} from '../../../../../packages/shared/src/index.ts';
import {
  KNOWLEDGE_BASE_CATEGORIES,
  KNOWLEDGE_SOURCE_TYPES,
} from '../../../../../packages/shared/src/index.ts';
import { NotFoundError, ValidationError } from '../../utils/errors.ts';
import {
  chunkKnowledgeText,
  computeTextEmbedding,
  scoreChunkRelevance,
} from '../../modules/knowledge-base/knowledge-rag.ts';
import { CrmModule } from './crm.ts';

/**
 * Knowledge base, source, chunk and bot-assignment persistence.
 *
 * Ported from the Firestore REST implementation. Audit/auth concerns are now
 * handled by Express middleware, so the legacy `token` parameter is kept only
 * for interface compatibility and is intentionally unused.
 */

function normalizeKbCategory(category?: string): KnowledgeBaseCategory {
  const raw = (category || 'custom').trim().toLowerCase();
  const mapped = raw === 'faq' ? 'faqs' : raw;
  if ((KNOWLEDGE_BASE_CATEGORIES as readonly string[]).includes(mapped)) {
    return mapped as KnowledgeBaseCategory;
  }
  return 'custom';
}

function normalizeKbSourceType(type?: string, sourceUrl?: string | null): KnowledgeSourceType {
  const raw = (type || (sourceUrl ? 'url' : 'txt')).trim().toLowerCase();
  const mapped = raw === 'text' ? 'txt' : raw;
  if ((KNOWLEDGE_SOURCE_TYPES as readonly string[]).includes(mapped)) {
    return mapped as KnowledgeSourceType;
  }
  return 'txt';
}

function computeKbStats(sources: KnowledgeSourceRecord[]): {
  documentCount: number;
  completedDocumentCount: number;
  processingDocumentCount: number;
  failedDocumentCount: number;
  totalStorageBytes: number;
} {
  return {
    documentCount: sources.length,
    completedDocumentCount: sources.filter((s) => s.processingStatus === 'completed').length,
    processingDocumentCount: sources.filter((s) => s.processingStatus === 'processing').length,
    failedDocumentCount: sources.filter((s) => s.processingStatus === 'failed').length,
    totalStorageBytes: sources.reduce((acc, s) => acc + (s.fileSize || s.extractedTextLength || 0), 0),
  };
}

function computeKbUsageSummary(
  tenantId: string,
  knowledgeBases: KnowledgeBaseRecord[],
  sources: KnowledgeSourceRecord[],
): KnowledgeBaseUsageSummary {
  return {
    tenantId,
    totalKnowledgeBases: knowledgeBases.length,
    totalDocuments: sources.length,
    completedDocuments: sources.filter((s) => s.processingStatus === 'completed').length,
    processingDocuments: sources.filter((s) => s.processingStatus === 'processing').length,
    failedDocuments: sources.filter((s) => s.processingStatus === 'failed').length,
    totalStorageBytes: sources.reduce((acc, s) => acc + (s.fileSize || s.extractedTextLength || 0), 0),
  };
}

export class KnowledgeModule extends CrmModule {
  async listKnowledgeBases(
    tenantId: string,
    token?: string,
  ): Promise<{ knowledgeBases: KnowledgeBaseRecord[]; usage: KnowledgeBaseUsageSummary }> {
    void token;
    const [kbRows, sourceRows] = await Promise.all([
      this.prisma.knowledgeBase.findMany({ where: { tenantId }, orderBy: { updatedAt: 'desc' } }),
      this.prisma.knowledgeSource.findMany({ where: { tenantId } }),
    ]);

    const sources = sourceRows.map((row) => this.kbMapKnowledgeSource(row));
    const sourcesByKb = new Map<string, KnowledgeSourceRecord[]>();
    for (const source of sources) {
      const list = sourcesByKb.get(source.knowledgeBaseId) ?? [];
      list.push(source);
      sourcesByKb.set(source.knowledgeBaseId, list);
    }

    const knowledgeBases = kbRows.map((row) =>
      this.kbMapKnowledgeBase(row, sourcesByKb.get(row.id) ?? []),
    );

    return {
      knowledgeBases,
      usage: computeKbUsageSummary(tenantId, knowledgeBases, sources),
    };
  }

  async getKnowledgeBaseById(
    tenantId: string,
    kbId: string,
    token?: string,
  ): Promise<{ knowledgeBase: KnowledgeBaseRecord; sources: KnowledgeSourceRecord[] } | null> {
    void token;
    const kb = await this.prisma.knowledgeBase.findFirst({ where: { id: kbId, tenantId } });
    if (!kb) return null;

    const sourceRows = await this.prisma.knowledgeSource.findMany({
      where: { tenantId, knowledgeBaseId: kbId },
      orderBy: { createdAt: 'desc' },
    });
    const sources = sourceRows.map((row) => this.kbMapKnowledgeSource(row));

    return { knowledgeBase: this.kbMapKnowledgeBase(kb, sources), sources };
  }

  async createKnowledgeBase(
    tenantId: string,
    input: { name: string; description?: string; category?: string },
    token?: string,
  ): Promise<KnowledgeBaseRecord> {
    void token;
    const name = input.name.trim().slice(0, 120);
    if (name.length < 2) {
      throw new ValidationError('Knowledge base name must be at least 2 characters');
    }
    const description = (input.description ?? '').trim().slice(0, 500);
    const category = normalizeKbCategory(input.category);
    const id = `kb_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

    const created = await this.prisma.knowledgeBase.create({
      data: {
        id,
        tenantId,
        name,
        description,
        category,
        status: 'active',
      },
    });

    return this.kbMapKnowledgeBase(created, []);
  }

  async updateKnowledgeBase(
    tenantId: string,
    kbId: string,
    input: { name?: string; description?: string; category?: string; status?: string },
    token?: string,
  ): Promise<KnowledgeBaseRecord> {
    void token;
    const existing = await this.getKnowledgeBaseById(tenantId, kbId);
    if (!existing) throw new NotFoundError('Knowledge base not found');

    const data: Prisma.KnowledgeBaseUpdateInput = {};
    if (input.name !== undefined) {
      const trimmed = input.name.trim().slice(0, 120);
      if (trimmed.length < 2) {
        throw new ValidationError('Knowledge base name must be at least 2 characters');
      }
      data.name = trimmed;
    }
    if (input.description !== undefined) data.description = input.description.trim().slice(0, 500);
    if (input.category !== undefined) data.category = normalizeKbCategory(input.category);
    if (input.status !== undefined) data.status = input.status === 'archived' ? 'archived' : 'active';

    if (Object.keys(data).length > 0) {
      await this.prisma.knowledgeBase.update({ where: { id: kbId }, data });
    }

    const updated = await this.getKnowledgeBaseById(tenantId, kbId);
    if (!updated) throw new NotFoundError('Knowledge base not found');
    return updated.knowledgeBase;
  }

  async deleteKnowledgeBase(tenantId: string, kbId: string, token?: string): Promise<void> {
    void token;
    // Sources, chunks and bot assignments cascade via the schema relations.
    await this.prisma.knowledgeBase.deleteMany({ where: { id: kbId, tenantId } });
  }

  async listKnowledgeSources(
    tenantId: string,
    kbId: string,
    token?: string,
  ): Promise<KnowledgeSourceRecord[]> {
    const res = await this.getKnowledgeBaseById(tenantId, kbId, token);
    return res?.sources ?? [];
  }

  async createKnowledgeSource(
    tenantId: string,
    kbId: string,
    input: {
      title: string;
      type?: string;
      rawContent?: string;
      sourceUrl?: string;
      fileUrl?: string;
      fileSize?: number;
      mimeType?: string;
    },
    token?: string,
  ): Promise<KnowledgeSourceRecord> {
    void token;
    const res = await this.getKnowledgeBaseById(tenantId, kbId);
    if (!res) throw new NotFoundError('Knowledge base not found');

    const content = (input.rawContent || '').trim();
    if (!content) {
      throw new ValidationError('Source content is empty or could not be extracted');
    }

    const chunkTexts = chunkKnowledgeText(content, 600, 80)
      .map((c) => c.trim().slice(0, 1900))
      .filter(Boolean)
      .slice(0, 200);

    if (chunkTexts.length === 0) {
      throw new ValidationError('Unable to extract indexable chunks from content');
    }

    const sourceId = `src_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const safeTitle = input.title.trim().slice(0, 240) || 'Untitled Source';
    const sourceType = normalizeKbSourceType(input.type, input.sourceUrl);
    const computedFileSize =
      typeof input.fileSize === 'number' && Number.isFinite(input.fileSize) && input.fileSize >= 0
        ? Math.trunc(input.fileSize)
        : Buffer.byteLength(content, 'utf8');

    const operations: Prisma.PrismaPromise<unknown>[] = [
      this.prisma.knowledgeSource.create({
        data: {
          id: sourceId,
          tenantId,
          knowledgeBaseId: kbId,
          title: safeTitle,
          sourceType,
          fileName: safeTitle,
          originalFileName: safeTitle,
          mimeType: (input.mimeType || (sourceType === 'url' ? 'text/html' : 'text/plain')).slice(0, 120),
          fileSize: computedFileSize,
          storageKey: input.fileUrl ? input.fileUrl.trim().slice(0, 512) : null,
          sourceUrl: input.sourceUrl ? input.sourceUrl.trim().slice(0, 1000) : null,
          processingStatus: 'completed',
          processingError: null,
          extractedTextLength: content.length,
          chunkCount: chunkTexts.length,
        },
      }),
    ];

    chunkTexts.forEach((chunkContent, index) => {
      const chunkId = `chk_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      operations.push(
        this.prisma.knowledgeChunk.create({
          data: {
            id: chunkId,
            tenantId,
            knowledgeBaseId: kbId,
            sourceId,
            chunkIndex: index,
            content: chunkContent,
            tokenEstimate: Math.max(1, Math.ceil(chunkContent.length / 4)),
            embeddingModel: 'hash-trigram-128',
            embeddingDimensions: 128,
            embedding: computeTextEmbedding(chunkContent),
          },
        }),
      );
    });

    // Up to 200 chunk inserts run in one transaction; the default 5s timeout is
    // too tight against a remote (Supabase) database, so raise it explicitly.
    await this.prisma.$transaction(operations, { maxWait: 10_000, timeout: 30_000 });

    const savedSource = await this.prisma.knowledgeSource.findUnique({ where: { id: sourceId } });
    if (!savedSource) throw new NotFoundError('Knowledge source not found');
    return this.kbMapKnowledgeSource(savedSource);
  }

  async deleteKnowledgeSource(
    tenantId: string,
    kbId: string,
    sourceId: string,
    token?: string,
  ): Promise<void> {
    void token;
    const kb = await this.prisma.knowledgeBase.findFirst({ where: { id: kbId, tenantId } });
    if (!kb) throw new NotFoundError('Knowledge base not found');

    // Chunks cascade via the source relation.
    await this.prisma.knowledgeSource.deleteMany({
      where: { id: sourceId, tenantId, knowledgeBaseId: kbId },
    });
  }

  async searchKnowledge(
    tenantId: string,
    kbId: string,
    query: string,
    similarityThreshold: number,
    topK: number,
    token?: string,
  ): Promise<KnowledgeSearchResultItem[]> {
    void token;
    const cleanQuery = query.trim();
    if (!cleanQuery) return [];

    const res = await this.getKnowledgeBaseById(tenantId, kbId);
    if (!res) return [];

    const threshold = Math.max(0, Math.min(1, similarityThreshold));
    const limit = Math.max(1, Math.min(20, Math.trunc(topK)));

    const chunkRows = await this.prisma.knowledgeChunk.findMany({
      where: { tenantId, knowledgeBaseId: kbId },
    });
    if (chunkRows.length === 0) return [];

    const sourceNames = new Map<string, string | null>(
      res.sources.map((s) => [s.id, s.fileName || s.originalFileName || s.sourceUrl || 'Source']),
    );

    const scored: KnowledgeSearchResultItem[] = [];
    for (const chunk of chunkRows) {
      const embedding = Array.isArray(chunk.embedding) ? (chunk.embedding as number[]) : undefined;
      const score = scoreChunkRelevance(cleanQuery, chunk.content, embedding);
      if (score >= threshold) {
        scored.push({
          chunkId: chunk.id,
          knowledgeBaseId: kbId,
          knowledgeBaseName: res.knowledgeBase.name,
          sourceId: chunk.sourceId,
          sourceName: sourceNames.get(chunk.sourceId) || 'Source',
          content: chunk.content,
          similarityScore: score,
          tokenEstimate: chunk.tokenEstimate,
        });
      }
    }

    return scored.sort((a, b) => b.similarityScore - a.similarityScore).slice(0, limit);
  }

  async listBotKnowledgeBases(
    tenantId: string,
    botId: string,
    token?: string,
  ): Promise<AIBotKnowledgeBaseRecord[]> {
    void token;
    const rows = await this.prisma.aIBotKnowledgeBase.findMany({
      where: { tenantId, botId },
      orderBy: { updatedAt: 'desc' },
      include: { knowledgeBase: true },
    });
    return rows.map((row) => this.kbMapBotKnowledgeBase(row, row.knowledgeBase.name));
  }

  async assignBotKnowledgeBase(
    tenantId: string,
    botId: string,
    input: {
      knowledgeBaseId: string;
      enabled?: boolean;
      similarityThreshold?: number;
      topK?: number;
      maxContextChars?: number;
    },
    token?: string,
  ): Promise<AIBotKnowledgeBaseRecord> {
    void token;
    const kbDetail = await this.getKnowledgeBaseById(tenantId, input.knowledgeBaseId);
    if (!kbDetail) throw new NotFoundError('Knowledge base not found');

    const enabled = input.enabled ?? true;
    const similarityThreshold = Math.max(0, Math.min(1, Number(input.similarityThreshold ?? 0.25)));
    const topK = Math.max(1, Math.min(20, Math.trunc(input.topK ?? 5)));
    const maxContextChars = Math.max(200, Math.min(16000, Math.trunc(input.maxContextChars ?? 4000)));

    const saved = await this.prisma.aIBotKnowledgeBase.upsert({
      where: {
        botId_knowledgeBaseId: { botId, knowledgeBaseId: input.knowledgeBaseId },
      },
      update: { enabled, similarityThreshold, topK, maxContextChars },
      create: {
        id: this.deterministicId('abkb', botId, input.knowledgeBaseId),
        tenantId,
        botId,
        knowledgeBaseId: input.knowledgeBaseId,
        enabled,
        similarityThreshold,
        topK,
        maxContextChars,
      },
      include: { knowledgeBase: true },
    });

    return this.kbMapBotKnowledgeBase(saved, saved.knowledgeBase.name);
  }

  async unassignBotKnowledgeBase(
    tenantId: string,
    botId: string,
    knowledgeBaseId: string,
    token?: string,
  ): Promise<void> {
    void token;
    await this.prisma.aIBotKnowledgeBase.deleteMany({
      where: { tenantId, botId, knowledgeBaseId },
    });
  }

  async getRelevantKnowledgeContext(
    tenantId: string,
    botId: string,
    query: string,
    token?: string,
  ): Promise<string[]> {
    void token;
    const cleanQuery = query.trim();
    if (!cleanQuery) return [];

    const assignments = await this.listBotKnowledgeBases(tenantId, botId);
    const active = assignments.filter((a) => a.enabled);
    if (active.length === 0) return [];

    const searchGroups = await Promise.all(
      active.map(async (assignment) => {
        const items = await this.searchKnowledge(
          tenantId,
          assignment.knowledgeBaseId,
          cleanQuery,
          assignment.similarityThreshold,
          assignment.topK,
        );
        return { assignment, items };
      }),
    );

    const ranked = searchGroups
      .flatMap(({ assignment, items }) =>
        items.map((item) => ({ item, maxChars: assignment.maxContextChars || 4000 })),
      )
      .sort((a, b) => b.item.similarityScore - a.item.similarityScore);

    const snippets: string[] = [];
    let totalChars = 0;
    const globalMaxChars = active.reduce((acc, a) => Math.max(acc, a.maxContextChars || 4000), 4000);

    for (const { item } of ranked) {
      const formatted = `[${item.knowledgeBaseName || 'Knowledge Base'} — ${item.sourceName || 'Source'} | relevance ${item.similarityScore}]\n${item.content}`;
      if (snippets.length > 0 && totalChars + formatted.length > globalMaxChars) {
        break;
      }
      snippets.push(formatted);
      totalChars += formatted.length;
    }

    return snippets;
  }

  private kbMapKnowledgeBase(
    kb: KnowledgeBase,
    sources: KnowledgeSourceRecord[],
  ): KnowledgeBaseRecord {
    const stats = computeKbStats(sources);
    return {
      id: kb.id,
      tenantId: kb.tenantId,
      name: kb.name,
      description: kb.description,
      category: kb.category as KnowledgeBaseCategory,
      status: kb.status === 'archived' ? 'archived' : 'active',
      documentCount: stats.documentCount,
      completedDocumentCount: stats.completedDocumentCount,
      processingDocumentCount: stats.processingDocumentCount,
      failedDocumentCount: stats.failedDocumentCount,
      totalStorageBytes: stats.totalStorageBytes,
      createdAt: this.toIsoString(kb.createdAt),
      updatedAt: this.toIsoString(kb.updatedAt),
    };
  }

  private kbMapKnowledgeSource(source: KnowledgeSource): KnowledgeSourceRecord {
    return {
      id: source.id,
      tenantId: source.tenantId,
      knowledgeBaseId: source.knowledgeBaseId,
      sourceType: source.sourceType as KnowledgeSourceType,
      fileName: source.fileName ?? null,
      originalFileName: source.originalFileName ?? null,
      mimeType: source.mimeType ?? null,
      fileSize: source.fileSize ?? null,
      storageKey: source.storageKey ?? null,
      sourceUrl: source.sourceUrl ?? null,
      processingStatus: source.processingStatus as KnowledgeSourceRecord['processingStatus'],
      processingError: source.processingError ?? null,
      extractedTextLength: source.extractedTextLength,
      chunkCount: source.chunkCount,
      createdAt: this.toIsoString(source.createdAt),
      updatedAt: this.toIsoString(source.updatedAt),
    };
  }

  private kbMapBotKnowledgeBase(
    assignment: AIBotKnowledgeBase,
    knowledgeBaseName?: string | null,
  ): AIBotKnowledgeBaseRecord {
    return {
      id: assignment.id,
      tenantId: assignment.tenantId,
      botId: assignment.botId,
      knowledgeBaseId: assignment.knowledgeBaseId,
      knowledgeBaseName: knowledgeBaseName ?? undefined,
      enabled: assignment.enabled,
      similarityThreshold: assignment.similarityThreshold,
      topK: assignment.topK,
      maxContextChars: assignment.maxContextChars,
      createdAt: this.toIsoString(assignment.createdAt),
      updatedAt: this.toIsoString(assignment.updatedAt),
    };
  }
}
