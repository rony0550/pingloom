import crypto from 'node:crypto';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VerifiedToken } from '../config/supabaseAuth.ts';
import type {
  ActivityEvent,
  AIBotPhoneAssignmentRecord,
  AIBotSettingsRecord,
  AIBotStatus,
  AIBotSummary,
  AIBotUsageRecord,
  AIBotUsageSummary,
  AIProviderId,
  ContactOptInStatus,
  ContactRecord,
  ConversationHandlingMode,
  ConversationMessageRecord,
  ConversationRecord,
  ConversationStatus,
  DeliveryStatus,
  MessageProcessingJobRecord,
  MessageProcessingJobStatus,
  MessagingUsageSummary,
  PaginatedResult,
  TenantMembership,
  TenantWorkspace,
  UserNotificationPreference,
  UserProfile,
  WebhookEventRecord,
  WhatsAppAccountSummary,
  WhatsAppConnectionStatus,
  WhatsAppOnboardingSessionPublic,
  WhatsAppPhoneNumberSummary,
  WhatsAppPhoneRegistrationStatus,
} from '../../../../packages/shared/src/index.ts';
import { createApiApp } from '../app.ts';
import { validateEnv } from '../config/env.ts';
import { validateMetaConfiguration } from '../config/meta.ts';
import {
  AIProviderError,
  type AIProviderAdapter,
} from '../modules/ai/providers/ai-provider.interface.ts';
import { AIProviderService } from '../modules/ai/services/ai-provider.service.ts';
import { AIResponseService } from '../modules/ai/services/ai-response.service.ts';
import { ModelRegistryService } from '../modules/ai/services/model-registry.service.ts';
import {
  WhatsAppCloudApiClient,
  WhatsAppCloudApiError,
  type IWhatsAppCloudApiClient,
} from '../modules/whatsapp/clients/whatsapp-cloud-api.client.ts';
import type { WhatsAppQueueService } from '../modules/whatsapp/services/whatsapp-queue.service.ts';
import type {
  AppendConversationMessageInput,
  BootstrapInput,
  CreateAIBotInput,
  CreateOnboardingSessionInput,
  DataStore,
  EncryptedWhatsAppCredentialRecord,
  RecordAIBotUsageInput,
  RecordWebhookEventInput,
  UpdateAIBotInput,
  UpdateAIBotSettingsInput,
  UpdateNotificationPreferencesInput,
  UpdateOnboardingSessionInput,
  UpdateTenantSettingsInput,
  UpdateUserProfileInput,
  UpsertWhatsAppConnectionInput,
  WhatsAppOnboardingSessionInternal,
} from '../services/datastore.interface.ts';
import { InMemoryDataStore } from './inMemoryDataStore.ts';
import type { MetaPhoneAsset } from '../services/meta.service.ts';
import { decryptCredential, encryptCredential } from '../utils/crypto.ts';
import { AppError, ConflictError, NotFoundError } from '../utils/errors.ts';
import { redactForLog } from '../utils/logger.ts';

class InMemoryTestStore extends InMemoryDataStore implements DataStore {
  public users = new Map<string, UserProfile>();
  public tenants = new Map<string, TenantWorkspace>();
  public memberships = new Map<string, TenantMembership>();
  public notifications = new Map<string, UserNotificationPreference>();
  public activity = new Map<string, ActivityEvent[]>();
  public whatsappAccounts = new Map<string, WhatsAppAccountSummary[]>();
  public whatsappPhones = new Map<string, WhatsAppPhoneNumberSummary[]>();
  public whatsappCredentials = new Map<string, EncryptedWhatsAppCredentialRecord>();
  public onboardingSessions = new Map<string, WhatsAppOnboardingSessionInternal>();
  public webhookEvents: WebhookEventRecord[] = [];
  public aiBots = new Map<string, AIBotSummary>();
  public aiBotSettings = new Map<string, AIBotSettingsRecord>();
  public aiBotAssignments = new Map<string, AIBotPhoneAssignmentRecord>();
  public aiBotUsage: AIBotUsageRecord[] = [];
  public conversations = new Map<string, ConversationRecord>();
  public conversationMessages = new Map<string, ConversationMessageRecord[]>();
  public contacts = new Map<string, ContactRecord>();
  public processingJobs = new Map<string, MessageProcessingJobRecord>();
  public outboundAttempts: Array<{
    id: string;
    tenantId: string;
    conversationId: string;
    messageId: string;
    attemptNumber: number;
    status: 'PENDING' | 'SENT' | 'FAILED';
    metaMessageId: string | null;
    errorCode: string | null;
    errorMessage: string | null;
    createdAt: string;
  }> = [];
  public tenantCreationCount = 0;

  async getUserByUid(uid: string): Promise<UserProfile | null> {
    return this.users.get(uid) ?? null;
  }

  async syncUserLoginState(uid: string, emailVerified: boolean): Promise<UserProfile | null> {
    const existing = this.users.get(uid);
    if (!existing) return null;
    const updated: UserProfile = {
      ...existing,
      emailVerified,
      lastLoginAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.users.set(uid, updated);
    return updated;
  }

  async bootstrapUserAndTenant(input: BootstrapInput) {
    const existing = this.users.get(input.firebaseUid);
    if (existing) {
      const synced = (await this.syncUserLoginState(input.firebaseUid, input.emailVerified))!;
      const tenant = this.tenants.get(synced.defaultTenantId)!;
      const membership = this.memberships.get(`${tenant.id}:${synced.id}`)!;
      const notificationPreferences = await this.getNotificationPreferences(synced.id);
      return {
        user: synced,
        tenant,
        membership,
        notificationPreferences,
        created: false,
      };
    }

    const now = new Date().toISOString();
    const tenantId = `ten_${input.firebaseUid}`;
    this.tenantCreationCount += 1;

    const user: UserProfile = {
      id: input.firebaseUid,
      firebaseUid: input.firebaseUid,
      email: input.email,
      emailVerified: input.emailVerified,
      fullName: input.fullName,
      avatarUrl: input.avatarUrl,
      role: 'owner',
      status: 'active',
      defaultTenantId: tenantId,
      lastLoginAt: now,
      profileUpdatedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const workspaceName = input.workspaceName || input.businessName || 'Test Workspace';
    const tenant: TenantWorkspace = {
      id: tenantId,
      name: workspaceName,
      businessName: input.businessName || workspaceName,
      slug: `ws-${input.firebaseUid}`,
      ownerId: input.firebaseUid,
      status: 'active',
      subscriptionPlan: 'free',
      businessEmail: null,
      website: null,
      country: null,
      timezone: 'UTC',
      createdAt: now,
      updatedAt: now,
    };

    const membership: TenantMembership = {
      id: input.firebaseUid,
      tenantId,
      userId: input.firebaseUid,
      role: 'owner',
      email: input.email,
      fullName: input.fullName,
      invitationStatus: 'active',
      joinedAt: now,
      createdAt: now,
    };

    const notificationPreferences: UserNotificationPreference = {
      userId: input.firebaseUid,
      emailNotifications: true,
      whatsappNotifications: true,
      automationAlerts: true,
      billingAlerts: true,
      createdAt: now,
      updatedAt: now,
    };

    this.users.set(user.id, user);
    this.tenants.set(tenant.id, tenant);
    this.memberships.set(`${tenant.id}:${user.id}`, membership);
    this.notifications.set(user.id, notificationPreferences);
    await this.recordActivityEvent(
      tenantId,
      input.firebaseUid,
      'workspace.created',
      `Created workspace "${workspaceName}"`,
    );

    return { user, tenant, membership, notificationPreferences, created: true };
  }

  async updateUserProfile(uid: string, input: UpdateUserProfileInput): Promise<UserProfile> {
    const existing = this.users.get(uid)!;
    const now = new Date().toISOString();
    const updated: UserProfile = {
      ...existing,
      fullName: input.fullName,
      avatarUrl: input.avatarUrl !== undefined ? input.avatarUrl : existing.avatarUrl,
      profileUpdatedAt: now,
      updatedAt: now,
    };
    this.users.set(uid, updated);
    return updated;
  }

  async getNotificationPreferences(uid: string): Promise<UserNotificationPreference> {
    const existing = this.notifications.get(uid);
    if (existing) return existing;
    const now = new Date().toISOString();
    const created: UserNotificationPreference = {
      userId: uid,
      emailNotifications: true,
      whatsappNotifications: true,
      automationAlerts: true,
      billingAlerts: true,
      createdAt: now,
      updatedAt: now,
    };
    this.notifications.set(uid, created);
    return created;
  }

  async updateNotificationPreferences(
    uid: string,
    input: UpdateNotificationPreferencesInput,
  ): Promise<UserNotificationPreference> {
    const existing = await this.getNotificationPreferences(uid);
    const updated: UserNotificationPreference = {
      ...existing,
      ...input,
      updatedAt: new Date().toISOString(),
    };
    this.notifications.set(uid, updated);
    return updated;
  }

  async getTenantById(tenantId: string): Promise<TenantWorkspace | null> {
    return this.tenants.get(tenantId) ?? null;
  }

  async getTenantMembership(tenantId: string, userId: string): Promise<TenantMembership | null> {
    return this.memberships.get(`${tenantId}:${userId}`) ?? null;
  }

  async updateTenantSettings(
    tenantId: string,
    input: UpdateTenantSettingsInput,
  ): Promise<TenantWorkspace> {
    const tenant = this.tenants.get(tenantId)!;
    const updated: TenantWorkspace = {
      ...tenant,
      name: input.name,
      businessName: input.businessName || tenant.businessName,
      businessEmail: input.businessEmail || null,
      website: input.website || null,
      country: input.country || null,
      timezone: input.timezone || 'UTC',
      updatedAt: new Date().toISOString(),
    };
    this.tenants.set(tenantId, updated);
    return updated;
  }

  async listTenantMembers(
    tenantId: string,
    page: number,
    limit: number,
  ): Promise<PaginatedResult<TenantMembership>> {
    const all = Array.from(this.memberships.values()).filter((m) => m.tenantId === tenantId);
    const total = all.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;
    return {
      items: all.slice(offset, offset + limit),
      pagination: { page, limit, total, totalPages },
    };
  }

  async listTenantActivity(
    tenantId: string,
    page: number,
    limit: number,
  ): Promise<PaginatedResult<ActivityEvent>> {
    const all = [...(this.activity.get(tenantId) ?? [])].reverse();
    const total = all.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;
    return {
      items: all.slice(offset, offset + limit),
      pagination: { page, limit, total, totalPages },
    };
  }

  async recordActivityEvent(
    tenantId: string,
    actorId: string,
    action: string,
    summary: string,
  ): Promise<ActivityEvent> {
    const events = this.activity.get(tenantId) ?? [];
    const event: ActivityEvent = {
      id: `act_${events.length + 1}`,
      tenantId,
      actorId,
      action,
      summary,
      createdAt: new Date().toISOString(),
    };
    events.push(event);
    this.activity.set(tenantId, events);
    return event;
  }

  async listWhatsAppAccounts(tenantId: string): Promise<WhatsAppAccountSummary[]> {
    return this.whatsappAccounts.get(tenantId) ?? [];
  }

  async getWhatsAppAccountById(
    tenantId: string,
    accountId: string,
  ): Promise<WhatsAppAccountSummary | null> {
    const list = this.whatsappAccounts.get(tenantId) ?? [];
    return list.find((a) => a.id === accountId) ?? null;
  }

  async listWhatsAppPhoneNumbers(
    tenantId: string,
    accountId: string,
  ): Promise<WhatsAppPhoneNumberSummary[]> {
    return this.whatsappPhones.get(`${tenantId}:${accountId}`) ?? [];
  }

  async getTenantPhoneNumberByMetaId(
    tenantId: string,
    phoneNumberId: string,
  ): Promise<WhatsAppPhoneNumberSummary | null> {
    const phones = await this.listTenantWhatsAppPhoneNumbers(tenantId);
    return phones.find((p) => p.phoneNumberId === phoneNumberId || p.id === phoneNumberId) ?? null;
  }

  async createOnboardingSession(
    input: CreateOnboardingSessionInput,
  ): Promise<WhatsAppOnboardingSessionPublic> {
    const now = new Date().toISOString();
    const id = `obs_${crypto.randomBytes(8).toString('hex')}`;
    const internal: WhatsAppOnboardingSessionInternal = {
      id,
      tenantId: input.tenantId,
      userId: input.userId,
      status: 'created',
      featureType: input.featureType,
      failureReason: null,
      currentStep: null,
      wabaId: null,
      phoneNumberId: null,
      expiresAt: input.expiresAt,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
      stateHash: input.stateHash,
      csrfTokenHash: input.csrfTokenHash,
    };
    this.onboardingSessions.set(`${input.tenantId}:${id}`, internal);
    const { stateHash: _s, csrfTokenHash: _c, ...pub } = internal;
    return pub;
  }

  async getOnboardingSession(
    tenantId: string,
    sessionId: string,
  ): Promise<WhatsAppOnboardingSessionInternal | null> {
    return this.onboardingSessions.get(`${tenantId}:${sessionId}`) ?? null;
  }

  async updateOnboardingSession(
    tenantId: string,
    sessionId: string,
    input: UpdateOnboardingSessionInput,
  ): Promise<WhatsAppOnboardingSessionPublic> {
    const existing = this.onboardingSessions.get(`${tenantId}:${sessionId}`)!;
    const updated: WhatsAppOnboardingSessionInternal = {
      ...existing,
      status: input.status,
      failureReason:
        input.failureReason !== undefined ? input.failureReason : existing.failureReason,
      currentStep: input.currentStep !== undefined ? input.currentStep : existing.currentStep,
      wabaId: input.wabaId !== undefined ? input.wabaId : existing.wabaId,
      phoneNumberId:
        input.phoneNumberId !== undefined ? input.phoneNumberId : existing.phoneNumberId,
      completedAt: input.completedAt !== undefined ? input.completedAt : existing.completedAt,
      updatedAt: new Date().toISOString(),
    };
    this.onboardingSessions.set(`${tenantId}:${sessionId}`, updated);
    const { stateHash: _s, csrfTokenHash: _c, ...pub } = updated;
    return pub;
  }

  async upsertWhatsAppConnection(
    input: UpsertWhatsAppConnectionInput,
  ): Promise<WhatsAppAccountSummary> {
    const now = new Date().toISOString();
    const accountId = `wa_${crypto.createHash('sha256').update(input.wabaId).digest('hex').slice(0, 16)}`;
    const primaryPhone = input.phoneNumbers[0] ?? null;

    const account: WhatsAppAccountSummary = {
      id: accountId,
      tenantId: input.tenantId,
      wabaId: input.wabaId,
      businessPortfolioId: input.businessPortfolioId,
      displayName: input.displayName,
      phoneNumber: primaryPhone?.displayPhoneNumber ?? null,
      phoneNumberId: primaryPhone?.phoneNumberId ?? null,
      status: input.status,
      connectionStatus: input.status,
      connectedAt: input.connectedAt,
      disconnectedAt: null,
      lastValidatedAt: now,
      errorMessage: input.errorMessage,
      createdAt: now,
      updatedAt: now,
    };

    const existing = this.whatsappAccounts.get(input.tenantId) ?? [];
    const filtered = existing.filter((a) => a.id !== accountId);
    filtered.push(account);
    this.whatsappAccounts.set(input.tenantId, filtered);

    const phones: WhatsAppPhoneNumberSummary[] = input.phoneNumbers.map((p) => ({
      id: `ph_${crypto.createHash('sha256').update(p.phoneNumberId).digest('hex').slice(0, 16)}`,
      tenantId: input.tenantId,
      whatsappAccountId: accountId,
      phoneNumberId: p.phoneNumberId,
      displayPhoneNumber: p.displayPhoneNumber,
      verifiedName: p.verifiedName,
      qualityRating: p.qualityRating,
      codeVerificationStatus: p.codeVerificationStatus,
      status: p.status,
      registrationStatus: p.registrationStatus,
      pinRequired: p.pinRequired,
      lastRegisteredAt: p.registrationStatus === 'registered' ? now : null,
      createdAt: now,
      updatedAt: now,
    }));
    this.whatsappPhones.set(`${input.tenantId}:${accountId}`, phones);

    this.whatsappCredentials.set(`${input.tenantId}:${accountId}`, {
      id: accountId,
      tenantId: input.tenantId,
      whatsappAccountId: accountId,
      ...input.encryptedCredential,
      lastValidatedAt: now,
      revokedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    return account;
  }

  async getEncryptedWhatsAppCredential(
    tenantId: string,
    accountId: string,
  ): Promise<EncryptedWhatsAppCredentialRecord | null> {
    return this.whatsappCredentials.get(`${tenantId}:${accountId}`) ?? null;
  }

  async updateWhatsAppValidationState(input: {
    tenantId: string;
    accountId: string;
    status: WhatsAppConnectionStatus;
    displayName?: string;
    businessPortfolioId?: string | null;
    lastValidatedAt: string;
    errorMessage: string | null;
    phoneNumbers?: MetaPhoneAsset[];
  }): Promise<WhatsAppAccountSummary> {
    const existingList = this.whatsappAccounts.get(input.tenantId) ?? [];
    const current = existingList.find((a) => a.id === input.accountId)!;
    const updated: WhatsAppAccountSummary = {
      ...current,
      status: input.status,
      connectionStatus: input.status,
      displayName: input.displayName || current.displayName,
      businessPortfolioId:
        input.businessPortfolioId !== undefined
          ? input.businessPortfolioId
          : current.businessPortfolioId,
      lastValidatedAt: input.lastValidatedAt,
      errorMessage: input.errorMessage,
      updatedAt: new Date().toISOString(),
    };
    this.whatsappAccounts.set(
      input.tenantId,
      existingList.map((a) => (a.id === input.accountId ? updated : a)),
    );

    if (input.phoneNumbers) {
      const now = new Date().toISOString();
      this.whatsappPhones.set(
        `${input.tenantId}:${input.accountId}`,
        input.phoneNumbers.map((p) => ({
          id: `ph_${crypto.createHash('sha256').update(p.phoneNumberId).digest('hex').slice(0, 16)}`,
          tenantId: input.tenantId,
          whatsappAccountId: input.accountId,
          phoneNumberId: p.phoneNumberId,
          displayPhoneNumber: p.displayPhoneNumber,
          verifiedName: p.verifiedName,
          qualityRating: p.qualityRating,
          codeVerificationStatus: p.codeVerificationStatus,
          status: p.status,
          registrationStatus: p.registrationStatus,
          pinRequired: p.pinRequired,
          lastRegisteredAt: p.registrationStatus === 'registered' ? now : null,
          createdAt: now,
          updatedAt: now,
        })),
      );
    }

    return updated;
  }

  async updatePhoneRegistrationState(input: {
    tenantId: string;
    accountId: string;
    phoneNumberId: string;
    status: 'pending' | 'verified' | 'disconnected';
    registrationStatus: WhatsAppPhoneRegistrationStatus;
    pinRequired: boolean;
    lastRegisteredAt: string | null;
  }): Promise<WhatsAppPhoneNumberSummary> {
    const phones = this.whatsappPhones.get(`${input.tenantId}:${input.accountId}`) ?? [];
    let updatedPhone: WhatsAppPhoneNumberSummary | null = null;
    const next = phones.map((p) => {
      if (p.phoneNumberId === input.phoneNumberId) {
        updatedPhone = {
          ...p,
          status: input.status,
          registrationStatus: input.registrationStatus,
          pinRequired: input.pinRequired,
          lastRegisteredAt: input.lastRegisteredAt,
          updatedAt: new Date().toISOString(),
        };
        return updatedPhone;
      }
      return p;
    });
    this.whatsappPhones.set(`${input.tenantId}:${input.accountId}`, next);

    if (!next.some((p) => p.pinRequired)) {
      const accounts = this.whatsappAccounts.get(input.tenantId) ?? [];
      this.whatsappAccounts.set(
        input.tenantId,
        accounts.map((a) =>
          a.id === input.accountId
            ? { ...a, status: 'connected', connectionStatus: 'connected', errorMessage: null }
            : a,
        ),
      );
    }

    return updatedPhone!;
  }

  async disconnectWhatsAppAccount(
    tenantId: string,
    accountId: string,
  ): Promise<WhatsAppAccountSummary> {
    const now = new Date().toISOString();
    const list = this.whatsappAccounts.get(tenantId) ?? [];
    let updatedAccount: WhatsAppAccountSummary | null = null;
    this.whatsappAccounts.set(
      tenantId,
      list.map((a) => {
        if (a.id === accountId) {
          updatedAccount = {
            ...a,
            status: 'disconnected',
            connectionStatus: 'disconnected',
            disconnectedAt: now,
            errorMessage: null,
            updatedAt: now,
          };
          return updatedAccount;
        }
        return a;
      }),
    );

    const cred = this.whatsappCredentials.get(`${tenantId}:${accountId}`);
    if (cred) {
      this.whatsappCredentials.set(`${tenantId}:${accountId}`, {
        ...cred,
        encryptedAccessToken: 'REVOKED',
        revokedAt: now,
        updatedAt: now,
      });
    }

    return updatedAccount!;
  }

  async resolveTenantByMetaAssets(params: {
    wabaId?: string | null;
    phoneNumberId?: string | null;
  }): Promise<{ tenantId: string; whatsappAccountId: string } | null> {
    if (params.wabaId) {
      for (const [tenantId, accounts] of this.whatsappAccounts.entries()) {
        const match = accounts.find(
          (a) => a.wabaId === params.wabaId && a.status !== 'disconnected',
        );
        if (match) {
          return { tenantId, whatsappAccountId: match.id };
        }
      }
    }
    if (params.phoneNumberId) {
      for (const [key, phones] of this.whatsappPhones.entries()) {
        const found = phones.find((p) => p.phoneNumberId === params.phoneNumberId);
        if (found) {
          const [tenantId] = key.split(':');
          return { tenantId, whatsappAccountId: found.whatsappAccountId };
        }
      }
    }
    return null;
  }

  async recordWebhookEvent(
    input: RecordWebhookEventInput,
  ): Promise<{ event: WebhookEventRecord; duplicate: boolean }> {
    const existing = this.webhookEvents.find((e) => e.eventId === input.eventId);
    if (existing) {
      return { event: existing, duplicate: true };
    }
    const now = new Date().toISOString();
    const record: WebhookEventRecord = {
      id: `whk_${this.webhookEvents.length + 1}`,
      tenantId: input.tenantId,
      whatsappAccountId: input.whatsappAccountId,
      eventType: input.eventType,
      eventCategory: input.eventCategory,
      eventId: input.eventId,
      wabaId: input.wabaId,
      phoneNumberId: input.phoneNumberId,
      matched: input.matched,
      processingStatus: input.processingStatus,
      payloadSummary: input.payloadSummary,
      errorMessage: input.errorMessage ?? null,
      receivedAt: now,
      processedAt: now,
    };
    this.webhookEvents.push(record);
    return { event: record, duplicate: false };
  }

  async listTenantWebhookEvents(
    tenantId: string,
    accountId: string | undefined,
    page: number,
    limit: number,
  ): Promise<PaginatedResult<WebhookEventRecord>> {
    const matching = [...this.webhookEvents]
      .filter((e) => e.tenantId === tenantId && (!accountId || e.whatsappAccountId === accountId))
      .reverse();
    const total = matching.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;
    return {
      items: matching.slice(offset, offset + limit),
      pagination: { page, limit, total, totalPages },
    };
  }
  async listTenantWhatsAppPhoneNumbers(tenantId: string): Promise<WhatsAppPhoneNumberSummary[]> {
    const result: WhatsAppPhoneNumberSummary[] = [];
    for (const [key, phones] of this.whatsappPhones.entries()) {
      if (key.startsWith(`${tenantId}:`)) {
        result.push(...phones);
      }
    }
    return result;
  }

  private assertEligiblePhoneInMemory(
    tenantId: string,
    phoneIdentifier: string,
  ): WhatsAppPhoneNumberSummary {
    const phones = Array.from(this.whatsappPhones.entries())
      .filter(([key]) => key.startsWith(`${tenantId}:`))
      .flatMap(([, list]) => list);
    const phone = phones.find(
      (p) => p.id === phoneIdentifier || p.phoneNumberId === phoneIdentifier,
    );
    if (!phone) {
      throw new NotFoundError(
        'WhatsApp phone number does not exist in this workspace.',
        'WHATSAPP_PHONE_NOT_FOUND',
      );
    }
    const accounts = this.whatsappAccounts.get(tenantId) ?? [];
    const parent = accounts.find((a) => a.id === phone.whatsappAccountId);
    if (
      !parent ||
      parent.status === 'disconnected' ||
      parent.status === 'expired' ||
      phone.status === 'disconnected'
    ) {
      throw new ConflictError(
        'Cannot assign a disconnected or expired WhatsApp phone number to an AI bot.',
        'WHATSAPP_PHONE_DISCONNECTED',
      );
    }
    return phone;
  }

  private assertNoPrimaryConflictInMemory(
    tenantId: string,
    botId: string,
    phoneIds: string[],
  ): void {
    if (phoneIds.length === 0) return;
    const activeBots = new Set(
      Array.from(this.aiBots.values())
        .filter((b) => b.tenantId === tenantId && b.id !== botId && b.status === 'active')
        .map((b) => b.id),
    );
    const conflict = Array.from(this.aiBotAssignments.values()).find(
      (a) =>
        a.tenantId === tenantId &&
        a.botId !== botId &&
        a.status === 'active' &&
        a.isPrimary &&
        activeBots.has(a.botId) &&
        phoneIds.includes(a.whatsappPhoneNumberId),
    );
    if (conflict) {
      throw new ConflictError(
        'Another active primary AI bot is already assigned to this WhatsApp phone number. Pause or unassign it first.',
        'BOT_PHONE_CONFLICT',
      );
    }
  }

  private hydrateBotInMemory(bot: AIBotSummary): AIBotSummary {
    const assignments = Array.from(this.aiBotAssignments.values()).filter(
      (a) => a.tenantId === bot.tenantId && a.botId === bot.id && a.status === 'active',
    );
    const active = assignments.find((a) => a.isPrimary) ?? assignments[0] ?? null;
    const phones = Array.from(this.whatsappPhones.entries())
      .filter(([key]) => key.startsWith(`${bot.tenantId}:`))
      .flatMap(([, list]) => list);
    const phone = active ? phones.find((p) => p.id === active.whatsappPhoneNumberId) ?? null : null;
    return {
      ...bot,
      assignedPhoneNumberId: active?.whatsappPhoneNumberId ?? null,
      assignedDisplayPhoneNumber: phone?.displayPhoneNumber ?? null,
    };
  }

  async listAIBots(tenantId: string): Promise<AIBotSummary[]> {
    return Array.from(this.aiBots.values())
      .filter((b) => b.tenantId === tenantId)
      .map((b) => this.hydrateBotInMemory(b))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getAIBotById(tenantId: string, botId: string): Promise<AIBotSummary | null> {
    const bot = this.aiBots.get(`${tenantId}:${botId}`);
    return bot ? this.hydrateBotInMemory(bot) : null;
  }

  async createAIBot(input: CreateAIBotInput): Promise<AIBotSummary> {
    const now = new Date().toISOString();
    const botId = `bot_${crypto.randomBytes(8).toString('hex')}`;
    let verifiedPhone: WhatsAppPhoneNumberSummary | null = null;
    if (input.whatsappPhoneNumberId) {
      verifiedPhone = this.assertEligiblePhoneInMemory(
        input.tenantId,
        input.whatsappPhoneNumberId,
      );
    }

    const bot: AIBotSummary = {
      id: botId,
      tenantId: input.tenantId,
      name: input.name,
      description: input.description,
      status: 'draft',
      botType: input.botType,
      systemPrompt: input.systemPrompt,
      language: input.language,
      personality: input.personality,
      provider: input.provider,
      modelId: input.modelId,
      temperature: input.temperature,
      maxOutputTokens: input.maxOutputTokens,
      fallbackMessage: input.fallbackMessage,
      welcomeMessage: input.welcomeMessage,
      responseEnabled: input.responseEnabled,
      createdAt: now,
      updatedAt: now,
    };
    this.aiBots.set(`${input.tenantId}:${botId}`, bot);

    const settings: AIBotSettingsRecord = {
      id: botId,
      botId,
      tenantId: input.tenantId,
      responseLanguage: input.language,
      detectUserLanguage: false,
      useConversationHistory: true,
      conversationHistoryLimit: 10,
      responseDelaySeconds: 0,
      typingIndicatorEnabled: true,
      welcomeMessageEnabled: Boolean(input.welcomeMessage.trim()),
      fallbackEnabled: true,
      maximumResponseLength: 1200,
      createdAt: now,
      updatedAt: now,
    };
    this.aiBotSettings.set(`${input.tenantId}:${botId}`, settings);

    if (verifiedPhone) {
      const assignmentId = `asg_${botId}_${verifiedPhone.id}`;
      this.aiBotAssignments.set(`${input.tenantId}:${assignmentId}`, {
        id: assignmentId,
        tenantId: input.tenantId,
        botId,
        whatsappPhoneNumberId: verifiedPhone.id,
        displayPhoneNumber: verifiedPhone.displayPhoneNumber,
        verifiedName: verifiedPhone.verifiedName,
        phoneNumberStatus: verifiedPhone.status,
        isPrimary: true,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      });
    }

    return this.hydrateBotInMemory(bot);
  }

  async updateAIBot(
    tenantId: string,
    botId: string,
    input: UpdateAIBotInput,
  ): Promise<AIBotSummary> {
    const existing = this.aiBots.get(`${tenantId}:${botId}`);
    if (!existing) throw new NotFoundError('AI bot not found');
    const updated: AIBotSummary = {
      ...existing,
      ...input,
      updatedAt: new Date().toISOString(),
    };
    this.aiBots.set(`${tenantId}:${botId}`, updated);
    return this.hydrateBotInMemory(updated);
  }

  async updateAIBotStatus(
    tenantId: string,
    botId: string,
    status: AIBotStatus,
  ): Promise<AIBotSummary> {
    const existing = this.aiBots.get(`${tenantId}:${botId}`);
    if (!existing) throw new NotFoundError('AI bot not found');
    const updated: AIBotSummary = {
      ...existing,
      status,
      updatedAt: new Date().toISOString(),
    };
    this.aiBots.set(`${tenantId}:${botId}`, updated);
    return this.hydrateBotInMemory(updated);
  }

  async archiveAIBot(tenantId: string, botId: string): Promise<AIBotSummary> {
    const existing = this.aiBots.get(`${tenantId}:${botId}`);
    if (!existing) throw new NotFoundError('AI bot not found');
    const now = new Date().toISOString();
    const updated: AIBotSummary = {
      ...existing,
      status: 'archived',
      responseEnabled: false,
      updatedAt: now,
    };
    this.aiBots.set(`${tenantId}:${botId}`, updated);

    for (const [key, assignment] of this.aiBotAssignments.entries()) {
      if (assignment.tenantId === tenantId && assignment.botId === botId && assignment.status === 'active') {
        this.aiBotAssignments.set(key, {
          ...assignment,
          status: 'inactive',
          updatedAt: now,
        });
      }
    }

    return this.hydrateBotInMemory(updated);
  }

  async duplicateAIBot(tenantId: string, botId: string): Promise<AIBotSummary> {
    const source = this.aiBots.get(`${tenantId}:${botId}`);
    if (!source) throw new NotFoundError('AI bot not found');
    const settings = await this.getAIBotSettings(tenantId, botId);

    const clone = await this.createAIBot({
      tenantId,
      name: `${source.name.slice(0, 108)} (Copy)`,
      description: source.description,
      botType: source.botType,
      whatsappPhoneNumberId: null,
      provider: source.provider,
      modelId: source.modelId,
      systemPrompt: source.systemPrompt,
      language: source.language,
      personality: source.personality,
      temperature: source.temperature,
      maxOutputTokens: source.maxOutputTokens,
      welcomeMessage: source.welcomeMessage,
      fallbackMessage: source.fallbackMessage,
      responseEnabled: source.responseEnabled,
    });

    await this.updateAIBotSettings(tenantId, clone.id, {
      responseLanguage: settings.responseLanguage,
      detectUserLanguage: settings.detectUserLanguage,
      useConversationHistory: settings.useConversationHistory,
      conversationHistoryLimit: settings.conversationHistoryLimit,
      responseDelaySeconds: settings.responseDelaySeconds,
      typingIndicatorEnabled: settings.typingIndicatorEnabled,
      welcomeMessageEnabled: settings.welcomeMessageEnabled,
      fallbackEnabled: settings.fallbackEnabled,
      maximumResponseLength: settings.maximumResponseLength,
    });

    return clone;
  }

  async getAIBotSettings(tenantId: string, botId: string): Promise<AIBotSettingsRecord> {
    const bot = this.aiBots.get(`${tenantId}:${botId}`);
    if (!bot) throw new NotFoundError('AI bot not found');
    const existing = this.aiBotSettings.get(`${tenantId}:${botId}`);
    if (existing) return existing;
    const now = new Date().toISOString();
    const created: AIBotSettingsRecord = {
      id: botId,
      botId,
      tenantId,
      responseLanguage: bot.language,
      detectUserLanguage: false,
      useConversationHistory: true,
      conversationHistoryLimit: 10,
      responseDelaySeconds: 0,
      typingIndicatorEnabled: true,
      welcomeMessageEnabled: Boolean(bot.welcomeMessage.trim()),
      fallbackEnabled: true,
      maximumResponseLength: 1200,
      createdAt: now,
      updatedAt: now,
    };
    this.aiBotSettings.set(`${tenantId}:${botId}`, created);
    return created;
  }

  async updateAIBotSettings(
    tenantId: string,
    botId: string,
    input: UpdateAIBotSettingsInput,
  ): Promise<AIBotSettingsRecord> {
    const existing = await this.getAIBotSettings(tenantId, botId);
    const updated: AIBotSettingsRecord = {
      ...existing,
      ...input,
      updatedAt: new Date().toISOString(),
    };
    this.aiBotSettings.set(`${tenantId}:${botId}`, updated);
    return updated;
  }

  async listAIBotPhoneAssignments(
    tenantId: string,
    botId: string,
  ): Promise<AIBotPhoneAssignmentRecord[]> {
    const phones = await this.listTenantWhatsAppPhoneNumbers(tenantId);
    const phoneById = new Map(phones.map((p) => [p.id, p]));
    return Array.from(this.aiBotAssignments.values())
      .filter((a) => a.tenantId === tenantId && a.botId === botId)
      .map((a) => {
        const p = phoneById.get(a.whatsappPhoneNumberId);
        return {
          ...a,
          displayPhoneNumber: p?.displayPhoneNumber ?? a.displayPhoneNumber ?? null,
          verifiedName: p?.verifiedName ?? a.verifiedName ?? null,
          phoneNumberStatus: p?.status ?? a.phoneNumberStatus ?? null,
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async assignBotPhoneNumber(
    tenantId: string,
    botId: string,
    whatsappPhoneNumberId: string,
    isPrimary: boolean,
  ): Promise<AIBotPhoneAssignmentRecord> {
    const bot = this.aiBots.get(`${tenantId}:${botId}`);
    if (!bot) throw new NotFoundError('AI bot not found');
    if (bot.status === 'archived') {
      throw new ConflictError('Cannot assign a WhatsApp phone number to an archived bot.');
    }

    const phone = this.assertEligiblePhoneInMemory(tenantId, whatsappPhoneNumberId);
    if (bot.status === 'active' && isPrimary) {
      this.assertNoPrimaryConflictInMemory(tenantId, botId, [phone.id]);
    }

    const now = new Date().toISOString();
    const assignmentId = `asg_${botId}_${phone.id}`;
    const existing = this.aiBotAssignments.get(`${tenantId}:${assignmentId}`);
    const record: AIBotPhoneAssignmentRecord = {
      id: assignmentId,
      tenantId,
      botId,
      whatsappPhoneNumberId: phone.id,
      displayPhoneNumber: phone.displayPhoneNumber,
      verifiedName: phone.verifiedName,
      phoneNumberStatus: phone.status,
      isPrimary,
      status: 'active',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.aiBotAssignments.set(`${tenantId}:${assignmentId}`, record);
    return record;
  }

  async unassignBotPhoneNumber(
    tenantId: string,
    botId: string,
    whatsappPhoneNumberId: string,
  ): Promise<void> {
    const bot = this.aiBots.get(`${tenantId}:${botId}`);
    if (!bot) throw new NotFoundError('AI bot not found');

    const phones = await this.listTenantWhatsAppPhoneNumbers(tenantId);
    const matched = phones.find(
      (p) => p.id === whatsappPhoneNumberId || p.phoneNumberId === whatsappPhoneNumberId,
    );
    const normalizedPhoneId = matched?.id ?? whatsappPhoneNumberId;

    const assignments = Array.from(this.aiBotAssignments.values()).filter(
      (a) => a.tenantId === tenantId && a.botId === botId && a.status === 'active',
    );
    const target = assignments.find(
      (a) =>
        a.whatsappPhoneNumberId === normalizedPhoneId ||
        a.whatsappPhoneNumberId === whatsappPhoneNumberId,
    );
    if (!target) {
      throw new NotFoundError('Phone number assignment not found for this bot.');
    }

    const now = new Date().toISOString();
    this.aiBotAssignments.set(`${tenantId}:${target.id}`, {
      ...target,
      status: 'inactive',
      updatedAt: now,
    });

    const remainingActive = assignments.filter((a) => a.id !== target.id);
    if (bot.status === 'active' && remainingActive.length === 0) {
      this.aiBots.set(`${tenantId}:${botId}`, {
        ...bot,
        status: 'paused',
        updatedAt: now,
      });
    }
  }

  async activateAIBot(tenantId: string, botId: string): Promise<AIBotSummary> {
    const bot = this.aiBots.get(`${tenantId}:${botId}`);
    if (!bot) throw new NotFoundError('AI bot not found');
    if (bot.status === 'archived') {
      throw new ConflictError('Archived bots cannot be activated.');
    }
    if (bot.systemPrompt.trim().length < 10) {
      throw new ConflictError('Bot must have a valid system prompt before activation.');
    }

    const activeAssignments = Array.from(this.aiBotAssignments.values()).filter(
      (a) => a.tenantId === tenantId && a.botId === botId && a.status === 'active',
    );
    if (activeAssignments.length === 0) {
      throw new ConflictError(
        'Assign at least one connected WhatsApp Business phone number before activating this bot.',
        'BOT_PHONE_REQUIRED',
      );
    }

    for (const assignment of activeAssignments) {
      this.assertEligiblePhoneInMemory(tenantId, assignment.whatsappPhoneNumberId);
    }

    const primaryPhoneIds = activeAssignments
      .filter((a) => a.isPrimary)
      .map((a) => a.whatsappPhoneNumberId);
    this.assertNoPrimaryConflictInMemory(tenantId, botId, primaryPhoneIds);

    const updated: AIBotSummary = {
      ...bot,
      status: 'active',
      responseEnabled: true,
      updatedAt: new Date().toISOString(),
    };
    this.aiBots.set(`${tenantId}:${botId}`, updated);
    return this.hydrateBotInMemory(updated);
  }

  async resolveActiveBotForPhoneNumber(
    tenantId: string,
    whatsappPhoneNumberId: string,
  ): Promise<AIBotSummary | null> {
    const phones = await this.listTenantWhatsAppPhoneNumbers(tenantId);
    const matchedPhone = phones.find(
      (p) => p.id === whatsappPhoneNumberId || p.phoneNumberId === whatsappPhoneNumberId,
    );
    const targetIds = new Set(
      [whatsappPhoneNumberId, matchedPhone?.id, matchedPhone?.phoneNumberId].filter(
        Boolean,
      ) as string[],
    );

    const activeBotsById = new Map(
      Array.from(this.aiBots.values())
        .filter((b) => b.tenantId === tenantId && b.status === 'active')
        .map((b) => [b.id, this.hydrateBotInMemory(b)]),
    );

    const match = Array.from(this.aiBotAssignments.values()).find(
      (a) =>
        a.tenantId === tenantId &&
        a.status === 'active' &&
        a.isPrimary &&
        targetIds.has(a.whatsappPhoneNumberId) &&
        activeBotsById.has(a.botId),
    );
    return match ? activeBotsById.get(match.botId) ?? null : null;
  }

  async recordAIBotUsage(input: RecordAIBotUsageInput): Promise<AIBotUsageRecord> {
    const record: AIBotUsageRecord = {
      id: `usg_${crypto.randomBytes(8).toString('hex')}`,
      tenantId: input.tenantId,
      botId: input.botId,
      provider: input.provider,
      modelId: input.modelId,
      inputTokens: Math.max(0, Math.trunc(input.inputTokens)),
      outputTokens: Math.max(0, Math.trunc(input.outputTokens)),
      estimatedCost: Math.max(0, Number(input.estimatedCost)),
      status: input.status,
      createdAt: new Date().toISOString(),
    };
    this.aiBotUsage.push(record);
    return record;
  }

  async listAIBotUsage(
    tenantId: string,
    botId: string | undefined,
    limit: number,
  ): Promise<AIBotUsageRecord[]> {
    return [...this.aiBotUsage]
      .filter((u) => u.tenantId === tenantId && (!botId || u.botId === botId))
      .reverse()
      .slice(0, Math.max(1, limit));
  }

  async getAIBotUsageSummary(
    tenantId: string,
    botId: string | undefined,
  ): Promise<AIBotUsageSummary> {
    const records = await this.listAIBotUsage(tenantId, botId, 500);
    const totalInputTokens = records.reduce((s, r) => s + r.inputTokens, 0);
    const totalOutputTokens = records.reduce((s, r) => s + r.outputTokens, 0);
    return {
      tenantId,
      totalRequests: records.length,
      successfulRequests: records.filter((r) => r.status === 'success').length,
      failedRequests: records.filter((r) => r.status === 'error').length,
      totalInputTokens,
      totalOutputTokens,
      totalTokens: totalInputTokens + totalOutputTokens,
      estimatedCost: Number(records.reduce((s, r) => s + r.estimatedCost, 0).toFixed(6)),
    };
  }

  async getOrCreateConversation(params: {
    tenantId: string;
    botId: string | null;
    whatsappPhoneNumberId: string;
    contactPhoneNumber: string;
    contactId?: string | null;
  }): Promise<ConversationRecord> {
    return this.findOrCreateWhatsAppConversation({
      tenantId: params.tenantId,
      whatsappPhoneNumberId: params.whatsappPhoneNumberId,
      contactPhoneNumber: params.contactPhoneNumber,
      contactId: params.contactId ?? null,
      botId: params.botId,
    });
  }

  async appendConversationMessage(
    params: AppendConversationMessageInput,
  ): Promise<ConversationMessageRecord> {
    const now = new Date().toISOString();
    const msg: ConversationMessageRecord = {
      id: `msg_${crypto.randomBytes(8).toString('hex')}`,
      tenantId: params.tenantId,
      conversationId: params.conversationId,
      direction: params.direction,
      messageType: params.messageType,
      content: params.content,
      metaMessageId: params.metaMessageId ?? null,
      rawMetadata: params.rawMetadata ?? null,
      deliveryStatus: params.deliveryStatus ?? null,
      sentAt: params.sentAt ?? null,
      deliveredAt: null,
      readAt: null,
      failedAt: null,
      failureCode: params.failureCode ?? null,
      provider: params.provider,
      modelId: params.modelId,
      inputTokens: params.inputTokens,
      outputTokens: params.outputTokens,
      createdAt: now,
    };
    const key = `${params.tenantId}:${params.conversationId}`;
    const list = this.conversationMessages.get(key) ?? [];
    list.push(msg);
    this.conversationMessages.set(key, list);

    const conv = this.conversations.get(key);
    if (conv) {
      this.conversations.set(key, {
        ...conv,
        unreadCount:
          params.direction === 'inbound' && params.incrementUnread !== false
            ? conv.unreadCount + 1
            : conv.unreadCount,
        lastInboundMessageAt:
          params.lastInboundMessageAt !== undefined
            ? params.lastInboundMessageAt
            : conv.lastInboundMessageAt,
        serviceWindowExpiresAt:
          params.serviceWindowExpiresAt !== undefined
            ? params.serviceWindowExpiresAt
            : conv.serviceWindowExpiresAt,
        lastMessagePreview: params.content.slice(0, 140),
        lastMessageAt: now,
        updatedAt: now,
      });
    }
    return msg;
  }

  async listConversationMessages(
    tenantId: string,
    conversationId: string,
    limit: number,
  ): Promise<ConversationMessageRecord[]> {
    const list = this.conversationMessages.get(`${tenantId}:${conversationId}`) ?? [];
    return list.slice(-Math.max(1, limit));
  }

  async upsertContactFromWebhook(params: {
    tenantId: string;
    phoneNumber: string;
    waId?: string | null;
    profileName?: string | null;
    lastSeenAt: string;
  }): Promise<ContactRecord> {
    const contactId = `cnt_${crypto
      .createHash('sha256')
      .update(`${params.tenantId}:${params.phoneNumber}`)
      .digest('hex')
      .slice(0, 16)}`;
    const existing = this.contacts.get(`${params.tenantId}:${contactId}`);
    const now = new Date().toISOString();
    const record: ContactRecord = existing
      ? {
          ...existing,
          waId: params.waId ?? existing.waId,
          profileName: params.profileName ?? existing.profileName,
          displayName: existing.displayName ?? params.profileName ?? existing.profileName,
          lastSeenAt: params.lastSeenAt,
          updatedAt: now,
        }
      : {
          id: contactId,
          tenantId: params.tenantId,
          phoneNumber: params.phoneNumber,
          waId: params.waId ?? null,
          displayName: params.profileName ?? null,
          profileName: params.profileName ?? null,
          optInStatus: 'opted_in',
          tags: [],
          lastSeenAt: params.lastSeenAt,
          blockedAt: null,
          notes: null,
          createdAt: now,
          updatedAt: now,
        };
    this.contacts.set(`${params.tenantId}:${contactId}`, record);
    return record;
  }

  async listContacts(
    tenantId: string,
    query: { page: number; limit: number; search?: string; optInStatus?: string },
  ): Promise<PaginatedResult<ContactRecord>> {
    const searchLower = (query.search || '').trim().toLowerCase();
    const items = Array.from(this.contacts.values())
      .filter((c) => {
        if (c.tenantId !== tenantId) return false;
        if (query.optInStatus && query.optInStatus !== 'all' && c.optInStatus !== query.optInStatus) {
          return false;
        }
        if (searchLower) {
          const hay = `${c.displayName || ''} ${c.profileName || ''} ${c.phoneNumber}`.toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.lastSeenAt ?? b.updatedAt).localeCompare(a.lastSeenAt ?? a.updatedAt));
    const offset = (query.page - 1) * query.limit;
    return {
      items: items.slice(offset, offset + query.limit),
      pagination: {
        page: query.page,
        limit: query.limit,
        total: items.length,
        totalPages: Math.max(1, Math.ceil(items.length / query.limit)),
      },
    };
  }

  async getContactById(tenantId: string, contactId: string): Promise<ContactRecord | null> {
    return this.contacts.get(`${tenantId}:${contactId}`) ?? null;
  }

  async updateContact(
    tenantId: string,
    contactId: string,
    input: {
      displayName?: string | null;
      optInStatus?: ContactOptInStatus;
      blocked?: boolean;
      notes?: string | null;
      tags?: string[];
    },
  ): Promise<ContactRecord> {
    const existing = this.contacts.get(`${tenantId}:${contactId}`);
    if (!existing) throw new NotFoundError('Contact not found');
    const now = new Date().toISOString();
    const updated: ContactRecord = {
      ...existing,
      displayName: input.displayName !== undefined ? input.displayName : existing.displayName,
      optInStatus: input.optInStatus !== undefined ? input.optInStatus : existing.optInStatus,
      tags:
        input.tags !== undefined
          ? Array.from(new Set(input.tags.map((t) => t.trim()).filter(Boolean))).slice(0, 20)
          : existing.tags ?? [],
      blockedAt:
        input.blocked !== undefined ? (input.blocked ? existing.blockedAt ?? now : null) : existing.blockedAt,
      notes: input.notes !== undefined ? input.notes : existing.notes,
      updatedAt: now,
    };
    this.contacts.set(`${tenantId}:${contactId}`, updated);
    return updated;
  }

  async findOrCreateWhatsAppConversation(params: {
    tenantId: string;
    whatsappPhoneNumberId: string;
    contactPhoneNumber: string;
    contactId: string | null;
    botId: string | null;
    isInboundCustomerMessage?: boolean;
    lastInboundMessageAt?: string | null;
    serviceWindowExpiresAt?: string | null;
  }): Promise<ConversationRecord> {
    const convId = `cnv_${crypto
      .createHash('sha256')
      .update([params.tenantId, params.whatsappPhoneNumberId, params.contactPhoneNumber].join(':'))
      .digest('hex')
      .slice(0, 16)}`;
    const key = `${params.tenantId}:${convId}`;
    const existing = this.conversations.get(key);
    const now = new Date().toISOString();

    if (existing) {
      const updated: ConversationRecord = {
        ...existing,
        botId: params.botId ?? existing.botId,
        contactId: params.contactId ?? existing.contactId,
        status: params.isInboundCustomerMessage && existing.status === 'closed' ? 'open' : existing.status,
        lastInboundMessageAt: params.isInboundCustomerMessage
          ? (params.lastInboundMessageAt ?? now)
          : existing.lastInboundMessageAt,
        serviceWindowExpiresAt: params.isInboundCustomerMessage
          ? (params.serviceWindowExpiresAt ?? existing.serviceWindowExpiresAt)
          : existing.serviceWindowExpiresAt,
        updatedAt: now,
      };
      this.conversations.set(key, updated);
      return this.hydrateConversationInMemory(updated);
    }

    const created: ConversationRecord = {
      id: convId,
      tenantId: params.tenantId,
      botId: params.botId,
      whatsappPhoneNumberId: params.whatsappPhoneNumberId,
      contactId: params.contactId,
      contactPhoneNumber: params.contactPhoneNumber,
      status: 'open',
      handlingMode: 'AI_ACTIVE',
      unreadCount: 0,
      lastInboundMessageAt: params.isInboundCustomerMessage
        ? (params.lastInboundMessageAt ?? now)
        : null,
      serviceWindowExpiresAt: params.isInboundCustomerMessage
        ? (params.serviceWindowExpiresAt ?? null)
        : null,
      lastMessagePreview: null,
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now,
    };
    this.conversations.set(key, created);
    return this.hydrateConversationInMemory(created);
  }

  private async hydrateConversationInMemory(c: ConversationRecord): Promise<ConversationRecord> {
    const contact = c.contactId ? this.contacts.get(`${c.tenantId}:${c.contactId}`) ?? null : null;
    const bot = c.botId ? this.aiBots.get(`${c.tenantId}:${c.botId}`) ?? null : null;
    const phones = await this.listTenantWhatsAppPhoneNumbers(c.tenantId);
    const phone = phones.find(
      (p) => p.id === c.whatsappPhoneNumberId || p.phoneNumberId === c.whatsappPhoneNumberId,
    );
    return {
      ...c,
      contactName: contact?.displayName ?? contact?.profileName ?? c.contactName ?? null,
      botName: bot?.name ?? c.botName ?? null,
      displayPhoneNumber: phone?.displayPhoneNumber ?? c.displayPhoneNumber ?? null,
    };
  }

  async listConversations(
    tenantId: string,
    query: {
      page: number;
      limit: number;
      status?: string;
      handlingMode?: string;
      unreadOnly?: boolean;
      search?: string;
    },
  ): Promise<PaginatedResult<ConversationRecord>> {
    const searchLower = (query.search || '').trim().toLowerCase();
    const all: ConversationRecord[] = [];
    for (const c of this.conversations.values()) {
      if (c.tenantId !== tenantId) continue;
      if (query.status && query.status !== 'all' && c.status !== query.status) continue;
      if (query.handlingMode && query.handlingMode !== 'all' && c.handlingMode !== query.handlingMode) {
        continue;
      }
      if (query.unreadOnly && c.unreadCount <= 0) continue;
      const hydrated = await this.hydrateConversationInMemory(c);
      if (searchLower) {
        const hay = `${hydrated.contactName || ''} ${hydrated.contactPhoneNumber} ${hydrated.lastMessagePreview || ''}`.toLowerCase();
        if (!hay.includes(searchLower)) continue;
      }
      all.push(hydrated);
    }
    all.sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
    const offset = (query.page - 1) * query.limit;
    return {
      items: all.slice(offset, offset + query.limit),
      pagination: {
        page: query.page,
        limit: query.limit,
        total: all.length,
        totalPages: Math.max(1, Math.ceil(all.length / query.limit)),
      },
    };
  }

  async getConversationById(
    tenantId: string,
    conversationId: string,
  ): Promise<ConversationRecord | null> {
    const conv = this.conversations.get(`${tenantId}:${conversationId}`);
    return conv ? this.hydrateConversationInMemory(conv) : null;
  }

  async updateConversation(
    tenantId: string,
    conversationId: string,
    input: {
      status?: ConversationStatus;
      handlingMode?: ConversationHandlingMode;
      unreadCount?: number;
      botId?: string | null;
    },
  ): Promise<ConversationRecord> {
    const key = `${tenantId}:${conversationId}`;
    const existing = this.conversations.get(key);
    if (!existing) throw new NotFoundError('Conversation not found');
    const updated: ConversationRecord = {
      ...existing,
      status: input.status !== undefined ? input.status : existing.status,
      handlingMode: input.handlingMode !== undefined ? input.handlingMode : existing.handlingMode,
      unreadCount: input.unreadCount !== undefined ? input.unreadCount : existing.unreadCount,
      botId: input.botId !== undefined ? input.botId : existing.botId,
      updatedAt: new Date().toISOString(),
    };
    this.conversations.set(key, updated);
    return this.hydrateConversationInMemory(updated);
  }

  async findConversationMessageByMetaId(
    tenantId: string,
    metaMessageId: string,
  ): Promise<ConversationMessageRecord | null> {
    for (const [key, list] of this.conversationMessages.entries()) {
      if (!key.startsWith(`${tenantId}:`)) continue;
      const found = list.find((m) => m.metaMessageId === metaMessageId);
      if (found) return found;
    }
    return null;
  }

  async updateMessageDeliveryStatus(params: {
    tenantId: string;
    metaMessageId: string;
    status: DeliveryStatus;
    timestampIso: string;
    failureCode?: string | null;
    errorMessage?: string | null;
  }): Promise<ConversationMessageRecord | null> {
    const rank: Record<DeliveryStatus, number> = {
      PENDING: 1,
      SENT: 2,
      DELIVERED: 3,
      READ: 4,
      FAILED: 0,
    };

    for (const [key, list] of this.conversationMessages.entries()) {
      if (!key.startsWith(`${params.tenantId}:`)) continue;
      const idx = list.findIndex((m) => m.metaMessageId === params.metaMessageId);
      if (idx === -1) continue;

      const existing = list[idx];
      const currentStatus = existing.deliveryStatus ?? 'PENDING';

      let nextStatus = currentStatus;
      if (params.status === 'FAILED') {
        if (currentStatus !== 'DELIVERED' && currentStatus !== 'READ') {
          nextStatus = 'FAILED';
        }
      } else if (rank[params.status] >= rank[currentStatus]) {
        nextStatus = params.status;
      }

      const updated: ConversationMessageRecord = {
        ...existing,
        deliveryStatus: nextStatus,
        sentAt:
          params.status === 'SENT' ||
          params.status === 'DELIVERED' ||
          params.status === 'READ'
            ? (existing.sentAt ?? params.timestampIso)
            : existing.sentAt,
        deliveredAt:
          params.status === 'DELIVERED' || params.status === 'READ'
            ? (existing.deliveredAt ?? params.timestampIso)
            : existing.deliveredAt,
        readAt: params.status === 'READ' ? (existing.readAt ?? params.timestampIso) : existing.readAt,
        failedAt: nextStatus === 'FAILED' ? (existing.failedAt ?? params.timestampIso) : existing.failedAt,
        failureCode:
          nextStatus === 'FAILED'
            ? (params.failureCode ?? params.errorMessage?.slice(0, 64) ?? existing.failureCode)
            : existing.failureCode,
      };
      list[idx] = updated;
      this.conversationMessages.set(key, list);
      return updated;
    }

    return null;
  }

  async finalizeOutboundMessageDispatch(params: {
    tenantId: string;
    messageId: string;
    status: 'SENT' | 'FAILED';
    metaMessageId?: string | null;
    timestampIso: string;
    failureCode?: string | null;
  }): Promise<ConversationMessageRecord | null> {
    for (const [key, list] of this.conversationMessages.entries()) {
      if (!key.startsWith(`${params.tenantId}:`)) continue;
      const idx = list.findIndex((m) => m.id === params.messageId);
      if (idx === -1) continue;
      const existing = list[idx];
      const updated: ConversationMessageRecord = {
        ...existing,
        metaMessageId: params.metaMessageId ?? existing.metaMessageId,
        deliveryStatus: params.status,
        sentAt: params.status === 'SENT' ? (existing.sentAt ?? params.timestampIso) : existing.sentAt,
        failedAt: params.status === 'FAILED' ? params.timestampIso : existing.failedAt,
        failureCode: params.status === 'FAILED' ? (params.failureCode ?? null) : existing.failureCode,
      };
      list[idx] = updated;
      this.conversationMessages.set(key, list);
      return updated;
    }
    return null;
  }

  async createOrGetMessageProcessingJob(input: {
    tenantId: string;
    whatsappAccountId: string;
    whatsappPhoneNumberId: string;
    webhookEventId: string;
    metaMessageId: string;
  }): Promise<{ job: MessageProcessingJobRecord; duplicate: boolean }> {
    const jobId = `job_${crypto
      .createHash('sha256')
      .update(`${input.tenantId}:${input.metaMessageId}`)
      .digest('hex')
      .slice(0, 16)}`;
    const existing = this.processingJobs.get(`${input.tenantId}:${jobId}`);
    if (existing) return { job: existing, duplicate: true };
    const now = new Date().toISOString();
    const record: MessageProcessingJobRecord = {
      id: jobId,
      tenantId: input.tenantId,
      whatsappAccountId: input.whatsappAccountId,
      whatsappPhoneNumberId: input.whatsappPhoneNumberId,
      webhookEventId: input.webhookEventId,
      metaMessageId: input.metaMessageId,
      conversationId: null,
      contactId: null,
      status: 'RECEIVED',
      attempts: 0,
      errorCode: null,
      errorMessage: null,
      startedAt: null,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.processingJobs.set(`${input.tenantId}:${jobId}`, record);
    return { job: record, duplicate: false };
  }

  async updateMessageProcessingJob(
    tenantId: string,
    jobId: string,
    patch: {
      status?: MessageProcessingJobStatus;
      conversationId?: string | null;
      contactId?: string | null;
      attempts?: number;
      errorCode?: string | null;
      errorMessage?: string | null;
      startedAt?: string | null;
      completedAt?: string | null;
    },
  ): Promise<MessageProcessingJobRecord> {
    const key = `${tenantId}:${jobId}`;
    const existing = this.processingJobs.get(key);
    if (!existing) throw new NotFoundError('Message processing job not found');
    const updated: MessageProcessingJobRecord = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.processingJobs.set(key, updated);
    return updated;
  }

  async listMessageProcessingJobs(
    tenantId: string,
    limit: number,
  ): Promise<MessageProcessingJobRecord[]> {
    return Array.from(this.processingJobs.values())
      .filter((j) => j.tenantId === tenantId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, Math.max(1, limit));
  }

  async recordOutboundMessageAttempt(input: {
    tenantId: string;
    conversationId: string;
    messageId: string;
    attemptNumber: number;
    status: 'PENDING' | 'SENT' | 'FAILED';
    metaMessageId?: string | null;
    errorCode?: string | null;
    errorMessage?: string | null;
  }) {
    const record = {
      id: `att_${crypto.randomBytes(8).toString('hex')}`,
      tenantId: input.tenantId,
      conversationId: input.conversationId,
      messageId: input.messageId,
      attemptNumber: input.attemptNumber,
      status: input.status,
      metaMessageId: input.metaMessageId ?? null,
      errorCode: input.errorCode ?? null,
      errorMessage: input.errorMessage ?? null,
      createdAt: new Date().toISOString(),
    };
    this.outboundAttempts.push(record);
    return record;
  }

  async listOutboundMessageAttempts(tenantId: string, messageId: string) {
    return this.outboundAttempts.filter(
      (a) => a.tenantId === tenantId && a.messageId === messageId,
    );
  }

  async getMessagingUsageSummary(tenantId: string): Promise<MessagingUsageSummary> {
    const allMsgs: ConversationMessageRecord[] = [];
    for (const [key, list] of this.conversationMessages.entries()) {
      if (key.startsWith(`${tenantId}:`)) allMsgs.push(...list);
    }
    const convs = Array.from(this.conversations.values()).filter((c) => c.tenantId === tenantId);
    const nowMs = Date.now();
    const outbound = allMsgs.filter((m) => m.direction === 'outbound');
    const inbound = allMsgs.filter((m) => m.direction === 'inbound');

    return {
      tenantId,
      messagesSent: outbound.filter((m) => m.deliveryStatus !== 'FAILED').length,
      messagesReceived: inbound.length,
      aiRepliesSent: outbound.filter((m) => m.provider !== null).length,
      manualRepliesSent: outbound.filter((m) => m.provider === null).length,
      deliveredCount: outbound.filter(
        (m) => m.deliveryStatus === 'DELIVERED' || m.deliveryStatus === 'READ',
      ).length,
      readCount: outbound.filter((m) => m.deliveryStatus === 'READ').length,
      failedCount: outbound.filter((m) => m.deliveryStatus === 'FAILED').length,
      openConversations: convs.filter((c) => c.status === 'open').length,
      activeWindowConversations: convs.filter(
        (c) => c.serviceWindowExpiresAt && new Date(c.serviceWindowExpiresAt).getTime() > nowMs,
      ).length,
    };
  }
}

const testVerifyIdToken = async (token: string): Promise<VerifiedToken> => {
  if (token === 'token-user-a-unverified') {
    return {
      uid: 'user_a',
      email: 'alice@example.com',
      email_verified: false,
    } as VerifiedToken;
  }
  if (token === 'token-user-a') {
    return {
      uid: 'user_a',
      email: 'alice@example.com',
      email_verified: true,
    } as VerifiedToken;
  }
  if (token === 'token-user-b') {
    return {
      uid: 'user_b',
      email: 'bob@example.com',
      email_verified: true,
    } as VerifiedToken;
  }
  if (token === 'token-agent-a') {
    return {
      uid: 'agent_a',
      email: 'agent@example.com',
      email_verified: true,
    } as VerifiedToken;
  }
  throw new Error('Invalid Firebase token');
};

function createTestHarness(
  metaConfigured = true,
  options?: {
    aiConfigured?: boolean;
    aiAdapters?: Partial<Record<AIProviderId, AIProviderAdapter>>;
  },
) {
  const store = new InMemoryTestStore();
  const aiConfigured = options?.aiConfigured ?? false;
  const envConfig = validateEnv({
    NODE_ENV: 'test',
    META_APP_ID: metaConfigured ? 'meta_app_12345' : '',
    META_APP_SECRET: metaConfigured ? 'super-secret-value-do-not-leak' : '',
    META_CONFIG_ID: metaConfigured ? 'meta_cfg_98765' : '',
    META_GRAPH_API_VERSION: 'v21.0',
    META_WEBHOOK_VERIFY_TOKEN: metaConfigured ? 'verify-token-secret-123' : '',
    META_WEBHOOK_APP_SECRET: metaConfigured ? 'webhook-hmac-secret-xyz' : '',
    CREDENTIAL_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    CORS_ORIGINS: 'http://localhost:3000',
    GEMINI_API_KEY: aiConfigured ? 'AIzaMockGeminiKeySecretValue9988' : '',
    OPENAI_API_KEY: aiConfigured ? 'sk-mockOpenAISecretKeyValue9988' : '',
    ANTHROPIC_API_KEY: '',
    OPENROUTER_API_KEY: '',
  });

  const app = createApiApp({
    envConfig,
    store,
    verifyIdToken: testVerifyIdToken,
    aiAdapters: options?.aiAdapters,
  });
  return { app, store, envConfig };
}

function signMetaWebhookPayload(payload: unknown, secret: string): string {
  const raw = JSON.stringify(payload);
  const digest = crypto.createHmac('sha256', secret).update(raw, 'utf8').digest('hex');
  return `sha256=${digest}`;
}

describe('Phase 1 & Phase 2 Multi-Tenant SaaS API', () => {
  it('GET /api/v1/health and /api/v1/config/status return safe responses with no secret leaks', async () => {
    const { app } = createTestHarness();

    const health = await request(app).get('/api/v1/health');
    expect(health.status).toBe(200);
    expect(health.body.data.status).toBe('ok');
    expect(health.headers['x-request-id']).toBeTruthy();

    const config = await request(app).get('/api/v1/config/status');
    expect(config.status).toBe(200);
    expect(config.body.data.encryptionReady).toBe(true);
    expect(config.body.data.meta.onboardingReady).toBe(true);
    expect(config.body.data.meta.webhookReady).toBe(true);
    expect(JSON.stringify(config.body)).not.toContain('super-secret-value-do-not-leak');
    expect(JSON.stringify(config.body)).not.toContain('webhook-hmac-secret-xyz');
    expect(JSON.stringify(config.body)).not.toContain('verify-token-secret-123');
    expect(JSON.stringify(config.body)).not.toContain('0123456789abcdef');
  });

  it('Rejects unauthenticated access to protected auth and dashboard routes with 401', async () => {
    const { app } = createTestHarness();

    for (const path of [
      '/api/v1/users/me',
      '/api/v1/tenants/current',
      '/api/v1/tenants/current/members',
      '/api/v1/dashboard/overview',
      '/api/v1/dashboard/activity',
      '/api/v1/whatsapp/accounts',
      '/api/v1/whatsapp/embedded-signup/config',
    ]) {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    }

    const forged = await request(app)
      .get('/api/v1/dashboard/overview')
      .set('Authorization', 'Bearer forged-token');
    expect(forged.status).toBe(401);
  });

  it('Handles idempotent registration, tenant creation, and emailVerified sync', async () => {
    const { app, store } = createTestHarness();

    const first = await request(app)
      .post('/api/v1/users/bootstrap')
      .set('Authorization', 'Bearer token-user-a-unverified')
      .send({ fullName: 'Alice Owner', businessName: 'Alpha Corp' });

    expect(first.status).toBe(201);
    expect(first.body.data.created).toBe(true);
    expect(first.body.data.user.emailVerified).toBe(false);
    expect(first.body.data.tenant.subscriptionPlan).toBe('free');
    expect(first.body.data.membership.role).toBe('owner');
    expect(store.tenantCreationCount).toBe(1);

    const retry = await request(app)
      .post('/api/v1/users/bootstrap')
      .set('Authorization', 'Bearer token-user-a')
      .send({ fullName: 'Alice Owner', businessName: 'Alpha Corp' });

    expect(retry.status).toBe(200);
    expect(retry.body.data.created).toBe(false);
    expect(retry.body.data.user.emailVerified).toBe(true);
    expect(store.tenantCreationCount).toBe(1);
  });

  it('Supports profile updates, notification preferences, and blocks mass-assignment', async () => {
    const { app } = createTestHarness();

    await request(app)
      .post('/api/v1/users/bootstrap')
      .set('Authorization', 'Bearer token-user-a')
      .send({ fullName: 'Alice Owner', businessName: 'Alpha Corp' })
      .expect(201);

    const profileRes = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        fullName: 'Alice Updated',
        avatarUrl: 'https://example.com/alice.png',
        role: 'superadmin',
        email: 'hijacked@example.com',
      });

    expect(profileRes.status).toBe(200);
    expect(profileRes.body.data.user.fullName).toBe('Alice Updated');
    expect(profileRes.body.data.user.role).toBe('owner');
    expect(profileRes.body.data.user.email).toBe('alice@example.com');

    const notifRes = await request(app)
      .patch('/api/v1/users/me/notifications')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        emailNotifications: true,
        whatsappNotifications: false,
        automationAlerts: true,
        billingAlerts: false,
      });

    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data.whatsappNotifications).toBe(false);
    expect(notifRes.body.data.billingAlerts).toBe(false);
  });

  it('Enforces tenant isolation and RBAC role authorization on business settings and dashboard', async () => {
    const { app, store } = createTestHarness();

    await request(app)
      .post('/api/v1/users/bootstrap')
      .set('Authorization', 'Bearer token-user-a')
      .send({ fullName: 'Alice Owner', businessName: 'Alpha Corp' })
      .expect(201);

    await request(app)
      .post('/api/v1/users/bootstrap')
      .set('Authorization', 'Bearer token-user-b')
      .send({ fullName: 'Bob Owner', businessName: 'Beta Corp' })
      .expect(201);

    const now = new Date().toISOString();
    store.users.set('agent_a', {
      id: 'agent_a',
      firebaseUid: 'agent_a',
      email: 'agent@example.com',
      emailVerified: true,
      fullName: 'Agent User',
      avatarUrl: null,
      role: 'agent',
      status: 'active',
      defaultTenantId: 'ten_user_a',
      lastLoginAt: now,
      profileUpdatedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    store.memberships.set('ten_user_a:agent_a', {
      id: 'agent_a',
      tenantId: 'ten_user_a',
      userId: 'agent_a',
      role: 'agent',
      email: 'agent@example.com',
      fullName: 'Agent User',
      invitationStatus: 'active',
      joinedAt: now,
      createdAt: now,
    });

    const agentOverview = await request(app)
      .get('/api/v1/dashboard/overview')
      .set('Authorization', 'Bearer token-agent-a');
    expect(agentOverview.status).toBe(200);
    expect(agentOverview.body.data.whatsappAccounts).toBe(0);
    expect(agentOverview.body.data.memberCount).toBe(2);

    const agentPatch = await request(app)
      .patch('/api/v1/tenants/current')
      .set('Authorization', 'Bearer token-agent-a')
      .send({ name: 'Hijacked Workspace' });
    expect(agentPatch.status).toBe(403);
    expect(agentPatch.body.error.code).toBe('INSUFFICIENT_ROLE');

    const ownerPatch = await request(app)
      .patch('/api/v1/tenants/current')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        name: 'Alpha Logistics',
        businessName: 'Alpha Logistics Inc.',
        businessEmail: 'ops@alpha.com',
        website: 'https://alpha.com',
        country: 'United States',
        timezone: 'America/New_York',
      });
    expect(ownerPatch.status).toBe(200);
    expect(ownerPatch.body.data.tenant.businessEmail).toBe('ops@alpha.com');

    const activityRes = await request(app)
      .get('/api/v1/dashboard/activity?page=1&limit=1')
      .set('Authorization', 'Bearer token-user-a');
    expect(activityRes.status).toBe(200);
    expect(activityRes.body.data.items).toHaveLength(1);
    expect(activityRes.body.data.pagination.total).toBeGreaterThanOrEqual(2);

    for (const path of [
      '/api/v1/dashboard/overview',
      '/api/v1/dashboard/activity',
      '/api/v1/tenants/current/members',
      '/api/v1/whatsapp/accounts',
    ]) {
      const crossTenant = await request(app)
        .get(path)
        .set('Authorization', 'Bearer token-user-a')
        .set('X-Tenant-Id', 'ten_user_b');
      expect(crossTenant.status).toBe(403);
      expect(crossTenant.body.error.code).toBe('TENANT_ACCESS_DENIED');
    }
  });

  it('Validates environment config, Meta keys, AES-256-GCM encryption, and log redaction', async () => {
    const { app } = createTestHarness();

    expect(() => validateEnv({ PORT: 'invalid' })).toThrow(/Invalid environment configuration/);
    const meta = validateMetaConfiguration(validateEnv({ META_APP_ID: '123' }));
    expect(meta.configured).toBe(false);
    expect(meta.missingKeys).toContain('META_APP_SECRET');

    const key = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const encrypted = encryptCredential('EAABtestMetaSecretToken123456789', key);
    expect(decryptCredential(encrypted, key)).toBe('EAABtestMetaSecretToken123456789');

    // Verify logger redaction strips PINs, codes, secrets, and EAA... token strings
    const redacted = redactForLog({
      pin: '123456',
      twoStepPin: '654321',
      access_token: 'EAABtestMetaSecretToken123456789',
      client_secret: 'meta-secret-abc',
      verifyToken: 'verify-secret',
      message: 'Graph error using Bearer EAABtestMetaSecretToken123456789 for request',
    }) as Record<string, unknown>;
    expect(redacted.pin).toBe('[REDACTED]');
    expect(redacted.twoStepPin).toBe('[REDACTED]');
    expect(redacted.access_token).toBe('[REDACTED]');
    expect(redacted.client_secret).toBe('[REDACTED]');
    expect(redacted.verifyToken).toBe('[REDACTED]');
    expect(String(redacted.message)).not.toContain('EAABtestMetaSecretToken123456789');

    const badPayload = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', 'Bearer token-user-a')
      .send({ fullName: '' });
    expect(badPayload.status).toBe(400);
    expect(badPayload.body.error.code).toBe('VALIDATION_ERROR');

    const notFound = await request(app).get('/api/v1/does-not-exist');
    expect(notFound.status).toBe(404);
  });
});

describe('Phase 3 Meta WhatsApp Embedded Signup v4 & Webhooks', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function seedTenantsAndAgent(store: InMemoryTestStore, app: ReturnType<typeof createApiApp>) {
    await request(app)
      .post('/api/v1/users/bootstrap')
      .set('Authorization', 'Bearer token-user-a')
      .send({ fullName: 'Alice Owner', businessName: 'Alpha Corp' })
      .expect(201);

    await request(app)
      .post('/api/v1/users/bootstrap')
      .set('Authorization', 'Bearer token-user-b')
      .send({ fullName: 'Bob Owner', businessName: 'Beta Corp' })
      .expect(201);

    const now = new Date().toISOString();
    store.users.set('agent_a', {
      id: 'agent_a',
      firebaseUid: 'agent_a',
      email: 'agent@example.com',
      emailVerified: true,
      fullName: 'Agent User',
      avatarUrl: null,
      role: 'agent',
      status: 'active',
      defaultTenantId: 'ten_user_a',
      lastLoginAt: now,
      profileUpdatedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    store.memberships.set('ten_user_a:agent_a', {
      id: 'agent_a',
      tenantId: 'ten_user_a',
      userId: 'agent_a',
      role: 'agent',
      email: 'agent@example.com',
      fullName: 'Agent User',
      invitationStatus: 'active',
      joinedAt: now,
      createdAt: now,
    });
  }

  function stubMetaGraphSuccess(options?: { pinRequired?: boolean; tokenExpiredOnValidate?: boolean }) {
    const pinRequired = options?.pinRequired ?? false;
    let validateCalled = false;

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/oauth/access_token')) {
        return new Response(
          JSON.stringify({
            access_token: 'EAABmockTenantWhatsAppToken99887766',
            token_type: 'bearer',
            expires_in: 5184000,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/waba_alpha_1/phone_numbers')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 'phone_alpha_1',
                display_phone_number: '+1 555-010-2000',
                verified_name: 'Alpha Support',
                quality_rating: 'GREEN',
                code_verification_status: 'VERIFIED',
                status: pinRequired ? 'PENDING' : 'CONNECTED',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/waba_alpha_1/subscribed_apps') && init?.method === 'POST') {
        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('/waba_alpha_1')) {
        if (options?.tokenExpiredOnValidate && validateCalled) {
          return new Response(
            JSON.stringify({
              error: {
                message: 'Error validating access token: Session has expired',
                type: 'OAuthException',
                code: 190,
              },
            }),
            { status: 401, headers: { 'Content-Type': 'application/json' } },
          );
        }
        validateCalled = true;
        return new Response(
          JSON.stringify({
            id: 'waba_alpha_1',
            name: 'Alpha Official WABA',
            owner_business_info: { id: 'biz_alpha_99', name: 'Alpha Corp' },
            account_review_status: 'APPROVED',
            business_verification_status: 'verified',
            subscribed_apps: { data: [] },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/phone_alpha_1/register') && init?.method === 'POST') {
        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ error: { message: 'Unexpected URL in test' } }), {
        status: 404,
      });
    });

    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('Enforces RBAC, Not-Configured guardrail, and exposes only non-secret Embedded Signup config', async () => {
    const unconfigured = createTestHarness(false);
    await seedTenantsAndAgent(unconfigured.store, unconfigured.app);

    const cfgRes = await request(unconfigured.app)
      .get('/api/v1/whatsapp/embedded-signup/config')
      .set('Authorization', 'Bearer token-user-a');
    expect(cfgRes.status).toBe(200);
    expect(cfgRes.body.data.onboardingReady).toBe(false);
    expect(cfgRes.body.data.missingKeys).toContain('META_APP_ID');

    const blockedStart = await request(unconfigured.app)
      .post('/api/v1/whatsapp/embedded-signup/session')
      .set('Authorization', 'Bearer token-user-a')
      .send({});
    expect(blockedStart.status).toBe(503);
    expect(blockedStart.body.error.code).toBe('META_NOT_CONFIGURED');

    const configured = createTestHarness(true);
    await seedTenantsAndAgent(configured.store, configured.app);

    const publicCfg = await request(configured.app)
      .get('/api/v1/whatsapp/embedded-signup/config')
      .set('Authorization', 'Bearer token-user-a');
    expect(publicCfg.status).toBe(200);
    expect(publicCfg.body.data.appId).toBe('meta_app_12345');
    expect(publicCfg.body.data.configId).toBe('meta_cfg_98765');
    expect(publicCfg.body.data.embeddedSignupVersion).toBe('v4');
    expect(JSON.stringify(publicCfg.body)).not.toContain('super-secret-value-do-not-leak');

    const agentSessionAttempt = await request(configured.app)
      .post('/api/v1/whatsapp/embedded-signup/session')
      .set('Authorization', 'Bearer token-agent-a')
      .send({});
    expect(agentSessionAttempt.status).toBe(403);
    expect(agentSessionAttempt.body.error.code).toBe('INSUFFICIENT_ROLE');
  });

  it('Completes Embedded Signup v4, encrypts credentials, enforces idempotency, and isolates tenants', async () => {
    const { app, store, envConfig } = createTestHarness(true);
    await seedTenantsAndAgent(store, app);
    const fetchMock = stubMetaGraphSuccess({ pinRequired: false });

    const sessionRes = await request(app)
      .post('/api/v1/whatsapp/embedded-signup/session')
      .set('Authorization', 'Bearer token-user-a')
      .send({ featureType: 'whatsapp_embedded_signup' });
    expect(sessionRes.status).toBe(201);
    const { session, state, csrfToken } = sessionRes.body.data;

    // Invalid state/CSRF rejected
    const badStateRes = await request(app)
      .post('/api/v1/whatsapp/embedded-signup/callback')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        sessionId: session.id,
        state: 'wrong-state-1234567890123456',
        csrfToken,
        outcome: 'finish',
        code: 'meta-auth-code-1234',
        wabaId: 'waba_alpha_1',
      });
    expect(badStateRes.status).toBe(400);
    expect(badStateRes.body.error.code).toBe('INVALID_OAUTH_STATE');

    // Start a fresh valid session and finish onboarding
    const sessionRes2 = await request(app)
      .post('/api/v1/whatsapp/embedded-signup/session')
      .set('Authorization', 'Bearer token-user-a')
      .send({});
    expect(sessionRes2.status).toBe(201);

    const completeRes = await request(app)
      .post('/api/v1/whatsapp/embedded-signup/callback')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        sessionId: sessionRes2.body.data.session.id,
        state: sessionRes2.body.data.state,
        csrfToken: sessionRes2.body.data.csrfToken,
        outcome: 'finish',
        code: 'meta-auth-code-valid',
        wabaId: 'waba_alpha_1',
        phoneNumberId: 'phone_alpha_1',
        businessPortfolioId: 'biz_alpha_99',
      });

    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.idempotent).toBe(false);
    expect(completeRes.body.data.account.wabaId).toBe('waba_alpha_1');
    expect(completeRes.body.data.account.status).toBe('connected');
    expect(completeRes.body.data.account.displayName).toBe('Alpha Official WABA');
    // Plaintext Meta token must NEVER appear in API response
    expect(JSON.stringify(completeRes.body)).not.toContain('EAABmockTenantWhatsAppToken99887766');

    const accountId = completeRes.body.data.account.id as string;

    // Credential stored encrypted with AES-256-GCM and decryptable only server-side
    const storedCred = await store.getEncryptedWhatsAppCredential('ten_user_a', accountId);
    expect(storedCred).toBeTruthy();
    expect(storedCred!.encryptionAlgorithm).toBe('aes-256-gcm');
    expect(storedCred!.encryptedAccessToken).not.toContain('EAABmockTenantWhatsAppToken99887766');
    const decrypted = decryptCredential(
      {
        ciphertext: storedCred!.encryptedAccessToken,
        iv: storedCred!.encryptionIv,
        authTag: storedCred!.encryptionAuthTag,
        algorithm: storedCred!.encryptionAlgorithm,
      },
      envConfig.CREDENTIAL_ENCRYPTION_KEY,
    );
    expect(decrypted).toBe('EAABmockTenantWhatsAppToken99887766');

    // Duplicate callback submission must be idempotent without calling Meta token exchange again
    const callsBeforeDuplicate = fetchMock.mock.calls.length;
    const duplicateRes = await request(app)
      .post('/api/v1/whatsapp/embedded-signup/callback')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        sessionId: sessionRes2.body.data.session.id,
        state: sessionRes2.body.data.state,
        csrfToken: sessionRes2.body.data.csrfToken,
        outcome: 'finish',
        code: 'meta-auth-code-valid',
        wabaId: 'waba_alpha_1',
      });
    expect(duplicateRes.status).toBe(200);
    expect(duplicateRes.body.data.idempotent).toBe(true);
    expect(fetchMock.mock.calls.length).toBe(callsBeforeDuplicate);

    // Tenant B cannot view, validate, register, or disconnect Tenant A's account
    const crossDetail = await request(app)
      .get(`/api/v1/whatsapp/accounts/${accountId}`)
      .set('Authorization', 'Bearer token-user-b');
    expect(crossDetail.status).toBe(404);

    const crossValidate = await request(app)
      .post(`/api/v1/whatsapp/accounts/${accountId}/validate`)
      .set('Authorization', 'Bearer token-user-b');
    expect(crossValidate.status).toBe(404);

    const crossDelete = await request(app)
      .delete(`/api/v1/whatsapp/accounts/${accountId}`)
      .set('Authorization', 'Bearer token-user-b');
    expect(crossDelete.status).toBe(404);
  });

  it('Handles expired sessions, invalid Meta authorization codes, and user cancellation', async () => {
    const { app, store } = createTestHarness(true);
    await seedTenantsAndAgent(store, app);

    // 1. User cancellation
    const cancelSession = await request(app)
      .post('/api/v1/whatsapp/embedded-signup/session')
      .set('Authorization', 'Bearer token-user-a')
      .send({});
    const cancelRes = await request(app)
      .post('/api/v1/whatsapp/embedded-signup/callback')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        sessionId: cancelSession.body.data.session.id,
        state: cancelSession.body.data.state,
        csrfToken: cancelSession.body.data.csrfToken,
        outcome: 'cancel',
        currentStep: 'PHONE_VERIFICATION',
      });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.session.status).toBe('cancelled');
    expect(cancelRes.body.data.account).toBeNull();

    // 2. Expired onboarding session
    const expSession = await request(app)
      .post('/api/v1/whatsapp/embedded-signup/session')
      .set('Authorization', 'Bearer token-user-a')
      .send({});
    const storedExp = store.onboardingSessions.get(
      `ten_user_a:${expSession.body.data.session.id}`,
    )!;
    storedExp.expiresAt = new Date(Date.now() - 60_000).toISOString();

    const expCallback = await request(app)
      .post('/api/v1/whatsapp/embedded-signup/callback')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        sessionId: expSession.body.data.session.id,
        state: expSession.body.data.state,
        csrfToken: expSession.body.data.csrfToken,
        outcome: 'finish',
        code: 'late-code-1234',
        wabaId: 'waba_alpha_1',
      });
    expect(expCallback.status).toBe(410);
    expect(expCallback.body.error.code).toBe('ONBOARDING_SESSION_EXPIRED');

    // 3. Invalid / expired Meta code OAuthException (100 / 36008)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(
          JSON.stringify({
            error: {
              message: 'Authorization code has expired',
              type: 'OAuthException',
              code: 100,
              error_subcode: 36008,
            },
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const badCodeSession = await request(app)
      .post('/api/v1/whatsapp/embedded-signup/session')
      .set('Authorization', 'Bearer token-user-a')
      .send({});
    const badCodeRes = await request(app)
      .post('/api/v1/whatsapp/embedded-signup/callback')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        sessionId: badCodeSession.body.data.session.id,
        state: badCodeSession.body.data.state,
        csrfToken: badCodeSession.body.data.csrfToken,
        outcome: 'finish',
        code: 'expired-meta-code',
        wabaId: 'waba_alpha_1',
      });
    expect(badCodeRes.status).toBe(400);
    expect(badCodeRes.body.error.code).toBe('META_CODE_INVALID_OR_EXPIRED');
  });

  it('Supports 6-digit PIN registration, expired token validation detection, and credential revocation on disconnect', async () => {
    const { app, store } = createTestHarness(true);
    await seedTenantsAndAgent(store, app);
    stubMetaGraphSuccess({ pinRequired: true, tokenExpiredOnValidate: true });

    const s = await request(app)
      .post('/api/v1/whatsapp/embedded-signup/session')
      .set('Authorization', 'Bearer token-user-a')
      .send({});

    const cb = await request(app)
      .post('/api/v1/whatsapp/embedded-signup/callback')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        sessionId: s.body.data.session.id,
        state: s.body.data.state,
        csrfToken: s.body.data.csrfToken,
        outcome: 'finish',
        code: 'valid-code-1234',
        wabaId: 'waba_alpha_1',
        phoneNumberId: 'phone_alpha_1',
      });
    expect(cb.status).toBe(200);
    expect(cb.body.data.account.status).toBe('action_required');
    const accountId = cb.body.data.account.id as string;

    // Invalid non-6-digit PIN rejected
    const badPin = await request(app)
      .post(`/api/v1/whatsapp/accounts/${accountId}/phone-numbers/phone_alpha_1/register`)
      .set('Authorization', 'Bearer token-user-a')
      .send({ pin: '12ab' });
    expect(badPin.status).toBe(400);

    // Valid 6-digit PIN registers phone and NEVER leaks PIN in response or activity logs
    const regRes = await request(app)
      .post(`/api/v1/whatsapp/accounts/${accountId}/phone-numbers/phone_alpha_1/register`)
      .set('Authorization', 'Bearer token-user-a')
      .send({ pin: '849201' });
    expect(regRes.status).toBe(200);
    expect(regRes.body.data.phoneNumber.registrationStatus).toBe('registered');
    expect(regRes.body.data.phoneNumber.pinRequired).toBe(false);
    expect(JSON.stringify(regRes.body)).not.toContain('849201');
    const acts = store.activity.get('ten_user_a') ?? [];
    expect(JSON.stringify(acts)).not.toContain('849201');

    // Validation detects expired token (Meta code 190 -> status: 'expired')
    const valRes = await request(app)
      .post(`/api/v1/whatsapp/accounts/${accountId}/validate`)
      .set('Authorization', 'Bearer token-user-a');
    expect(valRes.status).toBe(200);
    expect(valRes.body.data.valid).toBe(false);
    expect(valRes.body.data.account.status).toBe('expired');

    // Disconnection revokes credential cleanly
    const delRes = await request(app)
      .delete(`/api/v1/whatsapp/accounts/${accountId}`)
      .set('Authorization', 'Bearer token-user-a');
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.account.status).toBe('disconnected');
    const revokedCred = await store.getEncryptedWhatsAppCredential('ten_user_a', accountId);
    expect(revokedCred!.revokedAt).toBeTruthy();
    expect(revokedCred!.encryptedAccessToken).toBe('REVOKED');
  });

  it('Verifies Meta webhook challenge, rejects invalid signatures, deduplicates events, and isolates unmatched payloads', async () => {
    const { app, store, envConfig } = createTestHarness(true);
    await seedTenantsAndAgent(store, app);
    stubMetaGraphSuccess({ pinRequired: false });

    // Connect Tenant A to waba_alpha_1
    const s = await request(app)
      .post('/api/v1/whatsapp/embedded-signup/session')
      .set('Authorization', 'Bearer token-user-a')
      .send({});
    await request(app)
      .post('/api/v1/whatsapp/embedded-signup/callback')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        sessionId: s.body.data.session.id,
        state: s.body.data.state,
        csrfToken: s.body.data.csrfToken,
        outcome: 'finish',
        code: 'code-1234',
        wabaId: 'waba_alpha_1',
        phoneNumberId: 'phone_alpha_1',
      })
      .expect(200);

    // 1. GET webhook challenge valid vs invalid
    const invalidChallenge = await request(app).get(
      '/api/v1/webhooks/meta/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345',
    );
    expect(invalidChallenge.status).toBe(403);

    const validChallenge = await request(app).get(
      '/api/v1/webhooks/meta/whatsapp?hub.mode=subscribe&hub.verify_token=verify-token-secret-123&hub.challenge=challenge-ok-999',
    );
    expect(validChallenge.status).toBe(200);
    expect(validChallenge.text).toBe('challenge-ok-999');

    // 2. POST missing/invalid signature rejected
    const samplePayload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'waba_alpha_1',
          time: 1734480000,
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: 'phone_alpha_1' },
                messages: [{ id: 'wamid.HBgM12345', type: 'text' }],
              },
            },
          ],
        },
      ],
    };

    const missingSig = await request(app)
      .post('/api/v1/webhooks/meta/whatsapp')
      .send(samplePayload);
    expect(missingSig.status).toBe(401);
    expect(missingSig.body.error.code).toBe('INVALID_WEBHOOK_SIGNATURE');

    const forgedSig = await request(app)
      .post('/api/v1/webhooks/meta/whatsapp')
      .set('X-Hub-Signature-256', `sha256=${'a'.repeat(64)}`)
      .send(samplePayload);
    expect(forgedSig.status).toBe(401);

    // 3. Valid signature routes to Tenant A & deduplicates identical replay
    const validSig = signMetaWebhookPayload(samplePayload, envConfig.META_WEBHOOK_APP_SECRET);
    const firstIngest = await request(app)
      .post('/api/v1/webhooks/meta/whatsapp')
      .set('X-Hub-Signature-256', validSig)
      .send(samplePayload);
    expect(firstIngest.status).toBe(200);
    expect(firstIngest.body.data.processed).toBe(1);
    expect(firstIngest.body.data.duplicates).toBe(0);

    const replayIngest = await request(app)
      .post('/api/v1/webhooks/meta/whatsapp')
      .set('X-Hub-Signature-256', validSig)
      .send(samplePayload);
    expect(replayIngest.status).toBe(200);
    expect(replayIngest.body.data.processed).toBe(0);
    expect(replayIngest.body.data.duplicates).toBe(1);

    // 4. Unmatched WABA recorded safely without leaking to Tenant A or Tenant B
    const unmatchedPayload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'waba_unknown_999',
          time: 1734480001,
          changes: [
            {
              field: 'account_update',
              value: { event: 'ACCOUNT_REVIEW_UPDATE' },
            },
          ],
        },
      ],
    };
    const unmatchedSig = signMetaWebhookPayload(
      unmatchedPayload,
      envConfig.META_WEBHOOK_APP_SECRET,
    );
    const unmatchedRes = await request(app)
      .post('/api/v1/webhooks/meta/whatsapp')
      .set('X-Hub-Signature-256', unmatchedSig)
      .send(unmatchedPayload);
    expect(unmatchedRes.status).toBe(200);
    expect(unmatchedRes.body.data.unmatched).toBe(1);

    const tenantAEvents = await request(app)
      .get('/api/v1/whatsapp/webhook-events')
      .set('Authorization', 'Bearer token-user-a');
    expect(tenantAEvents.status).toBe(200);
    expect(tenantAEvents.body.data.items).toHaveLength(1);
    expect(tenantAEvents.body.data.items[0].eventCategory).toBe('incoming_messages');

    const tenantBEvents = await request(app)
      .get('/api/v1/whatsapp/webhook-events')
      .set('Authorization', 'Bearer token-user-b');
    expect(tenantBEvents.status).toBe(200);
    expect(tenantBEvents.body.data.items).toHaveLength(0);
  });
});

describe('Phase 4 Multi-Tenant AI Bot Management & AI Engine', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function seedTenantsPhonesAndAgent(
    store: InMemoryTestStore,
    app: ReturnType<typeof createApiApp>,
  ) {
    await request(app)
      .post('/api/v1/users/bootstrap')
      .set('Authorization', 'Bearer token-user-a')
      .send({ fullName: 'Alice Owner', businessName: 'Alpha Support Hub' })
      .expect(201);

    await request(app)
      .post('/api/v1/users/bootstrap')
      .set('Authorization', 'Bearer token-user-b')
      .send({ fullName: 'Bob Owner', businessName: 'Beta Commerce' })
      .expect(201);

    const now = new Date().toISOString();
    store.users.set('agent_a', {
      id: 'agent_a',
      firebaseUid: 'agent_a',
      email: 'agent@example.com',
      emailVerified: true,
      fullName: 'Agent User',
      avatarUrl: null,
      role: 'agent',
      status: 'active',
      defaultTenantId: 'ten_user_a',
      lastLoginAt: now,
      profileUpdatedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    store.memberships.set('ten_user_a:agent_a', {
      id: 'agent_a',
      tenantId: 'ten_user_a',
      userId: 'agent_a',
      role: 'agent',
      email: 'agent@example.com',
      fullName: 'Agent User',
      invitationStatus: 'active',
      joinedAt: now,
      createdAt: now,
    });

    await store.upsertWhatsAppConnection({
      tenantId: 'ten_user_a',
      wabaId: 'waba_alpha_connected',
      businessPortfolioId: 'biz_alpha_1',
      displayName: 'Alpha Connected WABA',
      status: 'connected',
      connectedAt: now,
      errorMessage: null,
      phoneNumbers: [
        {
          phoneNumberId: 'phone_alpha_connected',
          displayPhoneNumber: '+1 555-201-1000',
          verifiedName: 'Alpha Sales & Support',
          qualityRating: 'GREEN',
          codeVerificationStatus: 'VERIFIED',
          status: 'verified',
          registrationStatus: 'registered',
          pinRequired: false,
        },
      ],
      encryptedCredential: {
        encryptedAccessToken: 'enc_token_alpha',
        encryptionIv: 'iv_alpha',
        encryptionAuthTag: 'tag_alpha',
        encryptionAlgorithm: 'aes-256-gcm',
        encryptionKeyVersion: 'v1',
        tokenType: 'bearer',
        tokenExpiresAt: null,
      },
    });

    const disconnectedAccount = await store.upsertWhatsAppConnection({
      tenantId: 'ten_user_a',
      wabaId: 'waba_alpha_disconnected',
      businessPortfolioId: 'biz_alpha_2',
      displayName: 'Alpha Old WABA',
      status: 'connected',
      connectedAt: now,
      errorMessage: null,
      phoneNumbers: [
        {
          phoneNumberId: 'phone_alpha_disconnected',
          displayPhoneNumber: '+1 555-201-9999',
          verifiedName: 'Alpha Disconnected Line',
          qualityRating: 'YELLOW',
          codeVerificationStatus: 'VERIFIED',
          status: 'disconnected',
          registrationStatus: 'unregistered',
          pinRequired: false,
        },
      ],
      encryptedCredential: {
        encryptedAccessToken: 'enc_token_old',
        encryptionIv: 'iv_old',
        encryptionAuthTag: 'tag_old',
        encryptionAlgorithm: 'aes-256-gcm',
        encryptionKeyVersion: 'v1',
        tokenType: 'bearer',
        tokenExpiresAt: null,
      },
    });
    await store.disconnectWhatsAppAccount('ten_user_a', disconnectedAccount.id);

    await store.upsertWhatsAppConnection({
      tenantId: 'ten_user_b',
      wabaId: 'waba_beta_connected',
      businessPortfolioId: 'biz_beta_1',
      displayName: 'Beta Connected WABA',
      status: 'connected',
      connectedAt: now,
      errorMessage: null,
      phoneNumbers: [
        {
          phoneNumberId: 'phone_beta_connected',
          displayPhoneNumber: '+1 555-309-4444',
          verifiedName: 'Beta Concierge',
          qualityRating: 'GREEN',
          codeVerificationStatus: 'VERIFIED',
          status: 'verified',
          registrationStatus: 'registered',
          pinRequired: false,
        },
      ],
      encryptedCredential: {
        encryptedAccessToken: 'enc_token_beta',
        encryptionIv: 'iv_beta',
        encryptionAuthTag: 'tag_beta',
        encryptionAlgorithm: 'aes-256-gcm',
        encryptionKeyVersion: 'v1',
        tokenType: 'bearer',
        tokenExpiresAt: null,
      },
    });

    const alphaPhones = await store.listTenantWhatsAppPhoneNumbers('ten_user_a');
    const betaPhones = await store.listTenantWhatsAppPhoneNumbers('ten_user_b');
    return {
      alphaConnectedPhone: alphaPhones.find((p) => p.phoneNumberId === 'phone_alpha_connected')!,
      alphaDisconnectedPhone: alphaPhones.find((p) => p.phoneNumberId === 'phone_alpha_disconnected')!,
      betaConnectedPhone: betaPhones.find((p) => p.phoneNumberId === 'phone_beta_connected')!,
    };
  }

  it('Reports unconfigured AI providers honestly with empty models and never leaks API keys', async () => {
    const unconfigured = createTestHarness(true, { aiConfigured: false });
    await seedTenantsPhonesAndAgent(unconfigured.store, unconfigured.app);

    const providersRes = await request(unconfigured.app)
      .get('/api/v1/ai/providers')
      .set('Authorization', 'Bearer token-user-a');
    expect(providersRes.status).toBe(200);
    expect(providersRes.body.data.providers).toHaveLength(4);
    expect(providersRes.body.data.providers.every((p: { configured: boolean }) => !p.configured)).toBe(
      true,
    );

    const modelsEmpty = await request(unconfigured.app)
      .get('/api/v1/ai/models')
      .set('Authorization', 'Bearer token-user-a');
    expect(modelsEmpty.status).toBe(200);
    expect(modelsEmpty.body.data.models).toEqual([]);

    const configured = createTestHarness(true, { aiConfigured: true });
    await seedTenantsPhonesAndAgent(configured.store, configured.app);

    const configuredProviders = await request(configured.app)
      .get('/api/v1/ai/providers')
      .set('Authorization', 'Bearer token-user-a');
    expect(configuredProviders.status).toBe(200);
    const geminiSummary = configuredProviders.body.data.providers.find(
      (p: { id: string }) => p.id === 'gemini',
    );
    const anthropicSummary = configuredProviders.body.data.providers.find(
      (p: { id: string }) => p.id === 'anthropic',
    );
    expect(geminiSummary.configured).toBe(true);
    expect(anthropicSummary.configured).toBe(false);
    expect(JSON.stringify(configuredProviders.body)).not.toContain('AIzaMockGeminiKeySecretValue9988');
    expect(JSON.stringify(configuredProviders.body)).not.toContain('sk-mockOpenAISecretKeyValue9988');

    const geminiModels = await request(configured.app)
      .get('/api/v1/ai/models?provider=gemini')
      .set('Authorization', 'Bearer token-user-a');
    expect(geminiModels.status).toBe(200);
    expect(geminiModels.body.data.models.length).toBeGreaterThanOrEqual(2);
    expect(
      geminiModels.body.data.models.some((m: { modelId: string }) => m.modelId === 'gemini-4-hydrogen'),
    ).toBe(true);
  });

  it('Creates, updates, duplicates, archives AI bots, enforces RBAC, and preserves tenant isolation', async () => {
    const { app, store } = createTestHarness(true, { aiConfigured: true });
    const { alphaConnectedPhone, alphaDisconnectedPhone, betaConnectedPhone } =
      await seedTenantsPhonesAndAgent(store, app);

    // 1. Agent role cannot mutate bots
    const agentCreate = await request(app)
      .post('/api/v1/ai-bots')
      .set('Authorization', 'Bearer token-agent-a')
      .send({
        name: 'Unauthorized Agent Bot',
        botType: 'customer_support',
        provider: 'gemini',
        modelId: 'gemini-4-hydrogen',
        systemPrompt: 'You are a helpful WhatsApp customer support assistant.',
      });
    expect(agentCreate.status).toBe(403);
    expect(agentCreate.body.error.code).toBe('INSUFFICIENT_ROLE');

    // 2. System prompt shorter than 10 chars rejected
    const badPrompt = await request(app)
      .post('/api/v1/ai-bots')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        name: 'Short Prompt Bot',
        botType: 'customer_support',
        provider: 'gemini',
        modelId: 'gemini-4-hydrogen',
        systemPrompt: 'Hi',
      });
    expect(badPrompt.status).toBe(400);
    expect(badPrompt.body.error.code).toBe('VALIDATION_ERROR');

    // 3. Disconnected phone cannot be assigned at creation or via assignments endpoint
    const disconnectedCreate = await request(app)
      .post('/api/v1/ai-bots')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        name: 'Disconnected Phone Bot',
        botType: 'customer_support',
        whatsappPhoneNumberId: alphaDisconnectedPhone.id,
        provider: 'gemini',
        modelId: 'gemini-4-hydrogen',
        systemPrompt: 'You are a helpful WhatsApp assistant for Alpha.',
      });
    expect(disconnectedCreate.status).toBe(409);
    expect(disconnectedCreate.body.error.code).toBe('WHATSAPP_PHONE_DISCONNECTED');

    // 4. Tenant A cannot assign Tenant B's phone number
    const crossPhoneCreate = await request(app)
      .post('/api/v1/ai-bots')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        name: 'Cross Tenant Phone Bot',
        botType: 'customer_support',
        whatsappPhoneNumberId: betaConnectedPhone.id,
        provider: 'gemini',
        modelId: 'gemini-4-hydrogen',
        systemPrompt: 'You are a helpful WhatsApp assistant for Alpha.',
      });
    expect(crossPhoneCreate.status).toBe(404);
    expect(crossPhoneCreate.body.error.code).toBe('WHATSAPP_PHONE_NOT_FOUND');

    // 5. Valid bot creation starts in draft and persists identity, prompt, and settings
    const createRes = await request(app)
      .post('/api/v1/ai-bots')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        name: 'Alpha Concierge',
        description: 'Handles inbound product inquiries on WhatsApp.',
        botType: 'sales_assistant',
        whatsappPhoneNumberId: alphaConnectedPhone.id,
        provider: 'gemini',
        modelId: 'gemini-4-hydrogen',
        systemPrompt: 'You are the official Alpha Concierge assistant on WhatsApp.',
        language: 'English',
        personality: 'consultative',
        temperature: 0.4,
        maxOutputTokens: 900,
        welcomeMessage: 'Welcome to Alpha! How can we assist you today?',
        fallbackMessage: 'Let me hand this over to a human specialist.',
      });
    expect(createRes.status).toBe(201);
    const botId = createRes.body.data.bot.id as string;
    expect(createRes.body.data.bot.status).toBe('draft');
    expect(createRes.body.data.bot.assignedPhoneNumberId).toBe(alphaConnectedPhone.id);

    // 6. Update prompt & bot settings
    const patchRes = await request(app)
      .patch(`/api/v1/ai-bots/${botId}`)
      .set('Authorization', 'Bearer token-user-a')
      .send({
        systemPrompt:
          'You are Alpha Concierge v2. Always cite verified store hours (9 AM - 6 PM EST).',
        personality: 'friendly',
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.bot.personality).toBe('friendly');
    expect(patchRes.body.data.bot.systemPrompt).toContain('Alpha Concierge v2');

    const settingsRes = await request(app)
      .patch(`/api/v1/ai-bots/${botId}/settings`)
      .set('Authorization', 'Bearer token-user-a')
      .send({
        detectUserLanguage: true,
        conversationHistoryLimit: 12,
        maximumResponseLength: 600,
      });
    expect(settingsRes.status).toBe(200);
    expect(settingsRes.body.data.settings.detectUserLanguage).toBe(true);
    expect(settingsRes.body.data.settings.conversationHistoryLimit).toBe(12);

    // 7. Tenant B cannot access, edit, test, or archive Tenant A's bot
    expect(
      (
        await request(app)
          .get(`/api/v1/ai-bots/${botId}`)
          .set('Authorization', 'Bearer token-user-b')
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/v1/ai-bots/${botId}`)
          .set('Authorization', 'Bearer token-user-b')
          .send({ name: 'Hijacked Bot' })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(`/api/v1/ai-bots/${botId}/test`)
          .set('Authorization', 'Bearer token-user-b')
          .send({ message: 'Hello?' })
      ).status,
    ).toBe(404);

    // 8. Duplicate bot creates a fresh draft without phone assignment conflict
    const dupRes = await request(app)
      .post(`/api/v1/ai-bots/${botId}/duplicate`)
      .set('Authorization', 'Bearer token-user-a');
    expect(dupRes.status).toBe(201);
    expect(dupRes.body.data.bot.id).not.toBe(botId);
    expect(dupRes.body.data.bot.status).toBe('draft');
    expect(dupRes.body.data.bot.name).toContain('(Copy)');
    expect(dupRes.body.data.bot.assignedPhoneNumberId).toBeNull();

    // 9. Archive preserves historical usage records while removing active phone link
    await store.recordAIBotUsage({
      tenantId: 'ten_user_a',
      botId,
      provider: 'gemini',
      modelId: 'gemini-4-hydrogen',
      inputTokens: 45,
      outputTokens: 30,
      estimatedCost: 0.000025,
      status: 'success',
    });

    const archiveRes = await request(app)
      .delete(`/api/v1/ai-bots/${botId}`)
      .set('Authorization', 'Bearer token-user-a');
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.data.bot.status).toBe('archived');
    expect(archiveRes.body.data.bot.assignedPhoneNumberId).toBeNull();

    const usageAfterArchive = await request(app)
      .get(`/api/v1/ai-bots/${botId}/usage`)
      .set('Authorization', 'Bearer token-user-a');
    expect(usageAfterArchive.status).toBe(200);
    expect(usageAfterArchive.body.data.records).toHaveLength(1);
  });

  it('Enforces single-active-primary-bot-per-phone activation rules and updates dashboard activeBots count', async () => {
    const { app, store } = createTestHarness(true, { aiConfigured: true });
    const { alphaConnectedPhone } = await seedTenantsPhonesAndAgent(store, app);

    // Bot 1 created without phone number -> cannot activate yet
    const bot1Res = await request(app)
      .post('/api/v1/ai-bots')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        name: 'Primary Sales Bot',
        botType: 'sales_assistant',
        provider: 'gemini',
        modelId: 'gemini-4-hydrogen',
        systemPrompt: 'You are the primary sales assistant for Alpha Support Hub.',
      })
      .expect(201);
    const bot1Id = bot1Res.body.data.bot.id as string;

    const activateNoPhone = await request(app)
      .post(`/api/v1/ai-bots/${bot1Id}/activate`)
      .set('Authorization', 'Bearer token-user-a');
    expect(activateNoPhone.status).toBe(409);
    expect(activateNoPhone.body.error.code).toBe('BOT_PHONE_REQUIRED');

    // Assign connected phone and activate Bot 1
    await request(app)
      .post(`/api/v1/ai-bots/${bot1Id}/assignments`)
      .set('Authorization', 'Bearer token-user-a')
      .send({ whatsappPhoneNumberId: alphaConnectedPhone.id, isPrimary: true })
      .expect(201);

    const activateBot1 = await request(app)
      .post(`/api/v1/ai-bots/${bot1Id}/activate`)
      .set('Authorization', 'Bearer token-user-a');
    expect(activateBot1.status).toBe(200);
    expect(activateBot1.body.data.bot.status).toBe('active');

    // Dashboard overview reports real activeBots: 1
    const overview1 = await request(app)
      .get('/api/v1/dashboard/overview')
      .set('Authorization', 'Bearer token-user-a');
    expect(overview1.status).toBe(200);
    expect(overview1.body.data.activeBots).toBe(1);

    // Create Bot 2 assigned to the SAME phone number -> activating Bot 2 must fail with 409 BOT_PHONE_CONFLICT
    const bot2Res = await request(app)
      .post('/api/v1/ai-bots')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        name: 'Secondary Support Bot',
        botType: 'customer_support',
        whatsappPhoneNumberId: alphaConnectedPhone.id,
        provider: 'openai',
        modelId: 'gpt-4o-mini',
        systemPrompt: 'You are the support assistant for Alpha Support Hub.',
      })
      .expect(201);
    const bot2Id = bot2Res.body.data.bot.id as string;

    const activateConflict = await request(app)
      .post(`/api/v1/ai-bots/${bot2Id}/activate`)
      .set('Authorization', 'Bearer token-user-a');
    expect(activateConflict.status).toBe(409);
    expect(activateConflict.body.error.code).toBe('BOT_PHONE_CONFLICT');

    // Pause Bot 1 -> Bot 2 can now activate cleanly
    await request(app)
      .post(`/api/v1/ai-bots/${bot1Id}/pause`)
      .set('Authorization', 'Bearer token-user-a')
      .expect(200);

    const activateBot2 = await request(app)
      .post(`/api/v1/ai-bots/${bot2Id}/activate`)
      .set('Authorization', 'Bearer token-user-a');
    expect(activateBot2.status).toBe(200);
    expect(activateBot2.body.data.bot.status).toBe('active');

    const availablePhones = await request(app)
      .get('/api/v1/ai-bots/available-phones')
      .set('Authorization', 'Bearer token-user-a');
    expect(availablePhones.status).toBe(200);
    const connectedEntry = availablePhones.body.data.phoneNumbers.find(
      (p: { id: string }) => p.id === alphaConnectedPhone.id,
    );
    expect(connectedEntry.eligible).toBe(true);
    expect(connectedEntry.activeBotId).toBe(bot2Id);
  });

  it('Executes Bot Playground Test Mode with mocked AI provider, tracks usage, and handles provider failures', async () => {
    const generateResponseMock = vi.fn(async (params) => ({
      text: `Hello from Alpha! Based on our prompt: "${params.userMessage}" is handled.`,
      provider: 'gemini' as const,
      modelId: params.modelId,
      inputTokens: 120,
      outputTokens: 42,
      latencyMs: 185,
      finishReason: 'stop',
    }));

    const mockGeminiAdapter: AIProviderAdapter = {
      providerId: 'gemini',
      generateResponse: generateResponseMock,
    };

    const { app, store } = createTestHarness(true, {
      aiConfigured: true,
      aiAdapters: { gemini: mockGeminiAdapter },
    });
    const { alphaConnectedPhone } = await seedTenantsPhonesAndAgent(store, app);

    const botRes = await request(app)
      .post('/api/v1/ai-bots')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        name: 'Playground Gemini Bot',
        botType: 'customer_support',
        whatsappPhoneNumberId: alphaConnectedPhone.id,
        provider: 'gemini',
        modelId: 'gemini-4-hydrogen',
        systemPrompt: 'You represent Alpha Support Hub. Keep answers polite and accurate.',
        language: 'English',
        personality: 'professional',
        fallbackMessage: 'Please hold while I transfer you to an agent.',
      })
      .expect(201);
    const botId = botRes.body.data.bot.id as string;

    const testRes = await request(app)
      .post(`/api/v1/ai-bots/${botId}/test`)
      .set('Authorization', 'Bearer token-user-a')
      .send({
        message: 'What are your shipping hours?',
        history: [{ role: 'user', content: 'Hi there' }],
      });

    expect(testRes.status).toBe(200);
    expect(testRes.body.data.result.testMode).toBe(true);
    expect(testRes.body.data.result.sentToWhatsApp).toBe(false);
    expect(testRes.body.data.result.usage.inputTokens).toBe(120);
    expect(testRes.body.data.result.usage.outputTokens).toBe(42);
    expect(testRes.body.data.result.usage.totalTokens).toBe(162);
    expect(testRes.body.data.result.reply).toContain('What are your shipping hours?');
    expect(generateResponseMock).toHaveBeenCalledTimes(1);
    const callArgs = generateResponseMock.mock.calls[0][0];
    expect(callArgs.systemPrompt).toContain('Business Workspace: Alpha Support Hub');
    expect(callArgs.systemPrompt).toContain('Please hold while I transfer you to an agent.');
    expect(callArgs.temperature).toBeUndefined();

    const summaryRes = await request(app)
      .get('/api/v1/ai/usage/summary')
      .set('Authorization', 'Bearer token-user-a');
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.summary.totalRequests).toBe(1);
    expect(summaryRes.body.data.summary.successfulRequests).toBe(1);
    expect(summaryRes.body.data.summary.totalTokens).toBe(162);

    // Upstream provider error records failed usage cleanly
    generateResponseMock.mockRejectedValueOnce(
      new AIProviderError('gemini', 'Upstream Gemini quota exhausted', {
        code: 'AI_PROVIDER_RATE_LIMITED',
        statusCode: 502,
      }),
    );

    const errRes = await request(app)
      .post(`/api/v1/ai-bots/${botId}/test`)
      .set('Authorization', 'Bearer token-user-a')
      .send({ message: 'Trigger upstream failure' });
    expect(errRes.status).toBe(502);
    expect(errRes.body.error.code).toBe('AI_PROVIDER_RATE_LIMITED');

    const usageList = await request(app)
      .get(`/api/v1/ai-bots/${botId}/usage`)
      .set('Authorization', 'Bearer token-user-a');
    expect(usageList.status).toBe(200);
    expect(usageList.body.data.summary.totalRequests).toBe(2);
    expect(usageList.body.data.summary.failedRequests).toBe(1);

    // Unconfigured provider returns 503 AI_MODEL_UNAVAILABLE when testing
    const unconfigured = createTestHarness(true, { aiConfigured: false });
    await seedTenantsPhonesAndAgent(unconfigured.store, unconfigured.app);
    const botUnconfigured = await unconfigured.store.createAIBot({
      tenantId: 'ten_user_a',
      name: 'Unconfigured Provider Bot',
      description: '',
      botType: 'customer_support',
      whatsappPhoneNumberId: null,
      provider: 'anthropic',
      modelId: 'claude-3-5-haiku-latest',
      systemPrompt: 'You are an assistant awaiting provider configuration.',
      language: 'English',
      personality: 'professional',
      temperature: 0.4,
      maxOutputTokens: 512,
      welcomeMessage: '',
      fallbackMessage: 'Fallback response.',
      responseEnabled: true,
    });
    const missingKeyTest = await request(unconfigured.app)
      .post(`/api/v1/ai-bots/${botUnconfigured.id}/test`)
      .set('Authorization', 'Bearer token-user-a')
      .send({ message: 'Will this fail cleanly?' });
    expect(missingKeyTest.status).toBe(503);
    expect(missingKeyTest.body.error.code).toBe('AI_MODEL_UNAVAILABLE');
  });

  it('Resolves active primary bot for inbound WhatsApp messages and isolates conversation history per tenant without sending outbound WhatsApp', async () => {
    const mockOpenAIAdapter: AIProviderAdapter = {
      providerId: 'openai',
      generateResponse: vi.fn(async (params) => ({
        text: `Reply #${params.messages.length + 1}: ${params.userMessage}`,
        provider: 'openai' as const,
        modelId: params.modelId,
        inputTokens: 60,
        outputTokens: 20,
        latencyMs: 95,
        finishReason: 'stop',
      })),
    };

    const envConfig = validateEnv({
      NODE_ENV: 'test',
      CREDENTIAL_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      OPENAI_API_KEY: 'sk-mockOpenAIKeyForInboundPipeline123',
    });
    const store = new InMemoryTestStore();
    const providerService = new AIProviderService(envConfig, { openai: mockOpenAIAdapter });
    const modelRegistry = new ModelRegistryService(providerService);
    const aiResponseService = new AIResponseService(store, providerService, modelRegistry, envConfig);

    const app = createApiApp({
      envConfig,
      store,
      verifyIdToken: testVerifyIdToken,
      aiProviderService: providerService,
    });
    const { alphaConnectedPhone, betaConnectedPhone } = await seedTenantsPhonesAndAgent(store, app);

    const alphaBot = await store.createAIBot({
      tenantId: 'ten_user_a',
      name: 'Alpha Inbound Pipeline Bot',
      description: '',
      botType: 'customer_support',
      whatsappPhoneNumberId: alphaConnectedPhone.id,
      provider: 'openai',
      modelId: 'gpt-4o-mini',
      systemPrompt: 'You handle inbound WhatsApp questions for Alpha.',
      language: 'English',
      personality: 'professional',
      temperature: 0.3,
      maxOutputTokens: 512,
      welcomeMessage: '',
      fallbackMessage: 'Connecting you with support.',
      responseEnabled: true,
    });
    await store.activateAIBot('ten_user_a', alphaBot.id);

    const turn1 = await aiResponseService.prepareInboundWhatsAppResponse({
      tenantId: 'ten_user_a',
      whatsappPhoneNumberId: alphaConnectedPhone.phoneNumberId,
      contactPhoneNumber: '+15550001111',
      inboundMessage: 'Do you ship internationally?',
      token: 'internal',
    });
    expect(turn1.handled).toBe(true);
    expect(turn1.sentToWhatsApp).toBe(false);
    expect(turn1.botId).toBe(alphaBot.id);
    expect(turn1.reply).toBe('Reply #1: Do you ship internationally?');

    const turn2 = await aiResponseService.prepareInboundWhatsAppResponse({
      tenantId: 'ten_user_a',
      whatsappPhoneNumberId: alphaConnectedPhone.phoneNumberId,
      contactPhoneNumber: '+15550001111',
      inboundMessage: 'How many days to Canada?',
      token: 'internal',
    });
    expect(turn2.handled).toBe(true);
    expect(turn2.sentToWhatsApp).toBe(false);
    expect(turn2.conversationId).toBe(turn1.conversationId);
    // Turn 2 received the 2 prior messages (inbound + outbound from Turn 1)
    expect(turn2.reply).toBe('Reply #3: How many days to Canada?');

    // Tenant B phone has no active bot assigned -> handled: false, never resolves Tenant A bot
    const betaAttempt = await aiResponseService.prepareInboundWhatsAppResponse({
      tenantId: 'ten_user_b',
      whatsappPhoneNumberId: betaConnectedPhone.phoneNumberId,
      contactPhoneNumber: '+15550001111',
      inboundMessage: 'Hello Beta',
      token: 'internal',
    });
    expect(betaAttempt.handled).toBe(false);
    expect(betaAttempt.reason).toBe('NO_ACTIVE_BOT_FOR_PHONE');
    expect(betaAttempt.sentToWhatsApp).toBe(false);
  });
});

describe('Phase 5 WhatsApp Messaging Engine & Live AI Auto-Reply (Mocked Cloud API & AI Adapters)', () => {
  const ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const WEBHOOK_SECRET = 'phase5-webhook-hmac-secret';

  async function seedPhase5Workspace(options?: {
    aiAdapter?: AIProviderAdapter;
    cloudApiClient?: IWhatsAppCloudApiClient;
    extraEnv?: Record<string, string>;
  }) {
    const sentMessages: Array<{
      phoneNumberId: string;
      accessToken: string;
      to: string;
      body?: string;
      templateName?: string;
    }> = [];

    const defaultCloudClient: IWhatsAppCloudApiClient = options?.cloudApiClient ?? {
      sendTextMessage: vi.fn(async (params) => {
        sentMessages.push({
          phoneNumberId: params.phoneNumberId,
          accessToken: params.accessToken,
          to: params.to,
          body: params.body,
        });
        return {
          metaMessageId: `wamid.out.${sentMessages.length}`,
          waId: params.to.replace(/[^\d]/g, ''),
        };
      }),
      sendTemplateMessage: vi.fn(async (params) => {
        sentMessages.push({
          phoneNumberId: params.phoneNumberId,
          accessToken: params.accessToken,
          to: params.to,
          templateName: params.templateName,
        });
        return {
          metaMessageId: `wamid.tpl.${sentMessages.length}`,
          waId: params.to.replace(/[^\d]/g, ''),
        };
      }),
      sendInteractiveMessage: vi.fn(async (params) => {
        return {
          metaMessageId: `wamid.int.${Date.now()}`,
          waId: params.to.replace(/[^\d]/g, ''),
        };
      }),
      markMessageAsRead: vi.fn(async () => {}),
    };

    const defaultAiAdapter: AIProviderAdapter = options?.aiAdapter ?? {
      providerId: 'openai',
      generateResponse: vi.fn(async (params) => ({
        text: `AI Answer: ${params.userMessage}`,
        provider: 'openai' as const,
        modelId: params.modelId,
        inputTokens: 42,
        outputTokens: 18,
        latencyMs: 80,
        finishReason: 'stop',
      })),
    };

    const envConfig = validateEnv({
      NODE_ENV: 'test',
      META_APP_ID: 'meta_app_p5',
      META_APP_SECRET: 'meta_secret_p5',
      META_CONFIG_ID: 'meta_cfg_p5',
      META_GRAPH_API_VERSION: 'v21.0',
      META_WEBHOOK_VERIFY_TOKEN: 'verify_p5',
      META_WEBHOOK_APP_SECRET: WEBHOOK_SECRET,
      CREDENTIAL_ENCRYPTION_KEY: ENCRYPTION_KEY,
      OPENAI_API_KEY: 'sk-phase5MockOpenAIKeySecret999',
      ...options?.extraEnv,
    });

    const store = new InMemoryTestStore();
    const app = createApiApp({
      envConfig,
      store,
      verifyIdToken: testVerifyIdToken,
      aiAdapters: { openai: defaultAiAdapter },
      cloudApiClient: defaultCloudClient,
    });
    const queueService = app.locals.whatsappQueueService as WhatsAppQueueService;

    await request(app)
      .post('/api/v1/users/bootstrap')
      .set('Authorization', 'Bearer token-user-a')
      .send({ fullName: 'Alice Alpha', businessName: 'Alpha Bakery' });
    await request(app)
      .post('/api/v1/users/bootstrap')
      .set('Authorization', 'Bearer token-user-b')
      .send({ fullName: 'Bob Beta', businessName: 'Beta Motors' });

    const encAlpha = encryptCredential('meta_token_alpha_secret_abc', ENCRYPTION_KEY);
    const encBeta = encryptCredential('meta_token_beta_secret_xyz', ENCRYPTION_KEY);
    const now = new Date().toISOString();

    await store.upsertWhatsAppConnection({
      tenantId: 'ten_user_a',
      wabaId: 'waba_alpha_p5',
      businessPortfolioId: 'biz_alpha_p5',
      displayName: 'Alpha WABA',
      status: 'connected',
      connectedAt: now,
      errorMessage: null,
      phoneNumbers: [
        {
          phoneNumberId: 'pn_alpha_1',
          displayPhoneNumber: '+1 555-100-0001',
          verifiedName: 'Alpha Support',
          qualityRating: 'GREEN',
          codeVerificationStatus: 'VERIFIED',
          status: 'verified',
          registrationStatus: 'registered',
          pinRequired: false,
        },
      ],
      encryptedCredential: {
        encryptedAccessToken: encAlpha.ciphertext,
        encryptionIv: encAlpha.iv,
        encryptionAuthTag: encAlpha.authTag,
        encryptionAlgorithm: encAlpha.algorithm,
        encryptionKeyVersion: 'v1',
        tokenType: 'bearer',
        tokenExpiresAt: null,
      },
    });

    await store.upsertWhatsAppConnection({
      tenantId: 'ten_user_b',
      wabaId: 'waba_beta_p5',
      businessPortfolioId: 'biz_beta_p5',
      displayName: 'Beta WABA',
      status: 'connected',
      connectedAt: now,
      errorMessage: null,
      phoneNumbers: [
        {
          phoneNumberId: 'pn_beta_1',
          displayPhoneNumber: '+1 555-200-0002',
          verifiedName: 'Beta Desk',
          qualityRating: 'GREEN',
          codeVerificationStatus: 'VERIFIED',
          status: 'verified',
          registrationStatus: 'registered',
          pinRequired: false,
        },
      ],
      encryptedCredential: {
        encryptedAccessToken: encBeta.ciphertext,
        encryptionIv: encBeta.iv,
        encryptionAuthTag: encBeta.authTag,
        encryptionAlgorithm: encBeta.algorithm,
        encryptionKeyVersion: 'v1',
        tokenType: 'bearer',
        tokenExpiresAt: null,
      },
    });

    const alphaPhone = (await store.listTenantWhatsAppPhoneNumbers('ten_user_a'))[0];
    const betaPhone = (await store.listTenantWhatsAppPhoneNumbers('ten_user_b'))[0];

    const alphaBot = await store.createAIBot({
      tenantId: 'ten_user_a',
      name: 'Alpha Receptionist',
      description: 'Replies to bakery questions',
      botType: 'customer_support',
      whatsappPhoneNumberId: alphaPhone.id,
      provider: 'openai',
      modelId: 'gpt-4o-mini',
      systemPrompt: 'Answer bakery order questions clearly and concisely.',
      language: 'English',
      personality: 'friendly',
      temperature: 0.3,
      maxOutputTokens: 400,
      welcomeMessage: 'Welcome to Alpha Bakery!',
      fallbackMessage: 'Sorry, let me connect you with our team shortly.',
      responseEnabled: true,
    });
    await store.activateAIBot('ten_user_a', alphaBot.id);

    return {
      app,
      store,
      envConfig,
      queueService,
      sentMessages,
      defaultCloudClient,
      defaultAiAdapter,
      alphaPhone,
      betaPhone,
      alphaBot,
    };
  }

  function buildInboundWebhook(params: {
    wabaId: string;
    phoneNumberId: string;
    from: string;
    name?: string;
    msgId: string;
    text?: string;
    type?: string;
    timestamp?: number;
  }) {
    const type = params.type ?? 'text';
    const messagePayload: Record<string, unknown> = {
      from: params.from,
      id: params.msgId,
      timestamp: String(params.timestamp ?? Math.floor(Date.now() / 1000)),
      type,
    };
    if (type === 'text') {
      messagePayload.text = { body: params.text ?? 'Hello' };
    } else if (type === 'image') {
      messagePayload.image = { id: 'media_img_1', mime_type: 'image/jpeg', caption: 'Receipt' };
    } else if (type === 'location') {
      messagePayload.location = { latitude: 37.7749, longitude: -122.4194, name: 'Pickup Point' };
    }

    return {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: params.wabaId,
          changes: [
            {
              field: 'messages',
              value: {
                messaging_product: 'whatsapp',
                metadata: {
                  display_phone_number: '+1 555-100-0001',
                  phone_number_id: params.phoneNumberId,
                },
                contacts: [
                  {
                    profile: { name: params.name ?? 'Jane Customer' },
                    wa_id: params.from,
                  },
                ],
                messages: [messagePayload],
              },
            },
          ],
        },
      ],
    };
  }

  function buildStatusWebhook(params: {
    wabaId: string;
    phoneNumberId: string;
    metaMessageId: string;
    status: 'sent' | 'delivered' | 'read' | 'failed';
    timestamp: number;
    errorCode?: number;
    errorTitle?: string;
  }) {
    return {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: params.wabaId,
          changes: [
            {
              field: 'messages',
              value: {
                messaging_product: 'whatsapp',
                metadata: {
                  display_phone_number: '+1 555-100-0001',
                  phone_number_id: params.phoneNumberId,
                },
                statuses: [
                  {
                    id: params.metaMessageId,
                    status: params.status,
                    timestamp: String(params.timestamp),
                    recipient_id: '15557778888',
                    ...(params.errorCode
                      ? { errors: [{ code: params.errorCode, title: params.errorTitle || 'Error' }] }
                      : {}),
                  },
                ],
              },
            },
          ],
        },
      ],
    };
  }

  it('1-4 & 8 & 12 & 20: Processes incoming webhook -> resolves tenant/bot/decrypted token -> upserts contact & AI reply -> sends via Cloud API', async () => {
    const { app, store, queueService, sentMessages, alphaBot } = await seedPhase5Workspace();
    const payload = buildInboundWebhook({
      wabaId: 'waba_alpha_p5',
      phoneNumberId: 'pn_alpha_1',
      from: '15557778888',
      name: 'Clara Diaz',
      msgId: 'wamid.in.1001',
      text: 'Are croissants fresh right now?',
    });

    const res = await request(app)
      .post('/api/v1/webhooks/meta/whatsapp')
      .set('x-hub-signature-256', signMetaWebhookPayload(payload, WEBHOOK_SECRET))
      .send(payload);

    expect(res.status).toBe(200);
    expect(res.body.data.queuedInboundMessages).toBe(1);
    await queueService.waitForIdle();

    // Contact created from webhook metadata
    const contacts = await store.listContacts('ten_user_a', { page: 1, limit: 10 });
    expect(contacts.items).toHaveLength(1);
    expect(contacts.items[0].phoneNumber).toBe('+15557778888');
    expect(contacts.items[0].profileName).toBe('Clara Diaz');

    // Conversation & inbound/outbound messages persisted with AI token metrics
    const convs = await store.listConversations('ten_user_a', { page: 1, limit: 10 });
    expect(convs.items).toHaveLength(1);
    expect(convs.items[0].botId).toBe(alphaBot.id);
    expect(convs.items[0].serviceWindowExpiresAt).toBeTruthy();

    const msgs = await store.listConversationMessages('ten_user_a', convs.items[0].id, 20);
    expect(msgs).toHaveLength(2);
    expect(msgs[0].direction).toBe('inbound');
    expect(msgs[0].metaMessageId).toBe('wamid.in.1001');
    expect(msgs[1].direction).toBe('outbound');
    expect(msgs[1].content).toBe('AI Answer: Are croissants fresh right now?');
    expect(msgs[1].deliveryStatus).toBe('SENT');
    expect(msgs[1].metaMessageId).toBe('wamid.out.1');
    expect(msgs[1].inputTokens).toBe(42);
    expect(msgs[1].outputTokens).toBe(18);

    // Decrypted tenant credential was passed to Cloud API client
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0].accessToken).toBe('meta_token_alpha_secret_abc');
    expect(sentMessages[0].phoneNumberId).toBe('pn_alpha_1');
  });

  it('2 & 22: Duplicate Meta message webhook & job idempotency prevent duplicate outbound sends', async () => {
    const { app, queueService, sentMessages } = await seedPhase5Workspace();
    const payload = buildInboundWebhook({
      wabaId: 'waba_alpha_p5',
      phoneNumberId: 'pn_alpha_1',
      from: '15557778888',
      msgId: 'wamid.in.dup1',
      text: 'Hello once',
    });

    const sig = signMetaWebhookPayload(payload, WEBHOOK_SECRET);
    await request(app).post('/api/v1/webhooks/meta/whatsapp').set('x-hub-signature-256', sig).send(payload);
    await queueService.waitForIdle();

    const dupRes = await request(app)
      .post('/api/v1/webhooks/meta/whatsapp')
      .set('x-hub-signature-256', sig)
      .send(payload);
    await queueService.waitForIdle();

    expect(dupRes.status).toBe(200);
    expect(dupRes.body.data.duplicates).toBe(1);
    expect(sentMessages).toHaveLength(1);
  });

  it('5 & 6: Missing/unassigned bot and paused bot skip AI auto-reply safely without crashing', async () => {
    const { app, store, queueService, sentMessages, alphaBot } = await seedPhase5Workspace();

    // Case A: Tenant B has connected phone pn_beta_1 with NO active bot
    const betaPayload = buildInboundWebhook({
      wabaId: 'waba_beta_p5',
      phoneNumberId: 'pn_beta_1',
      from: '15559991111',
      msgId: 'wamid.in.nobot',
      text: 'Anyone there?',
    });
    await request(app)
      .post('/api/v1/webhooks/meta/whatsapp')
      .set('x-hub-signature-256', signMetaWebhookPayload(betaPayload, WEBHOOK_SECRET))
      .send(betaPayload);
    await queueService.waitForIdle();

    const betaJobs = await store.listMessageProcessingJobs('ten_user_b', 10);
    expect(betaJobs[0].status).toBe('SKIPPED');
    expect(betaJobs[0].errorCode).toBe('BOT_NOT_ACTIVE');

    // Case B: Alpha bot paused or responseEnabled = false
    await store.updateAIBot('ten_user_a', alphaBot.id, { responseEnabled: false });
    const pausedPayload = buildInboundWebhook({
      wabaId: 'waba_alpha_p5',
      phoneNumberId: 'pn_alpha_1',
      from: '15557778888',
      msgId: 'wamid.in.paused',
      text: 'Should not auto reply',
    });
    await request(app)
      .post('/api/v1/webhooks/meta/whatsapp')
      .set('x-hub-signature-256', signMetaWebhookPayload(pausedPayload, WEBHOOK_SECRET))
      .send(pausedPayload);
    await queueService.waitForIdle();

    expect(sentMessages).toHaveLength(0);
    const alphaJobs = await store.listMessageProcessingJobs('ten_user_a', 10);
    expect(alphaJobs[0].status).toBe('SKIPPED');
  });

  it('7: Human takeover (HUMAN_HANDLING / AI_PAUSED) skips AI auto-reply on subsequent messages', async () => {
    const { app, queueService, sentMessages } = await seedPhase5Workspace();
    const first = buildInboundWebhook({
      wabaId: 'waba_alpha_p5',
      phoneNumberId: 'pn_alpha_1',
      from: '15557778888',
      msgId: 'wamid.in.h1',
      text: 'Hi AI',
    });
    await request(app)
      .post('/api/v1/webhooks/meta/whatsapp')
      .set('x-hub-signature-256', signMetaWebhookPayload(first, WEBHOOK_SECRET))
      .send(first);
    await queueService.waitForIdle();
    expect(sentMessages).toHaveLength(1);

    const listRes = await request(app)
      .get('/api/v1/conversations')
      .set('Authorization', 'Bearer token-user-a');
    const convId = listRes.body.data.items[0].id;

    const modeRes = await request(app)
      .post(`/api/v1/conversations/${convId}/handling-mode`)
      .set('Authorization', 'Bearer token-user-a')
      .send({ handlingMode: 'HUMAN_HANDLING' });
    expect(modeRes.status).toBe(200);
    expect(modeRes.body.data.conversation.handlingMode).toBe('HUMAN_HANDLING');

    const second = buildInboundWebhook({
      wabaId: 'waba_alpha_p5',
      phoneNumberId: 'pn_alpha_1',
      from: '15557778888',
      msgId: 'wamid.in.h2',
      text: 'Talking to agent now',
    });
    await request(app)
      .post('/api/v1/webhooks/meta/whatsapp')
      .set('x-hub-signature-256', signMetaWebhookPayload(second, WEBHOOK_SECRET))
      .send(second);
    await queueService.waitForIdle();

    expect(sentMessages).toHaveLength(1);
  });

  it('9 & 10: AI timeout triggers queue retry and falls back cleanly when fallbackEnabled is true', async () => {
    let calls = 0;
    const flakyAdapter: AIProviderAdapter = {
      providerId: 'openai',
      generateResponse: vi.fn(async () => {
        calls += 1;
        throw new AIProviderError('openai', 'Simulated timeout', {
          code: 'AI_TIMEOUT',
          statusCode: 504,
          retryable: true,
        });
      }),
    };

    const { app, store, queueService, sentMessages } = await seedPhase5Workspace({
      aiAdapter: flakyAdapter,
    });

    const payload = buildInboundWebhook({
      wabaId: 'waba_alpha_p5',
      phoneNumberId: 'pn_alpha_1',
      from: '15557778888',
      msgId: 'wamid.in.timeout',
      text: 'Need urgent help',
    });
    await request(app)
      .post('/api/v1/webhooks/meta/whatsapp')
      .set('x-hub-signature-256', signMetaWebhookPayload(payload, WEBHOOK_SECRET))
      .send(payload);
    await queueService.waitForIdle();

    // Retried 3 attempts before activating fallback message on final attempt
    expect(calls).toBe(3);
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0].body).toBe('Sorry, let me connect you with our team shortly.');

    const jobs = await store.listMessageProcessingJobs('ten_user_a', 10);
    expect(jobs[0].attempts).toBe(3);
    expect(jobs[0].status).toBe('SENT');
  });

  it('11, 13 & 14: WhatsAppCloudApiClient builds proper Graph API payload, redacts tokens in logs, and maps Meta errors', async () => {
    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          messaging_product: 'whatsapp',
          contacts: [{ input: '15557778888', wa_id: '15557778888' }],
          messages: [{ id: 'wamid.real_shape_1' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;

    const envConfig = validateEnv({ NODE_ENV: 'test', META_GRAPH_API_VERSION: 'v21.0' });
    const client = new WhatsAppCloudApiClient(envConfig, mockFetch);

    const res = await client.sendTextMessage({
      phoneNumberId: 'pn_12345',
      accessToken: 'super_secret_wa_token_999',
      to: '+1 (555) 777-8888',
      body: 'Order confirmed!',
    });
    expect(res.metaMessageId).toBe('wamid.real_shape_1');
    expect(mockFetch).toHaveBeenCalledWith(
      'https://graph.facebook.com/v21.0/pn_12345/messages',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer super_secret_wa_token_999',
        }),
      }),
    );

    // Log redaction never exposes token or message body
    const redacted = redactForLog({
      accessToken: 'super_secret_wa_token_999',
      content: 'Private customer message text',
      phoneNumber: '+15557778888',
    });
    expect(JSON.stringify(redacted)).not.toContain('super_secret_wa_token_999');
    expect(JSON.stringify(redacted)).not.toContain('Private customer message text');

    // Meta 130429 Rate Limit mapping & inbound persistence as FAILED
    const failingClient: IWhatsAppCloudApiClient = {
      sendTextMessage: vi.fn(async () => {
        throw new WhatsAppCloudApiError(429, 'META_RATE_LIMIT', 'Rate limit hit', {
          metaErrorCode: 130429,
          retryable: false,
        });
      }),
      sendTemplateMessage: vi.fn(async () => {
        throw new WhatsAppCloudApiError(401, 'META_AUTH_ERROR', 'Invalid OAuth access token', {
          metaErrorCode: 190,
          retryable: false,
        });
      }),
      sendInteractiveMessage: vi.fn(async () => ({ metaMessageId: 'noop' })),
    };

    const failHarness = await seedPhase5Workspace({ cloudApiClient: failingClient });
    const errWebhook = buildInboundWebhook({
      wabaId: 'waba_alpha_p5',
      phoneNumberId: 'pn_alpha_1',
      from: '15557778888',
      msgId: 'wamid.in.meta_fail',
      text: 'Trigger send error',
    });
    await request(failHarness.app)
      .post('/api/v1/webhooks/meta/whatsapp')
      .set('x-hub-signature-256', signMetaWebhookPayload(errWebhook, WEBHOOK_SECRET))
      .send(errWebhook);
    await failHarness.queueService.waitForIdle();

    const convs = await failHarness.store.listConversations('ten_user_a', { page: 1, limit: 10 });
    const msgs = await failHarness.store.listConversationMessages('ten_user_a', convs.items[0].id, 10);
    expect(msgs[1].deliveryStatus).toBe('FAILED');
    expect(msgs[1].failureCode).toBe('META_RATE_LIMIT');
  });

  it('15 & 16: Delivery status webhooks advance SENT -> DELIVERED -> READ without regression or extending 24h window', async () => {
    const { app, store, queueService } = await seedPhase5Workspace();
    const baseTs = Math.floor(Date.now() / 1000) - 3600;
    const inbound = buildInboundWebhook({
      wabaId: 'waba_alpha_p5',
      phoneNumberId: 'pn_alpha_1',
      from: '15557778888',
      msgId: 'wamid.in.stat1',
      text: 'Check status',
      timestamp: baseTs,
    });

    await request(app)
      .post('/api/v1/webhooks/meta/whatsapp')
      .set('x-hub-signature-256', signMetaWebhookPayload(inbound, WEBHOOK_SECRET))
      .send(inbound);
    await queueService.waitForIdle();

    const convBefore = (await store.listConversations('ten_user_a', { page: 1, limit: 10 })).items[0];
    const windowBefore = convBefore.serviceWindowExpiresAt;

    const deliveredPayload = buildStatusWebhook({
      wabaId: 'waba_alpha_p5',
      phoneNumberId: 'pn_alpha_1',
      metaMessageId: 'wamid.out.1',
      status: 'delivered',
      timestamp: baseTs + 10,
    });
    const readPayload = buildStatusWebhook({
      wabaId: 'waba_alpha_p5',
      phoneNumberId: 'pn_alpha_1',
      metaMessageId: 'wamid.out.1',
      status: 'read',
      timestamp: baseTs + 20,
    });
    // Out-of-order delayed SENT webhook after READ must NOT regress status!
    const staleSentPayload = buildStatusWebhook({
      wabaId: 'waba_alpha_p5',
      phoneNumberId: 'pn_alpha_1',
      metaMessageId: 'wamid.out.1',
      status: 'sent',
      timestamp: baseTs + 5,
    });

    for (const st of [deliveredPayload, readPayload, staleSentPayload]) {
      await request(app)
        .post('/api/v1/webhooks/meta/whatsapp')
        .set('x-hub-signature-256', signMetaWebhookPayload(st, WEBHOOK_SECRET))
        .send(st);
    }
    await queueService.waitForIdle();

    const msg = await store.findConversationMessageByMetaId('ten_user_a', 'wamid.out.1');
    expect(msg?.deliveryStatus).toBe('READ');
    expect(msg?.deliveredAt).toBeTruthy();
    expect(msg?.readAt).toBeTruthy();

    // 24h customer window must NOT be extended by status callbacks
    const convAfter = (await store.listConversations('ten_user_a', { page: 1, limit: 10 })).items[0];
    expect(convAfter.serviceWindowExpiresAt).toBe(windowBefore);
  });

  it('17, 18, 19 & 21: Enforces 24h service window, template fallback, block/opt-out policy, and multi-tenant isolation', async () => {
    const { app, store, queueService, sentMessages } = await seedPhase5Workspace();

    // Seed inbound conversation over 25 hours ago (expired 24h window)
    const oldTs = Math.floor(Date.now() / 1000) - 25 * 3600;
    const oldInbound = buildInboundWebhook({
      wabaId: 'waba_alpha_p5',
      phoneNumberId: 'pn_alpha_1',
      from: '15557778888',
      msgId: 'wamid.in.old25h',
      text: 'Yesterday inquiry',
      timestamp: oldTs,
    });
    await request(app)
      .post('/api/v1/webhooks/meta/whatsapp')
      .set('x-hub-signature-256', signMetaWebhookPayload(oldInbound, WEBHOOK_SECRET))
      .send(oldInbound);
    await queueService.waitForIdle();

    const convId = (await store.listConversations('ten_user_a', { page: 1, limit: 10 })).items[0].id;

    // Cross-tenant isolation: Tenant B cannot read or reply to Tenant A conversation
    const crossRead = await request(app)
      .get(`/api/v1/conversations/${convId}`)
      .set('Authorization', 'Bearer token-user-b');
    expect(crossRead.status).toBe(404);

    // Free-form text rejected with META_TEMPLATE_REQUIRED when 24h window expired
    const textRejected = await request(app)
      .post(`/api/v1/conversations/${convId}/messages`)
      .set('Authorization', 'Bearer token-user-a')
      .send({ type: 'text', content: 'Following up late' });
    expect(textRejected.status).toBe(409);
    expect(textRejected.body.error.code).toBe('META_TEMPLATE_REQUIRED');

    // Approved template send succeeds even outside 24h window
    const tplOk = await request(app)
      .post(`/api/v1/conversations/${convId}/messages`)
      .set('Authorization', 'Bearer token-user-a')
      .send({
        type: 'template',
        templateName: 'order_follow_up',
        languageCode: 'en_US',
        bodyParameters: ['Clara'],
      });
    expect(tplOk.status).toBe(201);
    expect(sentMessages.at(-1)?.templateName).toBe('order_follow_up');

    // Opt-out blocks manual sends
    const contactId = (await store.listContacts('ten_user_a', { page: 1, limit: 10 })).items[0].id;
    await request(app)
      .patch(`/api/v1/contacts/${contactId}`)
      .set('Authorization', 'Bearer token-user-a')
      .send({ optInStatus: 'opted_out' });

    const optOutRejected = await request(app)
      .post(`/api/v1/conversations/${convId}/messages`)
      .set('Authorization', 'Bearer token-user-a')
      .send({
        type: 'template',
        templateName: 'order_follow_up',
        languageCode: 'en_US',
      });
    expect(optOutRejected.status).toBe(403);
    expect(optOutRejected.body.error.code).toBe('CONTACT_OPTED_OUT');
  });

  it('23: Persists unsupported inbound media types cleanly without AI crash or hallucination', async () => {
    const { app, store, queueService, sentMessages } = await seedPhase5Workspace();
    const imgPayload = buildInboundWebhook({
      wabaId: 'waba_alpha_p5',
      phoneNumberId: 'pn_alpha_1',
      from: '15557778888',
      msgId: 'wamid.in.img1',
      type: 'image',
    });

    const res = await request(app)
      .post('/api/v1/webhooks/meta/whatsapp')
      .set('x-hub-signature-256', signMetaWebhookPayload(imgPayload, WEBHOOK_SECRET))
      .send(imgPayload);
    await queueService.waitForIdle();

    expect(res.status).toBe(200);
    expect(sentMessages).toHaveLength(0);

    const convs = await store.listConversations('ten_user_a', { page: 1, limit: 10 });
    const msgs = await store.listConversationMessages('ten_user_a', convs.items[0].id, 10);
    expect(msgs).toHaveLength(1);
    expect(msgs[0].messageType).toBe('image');
    expect(msgs[0].content).toContain('[Image: Receipt]');

    const jobs = await store.listMessageProcessingJobs('ten_user_a', 10);
    expect(jobs[0].status).toBe('SKIPPED');
    expect(jobs[0].errorCode).toBe('UNSUPPORTED_MEDIA_AUTO_REPLY');
  });
});

