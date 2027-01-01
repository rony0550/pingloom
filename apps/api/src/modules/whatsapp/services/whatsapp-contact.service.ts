import type { ContactRecord } from '../../../../../../packages/shared/src/index.ts';
import type { DataStore } from '../../../services/datastore.interface.ts';

export class WhatsAppContactService {
  private readonly store: DataStore;

  constructor(store: DataStore) {
    this.store = store;
  }

  async upsertFromWebhook(
    params: {
      tenantId: string;
      phoneNumber: string;
      waId?: string | null;
      profileName?: string | null;
      lastSeenAt: string;
    },
    token?: string,
  ): Promise<ContactRecord> {
    return this.store.upsertContactFromWebhook(params, token);
  }
}
