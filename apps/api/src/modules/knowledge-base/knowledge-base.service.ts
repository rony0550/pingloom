/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { DataStore } from '../../services/datastore.interface.ts';
import type {
  KnowledgeBaseRecord,
  KnowledgeSourceRecord,
  AIBotKnowledgeBaseRecord,
  KnowledgeBaseUsageSummary,
  KnowledgeSearchResultItem,
} from '../../../../../packages/shared/src/index.ts';
import { fetchAndExtractUrlText } from './knowledge-rag.ts';

export class KnowledgeBaseService {
  private readonly store: DataStore;

  constructor(store: DataStore) {
    this.store = store;
  }

  async getRelevantContext(params: {
    tenantId: string;
    botId: string;
    query: string;
    token?: string;
  }): Promise<string[]> {
    return this.store.getRelevantKnowledgeContext(params.tenantId, params.botId, params.query, params.token);
  }

  async listKnowledgeBases(tenantId: string, token?: string) {
    return this.store.listKnowledgeBases(tenantId, token);
  }

  async getKnowledgeBaseById(tenantId: string, kbId: string, token?: string) {
    return this.store.getKnowledgeBaseById(tenantId, kbId, token);
  }

  async createKnowledgeBase(
    tenantId: string,
    input: { name: string; description?: string; category?: string },
    token?: string,
  ) {
    return this.store.createKnowledgeBase(tenantId, input, token);
  }

  async updateKnowledgeBase(
    tenantId: string,
    kbId: string,
    input: { name?: string; description?: string; category?: string; status?: string },
    token?: string,
  ) {
    return this.store.updateKnowledgeBase(tenantId, kbId, input, token);
  }

  async deleteKnowledgeBase(tenantId: string, kbId: string, token?: string) {
    return this.store.deleteKnowledgeBase(tenantId, kbId, token);
  }

  async listKnowledgeSources(tenantId: string, kbId: string, token?: string) {
    return this.store.listKnowledgeSources(tenantId, kbId, token);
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
  ) {
    let rawContent = input.rawContent?.trim() || '';
    let effectiveTitle = input.title.trim();
    const normalizedType = (input.type || (input.sourceUrl ? 'url' : 'txt')).toLowerCase();

    if (normalizedType === 'url' && input.sourceUrl?.trim() && !rawContent) {
      const extracted = await fetchAndExtractUrlText(input.sourceUrl.trim());
      rawContent = extracted.text;
      if (!effectiveTitle && extracted.title) {
        effectiveTitle = extracted.title.slice(0, 120);
      }
    }

    return this.store.createKnowledgeSource(
      tenantId,
      kbId,
      {
        ...input,
        title: effectiveTitle,
        type: normalizedType,
        rawContent,
      },
      token,
    );
  }

  async deleteKnowledgeSource(tenantId: string, kbId: string, sourceId: string, token?: string) {
    return this.store.deleteKnowledgeSource(tenantId, kbId, sourceId, token);
  }

  async searchKnowledge(params: {
    tenantId: string;
    knowledgeBaseId: string;
    query: string;
    similarityThreshold: number;
    topK: number;
    token?: string;
  }) {
    return this.store.searchKnowledge(
      params.tenantId,
      params.knowledgeBaseId,
      params.query,
      params.similarityThreshold,
      params.topK,
      params.token,
    );
  }

  async listBotKnowledgeBases(tenantId: string, botId: string, token?: string) {
    return this.store.listBotKnowledgeBases(tenantId, botId, token);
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
  ) {
    return this.store.assignBotKnowledgeBase(tenantId, botId, input, token);
  }

  async unassignBotKnowledgeBase(tenantId: string, botId: string, knowledgeBaseId: string, token?: string) {
    return this.store.unassignBotKnowledgeBase(tenantId, botId, knowledgeBaseId, token);
  }

  async getUsageSummary(tenantId: string, token?: string): Promise<KnowledgeBaseUsageSummary> {
    const res = await this.store.listKnowledgeBases(tenantId, token);
    return res.usage;
  }
}
