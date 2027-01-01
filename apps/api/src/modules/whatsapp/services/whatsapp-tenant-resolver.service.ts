import type {
  AIBotSettingsRecord,
  AIBotSummary,
  WhatsAppAccountSummary,
  WhatsAppPhoneNumberSummary,
} from '../../../../../../packages/shared/src/index.ts';
import type { AppEnv } from '../../../config/env.ts';
import type { DataStore } from '../../../services/datastore.interface.ts';
import { decryptCredential } from '../../../utils/crypto.ts';
import { AppError } from '../../../utils/errors.ts';

export interface ResolvedTenantWhatsAppContext {
  tenantId: string;
  account: WhatsAppAccountSummary;
  phoneNumber: WhatsAppPhoneNumberSummary;
  accessToken: string;
  activeBot: AIBotSummary | null;
  botSettings: AIBotSettingsRecord | null;
  botResolutionReason: 'ACTIVE_BOT_FOUND' | 'NO_ACTIVE_BOT_FOR_PHONE' | 'BOT_PAUSED_OR_DISABLED';
}

export class WhatsAppTenantResolverService {
  private readonly store: DataStore;
  private readonly envConfig: AppEnv;

  constructor(store: DataStore, envConfig: AppEnv) {
    this.store = store;
    this.envConfig = envConfig;
  }

  async resolveAccountAccessToken(
    tenantId: string,
    whatsappAccountId: string,
    token?: string,
  ): Promise<string> {
    const account = await this.store.getWhatsAppAccountById(tenantId, whatsappAccountId, token);
    if (!account || account.tenantId !== tenantId) {
      throw new AppError(404, 'TENANT_NOT_RESOLVED', 'WhatsApp account does not belong to tenant');
    }
    if (account.status === 'disconnected') {
      throw new AppError(409, 'META_AUTH_ERROR', 'WhatsApp Business Account is disconnected.');
    }

    const cred = await this.store.getEncryptedWhatsAppCredential(tenantId, whatsappAccountId, token);
    if (!cred || cred.tenantId !== tenantId || cred.whatsappAccountId !== whatsappAccountId || cred.revokedAt) {
      throw new AppError(
        401,
        'META_AUTH_ERROR',
        'No active encrypted WhatsApp credential found for this account.',
      );
    }

    return decryptCredential(
      {
        ciphertext: cred.encryptedAccessToken,
        iv: cred.encryptionIv,
        authTag: cred.encryptionAuthTag,
        algorithm: cred.encryptionAlgorithm,
      },
      this.envConfig.CREDENTIAL_ENCRYPTION_KEY,
    );
  }

  async resolveInboundContext(params: {
    wabaId?: string | null;
    phoneNumberId: string;
    token?: string;
  }): Promise<ResolvedTenantWhatsAppContext | null> {
    const resolved = await this.store.resolveTenantByMetaAssets({
      wabaId: params.wabaId ?? null,
      phoneNumberId: params.phoneNumberId,
    });
    if (!resolved) {
      return null;
    }

    const account = await this.store.getWhatsAppAccountById(
      resolved.tenantId,
      resolved.whatsappAccountId,
      params.token,
    );
    if (!account || account.status === 'disconnected') {
      return null;
    }

    const phoneNumber = await this.store.getTenantPhoneNumberByMetaId(
      resolved.tenantId,
      params.phoneNumberId,
      params.token,
    );
    if (!phoneNumber || phoneNumber.status === 'disconnected') {
      return null;
    }

    const accessToken = await this.resolveAccountAccessToken(
      resolved.tenantId,
      account.id,
      params.token,
    );

    const activeBot = await this.store.resolveActiveBotForPhoneNumber(
      resolved.tenantId,
      phoneNumber.id,
      params.token,
    );

    if (!activeBot) {
      return {
        tenantId: resolved.tenantId,
        account,
        phoneNumber,
        accessToken,
        activeBot: null,
        botSettings: null,
        botResolutionReason: 'NO_ACTIVE_BOT_FOR_PHONE',
      };
    }

    if (activeBot.status !== 'active' || !activeBot.responseEnabled) {
      return {
        tenantId: resolved.tenantId,
        account,
        phoneNumber,
        accessToken,
        activeBot,
        botSettings: null,
        botResolutionReason: 'BOT_PAUSED_OR_DISABLED',
      };
    }

    const botSettings = await this.store.getAIBotSettings(
      resolved.tenantId,
      activeBot.id,
      params.token,
    );

    return {
      tenantId: resolved.tenantId,
      account,
      phoneNumber,
      accessToken,
      activeBot,
      botSettings,
      botResolutionReason: 'ACTIVE_BOT_FOUND',
    };
  }
}
