import type { ConversationRecord } from '../../../../../../packages/shared/src/index.ts';
import type { DataStore } from '../../../services/datastore.interface.ts';
import { WhatsAppPolicyService } from './whatsapp-policy.service.ts';

export class WhatsAppConversationService {
  private readonly store: DataStore;
  private readonly policyService: WhatsAppPolicyService;

  constructor(store: DataStore, policyService = new WhatsAppPolicyService()) {
    this.store = store;
    this.policyService = policyService;
  }

  async findOrCreateInboundConversation(
    params: {
      tenantId: string;
      whatsappPhoneNumberId: string;
      contactPhoneNumber: string;
      contactId: string | null;
      botId: string | null;
      receivedAtIso: string;
    },
    token?: string,
  ): Promise<ConversationRecord> {
    const serviceWindowExpiresAt = this.policyService.computeServiceWindowExpiry(
      params.receivedAtIso,
    );

    return this.store.findOrCreateWhatsAppConversation(
      {
        tenantId: params.tenantId,
        whatsappPhoneNumberId: params.whatsappPhoneNumberId,
        contactPhoneNumber: params.contactPhoneNumber,
        contactId: params.contactId,
        botId: params.botId,
        isInboundCustomerMessage: true,
        lastInboundMessageAt: params.receivedAtIso,
        serviceWindowExpiresAt,
      },
      token,
    );
  }
}
