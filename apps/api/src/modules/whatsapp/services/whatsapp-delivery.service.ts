import type {
  ConversationMessageRecord,
  DeliveryStatus,
} from '../../../../../../packages/shared/src/index.ts';
import type { DataStore } from '../../../services/datastore.interface.ts';
import { logStructured } from '../../../utils/logger.ts';

export interface MetaMessageStatusUpdateInput {
  tenantId: string;
  metaMessageId: string;
  rawStatus: string;
  timestampIso: string;
  errorCode?: string | null;
  errorMessage?: string | null;
}

export function mapMetaDeliveryStatus(rawStatus: string): DeliveryStatus | null {
  switch (rawStatus.toLowerCase()) {
    case 'sent':
      return 'SENT';
    case 'delivered':
      return 'DELIVERED';
    case 'read':
      return 'READ';
    case 'failed':
      return 'FAILED';
    default:
      return null;
  }
}

export class WhatsAppDeliveryService {
  private readonly store: DataStore;

  constructor(store: DataStore) {
    this.store = store;
  }

  /**
   * Processes Meta Cloud API delivery status webhooks (`sent`, `delivered`, `read`, `failed`).
   * Intentionally NEVER refreshes the 24-hour customer service window.
   */
  async processStatusUpdate(
    input: MetaMessageStatusUpdateInput,
    token?: string,
  ): Promise<ConversationMessageRecord | null> {
    const mapped = mapMetaDeliveryStatus(input.rawStatus);
    if (!mapped) {
      logStructured('info', 'Ignoring unsupported Meta message delivery status', {
        tenantId: input.tenantId,
        metaMessageId: input.metaMessageId,
        rawStatus: input.rawStatus,
      });
      return null;
    }

    const updated = await this.store.updateMessageDeliveryStatus(
      {
        tenantId: input.tenantId,
        metaMessageId: input.metaMessageId,
        status: mapped,
        timestampIso: input.timestampIso,
        failureCode: input.errorCode ?? null,
        errorMessage: input.errorMessage ?? null,
      },
      token,
    );

    if (!updated) {
      logStructured('info', 'Delivery status webhook had no matching outbound message', {
        tenantId: input.tenantId,
        metaMessageId: input.metaMessageId,
        status: mapped,
      });
      return null;
    }

    return updated;
  }
}
