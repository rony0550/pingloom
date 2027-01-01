import type { ContactRecord, ConversationRecord } from '../../../../../../packages/shared/src/index.ts';
import { AppError, ForbiddenError } from '../../../utils/errors.ts';

export const CUSTOMER_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface ServiceWindowState {
  active: boolean;
  expiresAt: string | null;
  remainingMs: number;
}

export class WhatsAppPolicyService {
  computeServiceWindowExpiry(inboundReceivedAtIso: string): string {
    const ts = new Date(inboundReceivedAtIso).getTime();
    const validBase = Number.isNaN(ts) ? Date.now() : ts;
    return new Date(validBase + CUSTOMER_SERVICE_WINDOW_MS).toISOString();
  }

  getServiceWindowState(
    conversation: Pick<ConversationRecord, 'serviceWindowExpiresAt'>,
    now = new Date(),
  ): ServiceWindowState {
    if (!conversation.serviceWindowExpiresAt) {
      return {
        active: false,
        expiresAt: null,
        remainingMs: 0,
      };
    }

    const expiryMs = new Date(conversation.serviceWindowExpiresAt).getTime();
    if (Number.isNaN(expiryMs)) {
      return {
        active: false,
        expiresAt: null,
        remainingMs: 0,
      };
    }

    const remainingMs = Math.max(0, expiryMs - now.getTime());
    return {
      active: remainingMs > 0,
      expiresAt: conversation.serviceWindowExpiresAt,
      remainingMs,
    };
  }

  isWithinServiceWindow(
    conversation: Pick<ConversationRecord, 'serviceWindowExpiresAt'>,
    now = new Date(),
  ): boolean {
    return this.getServiceWindowState(conversation, now).active;
  }

  checkContactMessagingAllowed(contact: ContactRecord | null): {
    allowed: boolean;
    reasonCode?: 'CONTACT_BLOCKED' | 'CONTACT_OPTED_OUT';
    reasonMessage?: string;
  } {
    if (!contact) {
      return { allowed: true };
    }
    if (contact.blockedAt) {
      return {
        allowed: false,
        reasonCode: 'CONTACT_BLOCKED',
        reasonMessage: 'Cannot send message because this contact is blocked.',
      };
    }
    if (contact.optInStatus === 'opted_out') {
      return {
        allowed: false,
        reasonCode: 'CONTACT_OPTED_OUT',
        reasonMessage: 'Cannot send message because this contact has opted out of messaging.',
      };
    }
    return { allowed: true };
  }

  assertOutboundSendAllowed(params: {
    conversation: ConversationRecord;
    contact: ContactRecord | null;
    messageType: 'text' | 'template';
    now?: Date;
  }): void {
    const contactPolicy = this.checkContactMessagingAllowed(params.contact);
    if (!contactPolicy.allowed) {
      throw new ForbiddenError(
        contactPolicy.reasonMessage || 'Contact messaging is restricted',
        contactPolicy.reasonCode || 'FORBIDDEN',
      );
    }

    if (params.messageType === 'text') {
      const windowActive = this.isWithinServiceWindow(params.conversation, params.now);
      if (!windowActive) {
        throw new AppError(
          409,
          'META_TEMPLATE_REQUIRED',
          'The 24-hour customer service window has expired. Send an approved WhatsApp template message to re-engage this contact.',
        );
      }
    }
  }
}
