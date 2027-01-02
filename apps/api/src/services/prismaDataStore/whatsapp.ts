import type {
  Prisma,
  WhatsAppAccount,
  WhatsAppCredential,
  WhatsAppOnboardingSession,
  WhatsAppPhoneNumber,
  WebhookEvent,
} from '@prisma/client';
import type {
  PaginatedResult,
  WhatsAppAccountSummary,
  WhatsAppConnectionSource,
  WhatsAppConnectionStatus,
  WhatsAppOnboardingSessionPublic,
  WhatsAppPhoneNumberSummary,
  WhatsAppPhoneRegistrationStatus,
  WebhookEventRecord,
} from '../../../../../packages/shared/src/index.ts';
import type { MetaPhoneAsset } from '../meta.service.ts';
import type {
  CreateOnboardingSessionInput,
  EncryptedWhatsAppCredentialRecord,
  RecordWebhookEventInput,
  UpdateOnboardingSessionInput,
  UpsertWhatsAppConnectionInput,
  WhatsAppOnboardingSessionInternal,
} from '../datastore.interface.ts';
import { AppError, NotFoundError, ValidationError } from '../../utils/errors.ts';
import { TenantsModule } from './tenants.ts';

function isoString(value: Date | null | undefined): string {
  return value instanceof Date ? value.toISOString() : '';
}

function nullableIsoString(value: Date | null | undefined): string | null {
  return value instanceof Date ? value.toISOString() : null;
}

function mapWhatsAppPhoneNumber(phone: WhatsAppPhoneNumber): WhatsAppPhoneNumberSummary {
  return {
    id: phone.id,
    tenantId: phone.tenantId,
    whatsappAccountId: phone.whatsappAccountId,
    phoneNumberId: phone.phoneNumberId,
    displayPhoneNumber: phone.displayPhoneNumber,
    verifiedName: phone.verifiedName,
    qualityRating: phone.qualityRating,
    codeVerificationStatus: phone.codeVerificationStatus,
    status: phone.status,
    registrationStatus: phone.registrationStatus as WhatsAppPhoneRegistrationStatus,
    pinRequired: phone.pinRequired,
    lastRegisteredAt: nullableIsoString(phone.lastRegisteredAt),
    createdAt: isoString(phone.createdAt),
    updatedAt: isoString(phone.updatedAt),
  };
}

function mapWhatsAppAccount(
  account: WhatsAppAccount,
  phones: WhatsAppPhoneNumber[],
): WhatsAppAccountSummary {
  const status = account.connectionStatus as WhatsAppConnectionStatus;
  const primaryPhone = phones[0] ?? null;
  return {
    id: account.id,
    tenantId: account.tenantId,
    wabaId: account.wabaId,
    businessPortfolioId: account.businessPortfolioId,
    displayName: account.displayName,
    phoneNumber: primaryPhone?.displayPhoneNumber ?? null,
    phoneNumberId: primaryPhone?.phoneNumberId ?? null,
    status,
    connectionStatus: status,
    connectionSource: account.connectionSource as WhatsAppConnectionSource,
    webhookVerifyTokenSet: Boolean(account.webhookVerifyTokenHash),
    connectedAt: nullableIsoString(account.connectedAt),
    disconnectedAt: nullableIsoString(account.disconnectedAt),
    lastValidatedAt: nullableIsoString(account.lastValidatedAt),
    errorMessage: account.errorMessage,
    phoneNumbers: phones.map(mapWhatsAppPhoneNumber),
    createdAt: isoString(account.createdAt),
    updatedAt: isoString(account.updatedAt),
  };
}

function mapOnboardingSession(
  session: WhatsAppOnboardingSession,
): WhatsAppOnboardingSessionInternal {
  return {
    id: session.id,
    tenantId: session.tenantId,
    userId: session.userId,
    stateHash: session.stateHash,
    csrfTokenHash: session.csrfTokenHash,
    featureType: session.featureType,
    status: session.status,
    failureReason: session.failureReason,
    currentStep: session.currentStep,
    wabaId: session.wabaId,
    phoneNumberId: session.phoneNumberId,
    expiresAt: isoString(session.expiresAt),
    completedAt: nullableIsoString(session.completedAt),
    createdAt: isoString(session.createdAt),
    updatedAt: isoString(session.updatedAt),
  };
}

function toPublicOnboardingSession(
  session: WhatsAppOnboardingSessionInternal,
): WhatsAppOnboardingSessionPublic {
  const { stateHash: _stateHash, csrfTokenHash: _csrfTokenHash, ...publicView } = session;
  return publicView;
}

function mapWebhookEvent(event: WebhookEvent): WebhookEventRecord {
  return {
    id: event.id,
    tenantId: event.tenantId,
    whatsappAccountId: event.whatsappAccountId,
    eventType: event.eventType,
    eventCategory: event.eventCategory,
    eventId: event.eventId,
    wabaId: event.wabaId,
    phoneNumberId: event.phoneNumberId,
    matched: event.matched,
    processingStatus: event.processingStatus,
    payloadSummary: event.payloadSummary ?? '',
    errorMessage: event.errorMessage,
    receivedAt: isoString(event.receivedAt),
    processedAt: nullableIsoString(event.processedAt),
  };
}

function mapWhatsAppCredential(
  credential: WhatsAppCredential,
): EncryptedWhatsAppCredentialRecord {
  return {
    id: credential.id,
    tenantId: credential.tenantId,
    whatsappAccountId: credential.whatsappAccountId,
    encryptedAccessToken: credential.encryptedAccessToken,
    encryptionIv: credential.encryptionIv,
    encryptionAuthTag: credential.encryptionAuthTag,
    encryptionAlgorithm: 'aes-256-gcm',
    encryptionKeyVersion: credential.encryptionKeyVersion,
    tokenType: credential.tokenType,
    tokenExpiresAt: nullableIsoString(credential.tokenExpiresAt),
    lastValidatedAt: nullableIsoString(credential.lastValidatedAt),
    revokedAt: nullableIsoString(credential.revokedAt),
    createdAt: isoString(credential.createdAt),
    updatedAt: isoString(credential.updatedAt),
  };
}

/**
 * WhatsApp accounts, phone numbers, onboarding sessions, credentials and
 * webhook-event persistence.
 *
 * Ported from the Firestore REST implementation. Authentication and tenant
 * isolation now happen in Express middleware, so the legacy `token` parameter
 * is kept only for interface compatibility and is intentionally unused.
 */
export class WhatsAppModule extends TenantsModule {
  async listWhatsAppAccounts(
    tenantId: string,
    token?: string,
  ): Promise<WhatsAppAccountSummary[]> {
    void token;
    const accounts = await this.prisma.whatsAppAccount.findMany({
      where: { tenantId },
      include: { phoneNumbers: { orderBy: { createdAt: 'asc' } } },
      orderBy: { updatedAt: 'desc' },
    });

    return accounts.map((account) => mapWhatsAppAccount(account, account.phoneNumbers));
  }

  async getWhatsAppAccountById(
    tenantId: string,
    accountId: string,
    token?: string,
  ): Promise<WhatsAppAccountSummary | null> {
    void token;
    const account = await this.prisma.whatsAppAccount.findFirst({
      where: { id: accountId, tenantId },
      include: { phoneNumbers: { orderBy: { createdAt: 'asc' } } },
    });
    if (!account) return null;
    return mapWhatsAppAccount(account, account.phoneNumbers);
  }

  async listWhatsAppPhoneNumbers(
    tenantId: string,
    accountId: string,
    token?: string,
  ): Promise<WhatsAppPhoneNumberSummary[]> {
    void token;
    const phones = await this.prisma.whatsAppPhoneNumber.findMany({
      where: { tenantId, whatsappAccountId: accountId },
      orderBy: { createdAt: 'asc' },
    });
    return phones.map(mapWhatsAppPhoneNumber);
  }

  async listTenantWhatsAppPhoneNumbers(
    tenantId: string,
    token?: string,
  ): Promise<WhatsAppPhoneNumberSummary[]> {
    void token;
    const phones = await this.prisma.whatsAppPhoneNumber.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'asc' },
    });
    return phones.map(mapWhatsAppPhoneNumber);
  }

  async getTenantPhoneNumberByMetaId(
    tenantId: string,
    phoneNumberId: string,
    token?: string,
  ): Promise<WhatsAppPhoneNumberSummary | null> {
    void token;
    const phone = await this.prisma.whatsAppPhoneNumber.findFirst({
      where: { tenantId, OR: [{ phoneNumberId }, { id: phoneNumberId }] },
    });
    return phone ? mapWhatsAppPhoneNumber(phone) : null;
  }

  async createOnboardingSession(
    input: CreateOnboardingSessionInput,
    token: string,
  ): Promise<WhatsAppOnboardingSessionPublic> {
    void token;
    const sessionId = this.randomId('obs');
    const expiresAt = this.parseDate(input.expiresAt);
    if (!expiresAt) {
      throw new ValidationError('expiresAt must be a valid ISO date');
    }

    const created = await this.prisma.whatsAppOnboardingSession.create({
      data: {
        id: sessionId,
        tenantId: input.tenantId,
        userId: input.userId,
        stateHash: input.stateHash,
        csrfTokenHash: input.csrfTokenHash,
        featureType: input.featureType.slice(0, 64),
        status: 'created',
        expiresAt,
      },
    });

    return toPublicOnboardingSession(mapOnboardingSession(created));
  }

  async getOnboardingSession(
    tenantId: string,
    sessionId: string,
    token: string,
  ): Promise<WhatsAppOnboardingSessionInternal | null> {
    void token;
    const session = await this.prisma.whatsAppOnboardingSession.findFirst({
      where: { id: sessionId, tenantId },
    });
    return session ? mapOnboardingSession(session) : null;
  }

  async updateOnboardingSession(
    tenantId: string,
    sessionId: string,
    input: UpdateOnboardingSessionInput,
    token: string,
  ): Promise<WhatsAppOnboardingSessionPublic> {
    void token;
    const existing = await this.prisma.whatsAppOnboardingSession.findFirst({
      where: { id: sessionId, tenantId },
    });
    if (!existing) throw new NotFoundError('Onboarding session not found');

    const data: Prisma.WhatsAppOnboardingSessionUpdateInput = {
      status: input.status,
      failureReason: input.failureReason ?? null,
      currentStep: input.currentStep ?? null,
      wabaId: input.wabaId ?? null,
      phoneNumberId: input.phoneNumberId ?? null,
      businessPortfolioId: input.businessPortfolioId ?? null,
      completedAt: this.parseDate(input.completedAt),
    };

    const updated = await this.prisma.whatsAppOnboardingSession.update({
      where: { id: sessionId },
      data,
    });

    return toPublicOnboardingSession(mapOnboardingSession(updated));
  }

  async upsertWhatsAppConnection(
    input: UpsertWhatsAppConnectionInput,
    token: string,
  ): Promise<WhatsAppAccountSummary> {
    void token;
    const accountId = this.deterministicId('wa', input.tenantId, input.wabaId);
    const now = new Date();
    const connectedAt = this.parseDate(input.connectedAt) ?? now;
    const tokenExpiresAt = this.parseDate(input.encryptedCredential.tokenExpiresAt);

    const accountData = {
      businessPortfolioId: input.businessPortfolioId,
      displayName: input.displayName.slice(0, 120),
      status: input.status,
      connectionStatus: input.status,
      connectionSource: input.connectionSource ?? 'embedded_signup',
      connectedAt,
      disconnectedAt: null,
      lastValidatedAt: now,
      errorMessage: input.errorMessage,
    };

    const accountCreateData = {
      ...accountData,
      webhookVerifyTokenHash: input.webhookVerifyTokenHash ?? null,
    };

    // Only overwrite an existing verify token when a new value is explicitly provided.
    const accountUpdateData =
      input.webhookVerifyTokenHash === undefined
        ? accountData
        : { ...accountData, webhookVerifyTokenHash: input.webhookVerifyTokenHash };

    const credentialData = {
      encryptedAccessToken: input.encryptedCredential.encryptedAccessToken,
      encryptionIv: input.encryptedCredential.encryptionIv,
      encryptionAuthTag: input.encryptedCredential.encryptionAuthTag,
      encryptionAlgorithm: input.encryptedCredential.encryptionAlgorithm,
      encryptionKeyVersion: input.encryptedCredential.encryptionKeyVersion,
      tokenType: input.encryptedCredential.tokenType,
      tokenExpiresAt,
      lastValidatedAt: now,
      revokedAt: null,
    };

    const operations: Prisma.PrismaPromise<unknown>[] = [
      this.prisma.whatsAppAccount.upsert({
        where: { tenantId_wabaId: { tenantId: input.tenantId, wabaId: input.wabaId } },
        update: accountUpdateData,
        create: {
          id: accountId,
          tenantId: input.tenantId,
          wabaId: input.wabaId,
          ...accountCreateData,
        },
      }),
      this.prisma.whatsAppCredential.upsert({
        where: { whatsappAccountId: accountId },
        update: credentialData,
        create: {
          id: accountId,
          tenantId: input.tenantId,
          whatsappAccountId: accountId,
          ...credentialData,
        },
      }),
    ];

    for (const phone of input.phoneNumbers) {
      const phoneData = {
        displayPhoneNumber: phone.displayPhoneNumber.slice(0, 40),
        verifiedName: phone.verifiedName.slice(0, 120),
        qualityRating: phone.qualityRating,
        codeVerificationStatus: phone.codeVerificationStatus,
        status: phone.status,
        registrationStatus: phone.registrationStatus,
        pinRequired: phone.pinRequired,
        lastRegisteredAt: phone.registrationStatus === 'registered' ? now : null,
      };
      operations.push(
        this.prisma.whatsAppPhoneNumber.upsert({
          where: {
            whatsappAccountId_phoneNumberId: {
              whatsappAccountId: accountId,
              phoneNumberId: phone.phoneNumberId,
            },
          },
          update: phoneData,
          create: {
            id: this.deterministicId('ph', accountId, phone.phoneNumberId),
            tenantId: input.tenantId,
            whatsappAccountId: accountId,
            phoneNumberId: phone.phoneNumberId,
            ...phoneData,
          },
        }),
      );
    }

    await this.prisma.$transaction(operations);

    const saved = await this.getWhatsAppAccountById(input.tenantId, accountId, token);
    if (!saved) {
      throw new AppError(500, 'WHATSAPP_PERSIST_FAILED', 'Failed to load persisted WhatsApp account');
    }
    return saved;
  }

  async getEncryptedWhatsAppCredential(
    tenantId: string,
    accountId: string,
    token?: string,
  ): Promise<EncryptedWhatsAppCredentialRecord | null> {
    void token;
    const credential = await this.prisma.whatsAppCredential.findFirst({
      where: { tenantId, whatsappAccountId: accountId },
    });
    return credential ? mapWhatsAppCredential(credential) : null;
  }

  async updateWhatsAppValidationState(
    input: {
      tenantId: string;
      accountId: string;
      status: WhatsAppConnectionStatus;
      displayName?: string;
      businessPortfolioId?: string | null;
      lastValidatedAt: string;
      errorMessage: string | null;
      phoneNumbers?: MetaPhoneAsset[];
    },
    token: string,
  ): Promise<WhatsAppAccountSummary> {
    void token;
    const account = await this.prisma.whatsAppAccount.findFirst({
      where: { id: input.accountId, tenantId: input.tenantId },
    });
    if (!account) throw new NotFoundError('WhatsApp account not found');

    const lastValidatedAt = this.parseDate(input.lastValidatedAt) ?? new Date();

    const accountData: Prisma.WhatsAppAccountUpdateInput = {
      status: input.status,
      connectionStatus: input.status,
      lastValidatedAt,
      errorMessage: input.errorMessage,
    };
    if (input.displayName) {
      accountData.displayName = input.displayName.slice(0, 120);
    }
    if (input.businessPortfolioId !== undefined) {
      accountData.businessPortfolioId = input.businessPortfolioId;
    }

    const operations: Prisma.PrismaPromise<unknown>[] = [
      this.prisma.whatsAppAccount.update({
        where: { id: input.accountId },
        data: accountData,
      }),
      this.prisma.whatsAppCredential.updateMany({
        where: { tenantId: input.tenantId, whatsappAccountId: input.accountId },
        data: { lastValidatedAt },
      }),
    ];

    if (input.phoneNumbers && input.phoneNumbers.length > 0) {
      for (const phone of input.phoneNumbers) {
        operations.push(
          this.prisma.whatsAppPhoneNumber.updateMany({
            where: {
              tenantId: input.tenantId,
              whatsappAccountId: input.accountId,
              phoneNumberId: phone.phoneNumberId,
            },
            data: {
              displayPhoneNumber: phone.displayPhoneNumber.slice(0, 40),
              verifiedName: phone.verifiedName.slice(0, 120),
              qualityRating: phone.qualityRating,
              codeVerificationStatus: phone.codeVerificationStatus,
              status: phone.status,
              registrationStatus: phone.registrationStatus,
              pinRequired: phone.pinRequired,
            },
          }),
        );
      }
    }

    await this.prisma.$transaction(operations);

    const updated = await this.getWhatsAppAccountById(input.tenantId, input.accountId, token);
    if (!updated) {
      throw new NotFoundError('WhatsApp account not found');
    }
    return updated;
  }

  async updatePhoneRegistrationState(
    input: {
      tenantId: string;
      accountId: string;
      phoneNumberId: string;
      status: 'pending' | 'verified' | 'disconnected';
      registrationStatus: WhatsAppPhoneRegistrationStatus;
      pinRequired: boolean;
      lastRegisteredAt: string | null;
    },
    token: string,
  ): Promise<WhatsAppPhoneNumberSummary> {
    void token;
    const phone = await this.prisma.whatsAppPhoneNumber.findFirst({
      where: {
        tenantId: input.tenantId,
        whatsappAccountId: input.accountId,
        OR: [
          { phoneNumberId: input.phoneNumberId },
          { id: this.deterministicId('ph', input.accountId, input.phoneNumberId) },
        ],
      },
    });
    if (!phone) {
      throw new NotFoundError('WhatsApp phone number not found');
    }

    const lastRegisteredAt = this.parseDate(input.lastRegisteredAt);

    const operations: Prisma.PrismaPromise<unknown>[] = [
      this.prisma.whatsAppPhoneNumber.update({
        where: { id: phone.id },
        data: {
          status: input.status,
          registrationStatus: input.registrationStatus,
          pinRequired: input.pinRequired,
          lastRegisteredAt,
        },
      }),
    ];

    if (input.registrationStatus === 'registered') {
      operations.push(
        this.prisma.whatsAppAccount.update({
          where: { id: input.accountId },
          data: { status: 'connected', connectionStatus: 'connected', errorMessage: null },
        }),
      );
    }

    await this.prisma.$transaction(operations);

    const updated = await this.prisma.whatsAppPhoneNumber.findUnique({ where: { id: phone.id } });
    if (!updated) {
      throw new NotFoundError('WhatsApp phone number not found');
    }
    return mapWhatsAppPhoneNumber(updated);
  }

  async disconnectWhatsAppAccount(
    tenantId: string,
    accountId: string,
    token: string,
  ): Promise<WhatsAppAccountSummary> {
    void token;
    const account = await this.getWhatsAppAccountById(tenantId, accountId, token);
    if (!account) {
      throw new NotFoundError('WhatsApp account not found');
    }

    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.whatsAppAccount.update({
        where: { id: accountId },
        data: {
          status: 'disconnected',
          connectionStatus: 'disconnected',
          disconnectedAt: now,
          errorMessage: null,
        },
      }),
      this.prisma.whatsAppCredential.updateMany({
        where: { tenantId, whatsappAccountId: accountId },
        data: { revokedAt: now },
      }),
      this.prisma.whatsAppPhoneNumber.updateMany({
        where: { tenantId, whatsappAccountId: accountId },
        data: {
          status: 'disconnected',
          registrationStatus: 'unregistered',
          pinRequired: false,
        },
      }),
    ]);

    const updated = await this.getWhatsAppAccountById(tenantId, accountId, token);
    if (!updated) {
      throw new NotFoundError('WhatsApp account not found');
    }
    return updated;
  }

  async resolveTenantByMetaAssets(params: {
    wabaId?: string | null;
    phoneNumberId?: string | null;
  }): Promise<{ tenantId: string; whatsappAccountId: string } | null> {
    if (params.wabaId) {
      const account = await this.prisma.whatsAppAccount.findFirst({
        where: {
          wabaId: params.wabaId,
          connectionStatus: { in: ['connected', 'action_required'] },
        },
      });
      if (account) {
        return { tenantId: account.tenantId, whatsappAccountId: account.id };
      }
    }

    if (params.phoneNumberId) {
      const phone = await this.prisma.whatsAppPhoneNumber.findFirst({
        where: { phoneNumberId: params.phoneNumberId },
        include: { whatsappAccount: true },
      });
      if (
        phone &&
        (phone.whatsappAccount.connectionStatus === 'connected' ||
          phone.whatsappAccount.connectionStatus === 'action_required')
      ) {
        return { tenantId: phone.tenantId, whatsappAccountId: phone.whatsappAccountId };
      }
    }

    return null;
  }

  async hasMatchingWebhookVerifyToken(tokenHash: string): Promise<boolean> {
    if (!tokenHash) return false;
    const account = await this.prisma.whatsAppAccount.findFirst({
      where: { webhookVerifyTokenHash: tokenHash },
      select: { id: true },
    });
    return Boolean(account);
  }

  async recordWebhookEvent(
    input: RecordWebhookEventInput,
    token?: string,
  ): Promise<{ event: WebhookEventRecord; duplicate: boolean }> {
    void token;
    const eventId = input.eventId.slice(0, 200);

    const existing = await this.prisma.webhookEvent.findUnique({ where: { eventId } });
    if (existing) {
      return {
        event: { ...mapWebhookEvent(existing), processingStatus: 'duplicate' },
        duplicate: true,
      };
    }

    const now = new Date();
    const record: WebhookEventRecord = {
      id: this.deterministicId('whk', eventId),
      tenantId: input.tenantId,
      whatsappAccountId: input.whatsappAccountId,
      eventType: input.eventType.slice(0, 64),
      eventCategory: input.eventCategory.slice(0, 64),
      eventId,
      wabaId: input.wabaId,
      phoneNumberId: input.phoneNumberId,
      matched: input.matched,
      processingStatus: input.processingStatus,
      payloadSummary: input.payloadSummary.slice(0, 500),
      errorMessage: input.errorMessage ?? null,
      receivedAt: now.toISOString(),
      processedAt: input.matched ? now.toISOString() : null,
    };

    try {
      await this.prisma.webhookEvent.create({
        data: {
          id: record.id,
          tenantId: input.tenantId,
          whatsappAccountId: input.whatsappAccountId,
          eventType: record.eventType,
          eventCategory: record.eventCategory,
          eventId,
          wabaId: input.wabaId,
          phoneNumberId: input.phoneNumberId,
          matched: input.matched,
          processingStatus: input.processingStatus,
          payloadSummary: record.payloadSummary,
          errorMessage: record.errorMessage,
          receivedAt: now,
          processedAt: input.matched ? now : null,
        },
      });
    } catch (error) {
      if ((error as { code?: string } | null)?.code === 'P2002') {
        return {
          event: { ...record, processingStatus: 'duplicate' },
          duplicate: true,
        };
      }
      throw error;
    }

    return { event: record, duplicate: false };
  }

  async listTenantWebhookEvents(
    tenantId: string,
    accountId: string | undefined,
    page: number,
    limit: number,
    token: string,
  ): Promise<PaginatedResult<WebhookEventRecord>> {
    void token;
    const events = await this.prisma.webhookEvent.findMany({
      where: { tenantId, ...(accountId ? { whatsappAccountId: accountId } : {}) },
      orderBy: { receivedAt: 'desc' },
    });

    const all = events.map(mapWebhookEvent);
    const total = all.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;

    return {
      items: all.slice(offset, offset + limit),
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }
}
