import crypto from 'node:crypto';
import type { ConversationMessageType } from '../../../../../../packages/shared/src/index.ts';
import type { DataStore } from '../../../services/datastore.interface.ts';
import { logStructured } from '../../../utils/logger.ts';
import type { WhatsAppQueueService } from './whatsapp-queue.service.ts';

export interface MetaWebhookPayload {
  object: string;
  entry: Array<{
    id?: string;
    time?: number;
    changes: Array<{
      field: string;
      value?: Record<string, unknown>;
    }>;
  }>;
}

export interface WebhookIngestionSummary {
  received: number;
  processed: number;
  duplicates: number;
  unmatched: number;
  queuedInboundMessages: number;
  queuedStatusUpdates: number;
}

function parseMetaTimestampIso(rawTs: unknown): string {
  if (typeof rawTs === 'string' || typeof rawTs === 'number') {
    const num = Number(rawTs);
    if (!Number.isNaN(num) && num > 0) {
      // Meta webhooks use Unix epoch seconds
      const ms = num < 10_000_000_000 ? num * 1000 : num;
      return new Date(ms).toISOString();
    }
  }
  return new Date().toISOString();
}

function normalizePhoneDisplay(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  return digits ? `+${digits}` : raw;
}

function extractInboundMessageContent(msg: Record<string, unknown>): {
  messageType: ConversationMessageType;
  content: string;
  rawMetadata: Record<string, unknown>;
} {
  const rawType = typeof msg.type === 'string' ? msg.type : 'unsupported';

  if (rawType === 'text') {
    const textObj =
      msg.text && typeof msg.text === 'object' ? (msg.text as Record<string, unknown>) : {};
    const body = typeof textObj.body === 'string' ? textObj.body.trim() : '';
    return {
      messageType: 'text',
      content: body || '[Empty text message]',
      rawMetadata: { rawType: 'text' },
    };
  }

  if (rawType === 'interactive') {
    const interactive =
      msg.interactive && typeof msg.interactive === 'object'
        ? (msg.interactive as Record<string, unknown>)
        : {};
    const buttonReply =
      interactive.button_reply && typeof interactive.button_reply === 'object'
        ? (interactive.button_reply as Record<string, unknown>)
        : null;
    const listReply =
      interactive.list_reply && typeof interactive.list_reply === 'object'
        ? (interactive.list_reply as Record<string, unknown>)
        : null;
    const replyTitle =
      (typeof buttonReply?.title === 'string' && buttonReply.title) ||
      (typeof listReply?.title === 'string' && listReply.title) ||
      '[Interactive selection]';
    return {
      messageType: 'interactive',
      content: replyTitle,
      rawMetadata: {
        rawType: 'interactive',
        interactiveType: typeof interactive.type === 'string' ? interactive.type : null,
        selectionId:
          (typeof buttonReply?.id === 'string' && buttonReply.id) ||
          (typeof listReply?.id === 'string' && listReply.id) ||
          null,
      },
    };
  }

  if (rawType === 'button') {
    const buttonObj =
      msg.button && typeof msg.button === 'object' ? (msg.button as Record<string, unknown>) : {};
    const text =
      (typeof buttonObj.text === 'string' && buttonObj.text) ||
      (typeof buttonObj.payload === 'string' && buttonObj.payload) ||
      '[Quick reply button]';
    return {
      messageType: 'button',
      content: text,
      rawMetadata: { rawType: 'button' },
    };
  }

  if (rawType === 'image' || rawType === 'video' || rawType === 'audio' || rawType === 'document') {
    const mediaObj =
      msg[rawType] && typeof msg[rawType] === 'object'
        ? (msg[rawType] as Record<string, unknown>)
        : {};
    const caption = typeof mediaObj.caption === 'string' ? mediaObj.caption.trim() : '';
    const filename = typeof mediaObj.filename === 'string' ? mediaObj.filename.trim() : '';
    const label = rawType.charAt(0).toUpperCase() + rawType.slice(1);
    const detail = caption || filename;
    return {
      messageType: rawType,
      content: detail ? `[${label}: ${detail}]` : `[${label} attachment received]`,
      rawMetadata: {
        rawType,
        mediaId: typeof mediaObj.id === 'string' ? mediaObj.id : null,
        mimeType: typeof mediaObj.mime_type === 'string' ? mediaObj.mime_type : null,
        filename: filename || null,
      },
    };
  }

  if (rawType === 'location') {
    const loc =
      msg.location && typeof msg.location === 'object'
        ? (msg.location as Record<string, unknown>)
        : {};
    const locName = typeof loc.name === 'string' ? loc.name : '';
    const lat = loc.latitude !== undefined ? String(loc.latitude) : '?';
    const lng = loc.longitude !== undefined ? String(loc.longitude) : '?';
    return {
      messageType: 'location',
      content: locName ? `[Location: ${locName} (${lat}, ${lng})]` : `[Location: ${lat}, ${lng}]`,
      rawMetadata: { rawType: 'location', latitude: loc.latitude ?? null, longitude: loc.longitude ?? null },
    };
  }

  if (rawType === 'contacts') {
    const contacts = Array.isArray(msg.contacts) ? msg.contacts : [];
    const first =
      contacts[0] && typeof contacts[0] === 'object'
        ? (contacts[0] as Record<string, unknown>)
        : {};
    const nameObj =
      first.name && typeof first.name === 'object' ? (first.name as Record<string, unknown>) : {};
    const formattedName =
      typeof nameObj.formatted_name === 'string' ? nameObj.formatted_name : 'Contact Card';
    return {
      messageType: 'contacts',
      content: `[Shared Contact: ${formattedName}]`,
      rawMetadata: { rawType: 'contacts', count: contacts.length },
    };
  }

  return {
    messageType: 'unsupported',
    content: `[Unsupported WhatsApp message type: ${rawType}]`,
    rawMetadata: { rawType },
  };
}

export class WhatsAppWebhookService {
  private readonly store: DataStore;
  private readonly queueService: WhatsAppQueueService;

  constructor(store: DataStore, queueService: WhatsAppQueueService) {
    this.store = store;
    this.queueService = queueService;
  }

  async ingestWebhookPayload(
    payload: MetaWebhookPayload,
    requestId?: string,
  ): Promise<WebhookIngestionSummary> {
    let processed = 0;
    let duplicates = 0;
    let unmatched = 0;
    let queuedInboundMessages = 0;
    let queuedStatusUpdates = 0;

    for (const entry of payload.entry) {
      const wabaId = entry.id ?? null;

      for (const change of entry.changes) {
        const value = change.value ?? {};
        const metadata =
          value.metadata && typeof value.metadata === 'object'
            ? (value.metadata as Record<string, unknown>)
            : {};
        const phoneNumberId =
          typeof metadata.phone_number_id === 'string'
            ? metadata.phone_number_id
            : typeof value.phone_number_id === 'string'
              ? value.phone_number_id
              : null;

        const resolved = await this.store.resolveTenantByMetaAssets({
          wabaId,
          phoneNumberId,
        });

        const messages = Array.isArray(value.messages) ? value.messages : [];
        const statuses = Array.isArray(value.statuses) ? value.statuses : [];
        const contacts = Array.isArray(value.contacts) ? value.contacts : [];

        if (change.field === 'messages' && (messages.length > 0 || statuses.length > 0)) {
          // Process incoming customer messages item-by-item for accurate deduplication & queuing
          for (const rawMsg of messages) {
            if (!rawMsg || typeof rawMsg !== 'object') continue;
            const msg = rawMsg as Record<string, unknown>;
            const metaMessageId = typeof msg.id === 'string' ? msg.id : '';
            const fromRaw = typeof msg.from === 'string' ? msg.from : '';
            if (!metaMessageId) continue;

            const extracted = extractInboundMessageContent(msg);
            const matchedContact = contacts.find(
              (c): c is Record<string, unknown> =>
                Boolean(c && typeof c === 'object' && (c as Record<string, unknown>).wa_id === fromRaw),
            ) ??
              (contacts[0] && typeof contacts[0] === 'object'
                ? (contacts[0] as Record<string, unknown>)
                : undefined);

            const profileObj =
              matchedContact?.profile && typeof matchedContact.profile === 'object'
                ? (matchedContact.profile as Record<string, unknown>)
                : {};
            const profileName =
              typeof profileObj.name === 'string' ? profileObj.name.trim() || null : null;
            const waId =
              typeof matchedContact?.wa_id === 'string' ? matchedContact.wa_id : fromRaw;

            const eventResult = await this.store.recordWebhookEvent({
              tenantId: resolved?.tenantId ?? null,
              whatsappAccountId: resolved?.whatsappAccountId ?? null,
              eventType: `messages.${extracted.messageType}`,
              eventCategory: 'incoming_messages',
              eventId: `msg:${metaMessageId}`,
              wabaId,
              phoneNumberId,
              matched: Boolean(resolved),
              processingStatus: resolved ? 'processed' : 'unmatched',
              payloadSummary: `Incoming WhatsApp ${extracted.messageType} message`,
              errorMessage: resolved ? null : 'No active tenant owns the referenced Meta asset ID',
            });

            if (eventResult.duplicate) {
              duplicates += 1;
              continue;
            }
            if (!resolved) {
              unmatched += 1;
              logStructured('warn', 'Recorded unmatched WhatsApp inbound message event', {
                requestId,
                wabaId,
                phoneNumberId,
              });
              continue;
            }

            processed += 1;
            if (fromRaw && phoneNumberId) {
              await this.queueService.enqueueInboundMessage({
                tenantId: resolved.tenantId,
                whatsappAccountId: resolved.whatsappAccountId,
                wabaId,
                phoneNumberId,
                webhookEventId: eventResult.event.id,
                metaMessageId,
                fromPhoneNumber: normalizePhoneDisplay(fromRaw),
                waId: waId || null,
                profileName,
                messageType: extracted.messageType,
                content: extracted.content,
                rawMetadata: extracted.rawMetadata,
                receivedAtIso: parseMetaTimestampIso(msg.timestamp),
              });
              queuedInboundMessages += 1;
            }
          }

          // Process delivery & read status callbacks item-by-item
          for (const rawStatus of statuses) {
            if (!rawStatus || typeof rawStatus !== 'object') continue;
            const statusObj = rawStatus as Record<string, unknown>;
            const metaMessageId = typeof statusObj.id === 'string' ? statusObj.id : '';
            const statusValue = typeof statusObj.status === 'string' ? statusObj.status : '';
            const tsStr = statusObj.timestamp !== undefined ? String(statusObj.timestamp) : '';
            if (!metaMessageId || !statusValue) continue;

            const errorsArr = Array.isArray(statusObj.errors) ? statusObj.errors : [];
            const firstErr =
              errorsArr[0] && typeof errorsArr[0] === 'object'
                ? (errorsArr[0] as Record<string, unknown>)
                : null;
            const errCode =
              firstErr?.code !== undefined ? String(firstErr.code) : null;
            const errMsg =
              (typeof firstErr?.title === 'string' && firstErr.title) ||
              (typeof firstErr?.message === 'string' && firstErr.message) ||
              null;

            const eventResult = await this.store.recordWebhookEvent({
              tenantId: resolved?.tenantId ?? null,
              whatsappAccountId: resolved?.whatsappAccountId ?? null,
              eventType: `messages.status.${statusValue}`,
              eventCategory: 'message_status_updates',
              eventId: `status:${metaMessageId}:${statusValue}:${tsStr}`,
              wabaId,
              phoneNumberId,
              matched: Boolean(resolved),
              processingStatus: resolved ? 'processed' : 'unmatched',
              payloadSummary: `Message delivery status update (${statusValue})`,
              errorMessage: resolved ? null : 'No active tenant owns the referenced Meta asset ID',
            });

            if (eventResult.duplicate) {
              duplicates += 1;
              continue;
            }
            if (!resolved) {
              unmatched += 1;
              continue;
            }

            processed += 1;
            await this.queueService.enqueueStatusUpdate({
              tenantId: resolved.tenantId,
              metaMessageId,
              rawStatus: statusValue,
              timestampIso: parseMetaTimestampIso(statusObj.timestamp),
              errorCode: errCode,
              errorMessage: errMsg,
            });
            queuedStatusUpdates += 1;
          }

          continue;
        }

        // Non-messaging Meta account/phone/template events (preserved from Phase 3)
        const digest = crypto
          .createHash('sha256')
          .update(
            JSON.stringify({
              wabaId,
              field: change.field,
              time: entry.time ?? null,
              value,
            }),
          )
          .digest('hex')
          .slice(0, 32);

        const eventCategory =
          change.field === 'account_update' ||
          change.field === 'account_alerts' ||
          change.field === 'account_review_update'
            ? 'account_updates'
            : change.field.startsWith('phone_number')
              ? 'phone_number_updates'
              : change.field === 'message_template_status_update' ||
                  change.field === 'template_category_update'
                ? 'template_status_updates'
                : 'other_account_events';

        const eventResult = await this.store.recordWebhookEvent({
          tenantId: resolved?.tenantId ?? null,
          whatsappAccountId: resolved?.whatsappAccountId ?? null,
          eventType: change.field.slice(0, 64),
          eventCategory,
          eventId: `wh_${wabaId || 'unknown'}_${change.field}_${digest}`,
          wabaId,
          phoneNumberId,
          matched: Boolean(resolved),
          processingStatus: resolved ? 'processed' : 'unmatched',
          payloadSummary: `WhatsApp webhook change (${change.field})`,
          errorMessage: resolved ? null : 'No active tenant owns the referenced Meta asset ID',
        });

        if (eventResult.duplicate) {
          duplicates += 1;
        } else if (!resolved) {
          unmatched += 1;
        } else {
          processed += 1;
        }
      }
    }

    return {
      received: processed + duplicates + unmatched,
      processed,
      duplicates,
      unmatched,
      queuedInboundMessages,
      queuedStatusUpdates,
    };
  }
}
