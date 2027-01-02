import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import { env as defaultEnv, type AppEnv } from './config/env.ts';
import { createAuthMiddleware, type VerifyIdTokenFn } from './middleware/auth.ts';
import { requestIdMiddleware } from './middleware/requestId.ts';
import {
  createAiRateLimiter,
  createAuthRateLimiter,
  createCorsMiddleware,
  createHelmetMiddleware,
} from './middleware/security.ts';
import { createSuperAdminMiddleware, isPrincipalSuperAdmin } from './middleware/superAdmin.ts';
import { createTenantMiddleware } from './middleware/tenant.ts';
import { createAdminRouter } from './modules/admin/admin.routes.ts';
import { createAiRouter } from './modules/ai/ai.routes.ts';
import { createAiBotsRouter } from './modules/ai/aiBots.routes.ts';
import type { AIProviderAdapter } from './modules/ai/providers/ai-provider.interface.ts';
import { AIProviderService } from './modules/ai/services/ai-provider.service.ts';
import { AIResponseService, type KnowledgeBaseContextProvider } from './modules/ai/services/ai-response.service.ts';
import { ModelRegistryService } from './modules/ai/services/model-registry.service.ts';
import {
  createBillingRouter,
  createPayozaWebhookRouter,
} from './modules/billing/billing.routes.ts';
import { PayozaService, type IPayozaService } from './modules/billing/payoza.service.ts';
import { createConfigRouter } from './modules/config/config.routes.ts';
import { createContactsRouter } from './modules/contacts/contacts.routes.ts';
import {
  createContactCustomFieldsRouter,
  createContactPipelineRouter,
  createContactSegmentsRouter,
  createContactTagsRouter,
} from './modules/contacts/crm.routes.ts';
import { CrmImportExportService } from './modules/contacts/crm-import-export.service.ts';
import { CrmService } from './modules/contacts/crm.service.ts';
import { createConversationsRouter } from './modules/conversations/conversations.routes.ts';
import { createDashboardRouter } from './modules/dashboard/dashboard.routes.ts';
import { createHealthRouter } from './modules/health/health.routes.ts';
import { InboxService } from './modules/inbox/inbox.service.ts';
import { createInboxRouter } from './modules/inbox/inbox.routes.ts';
import { createMessagingRouter } from './modules/messaging/messaging.routes.ts';
import { TeamService } from './modules/team/team.service.ts';
import { createTeamRouter } from './modules/team/team.routes.ts';
import { createTenantsRouter } from './modules/tenants/tenants.routes.ts';
import { createUsersRouter } from './modules/users/users.routes.ts';
import { KnowledgeBaseService } from './modules/knowledge-base/knowledge-base.service.ts';
import { createKnowledgeBaseRouter, createBotKnowledgeBaseRouter } from './modules/knowledge-base/knowledge-base.routes.ts';
import { createMetaWebhookRouter } from './modules/webhooks/metaWebhook.routes.ts';
import {
  WhatsAppCloudApiClient,
  type IWhatsAppCloudApiClient,
} from './modules/whatsapp/clients/whatsapp-cloud-api.client.ts';
import { WhatsAppDeliveryService } from './modules/whatsapp/services/whatsapp-delivery.service.ts';
import { WhatsAppMessageService } from './modules/whatsapp/services/whatsapp-message.service.ts';
import { WhatsAppQueueService } from './modules/whatsapp/services/whatsapp-queue.service.ts';
import { WhatsAppWebhookService } from './modules/whatsapp/services/whatsapp-webhook.service.ts';
import { createWhatsAppRouter } from './modules/whatsapp/whatsapp.routes.ts';
import type { DataStore } from './services/datastore.interface.ts';
import { ResendEmailService, type TransactionalEmailService } from './services/email.service.ts';
import { createPrismaDataStore } from './services/prismaDataStore/index.ts';
import { MetaWhatsAppService, type MetaApiService } from './services/meta.service.ts';
import { errorHandler, NotFoundError } from './utils/errors.ts';
import type { AIProviderId } from '../../../packages/shared/src/index.ts';

export interface CreateApiAppOptions {
  envConfig?: AppEnv;
  store?: DataStore;
  verifyIdToken?: VerifyIdTokenFn;
  metaService?: MetaApiService;
  aiAdapters?: Partial<Record<AIProviderId, AIProviderAdapter>>;
  aiProviderService?: AIProviderService;
  cloudApiClient?: IWhatsAppCloudApiClient;
  knowledgeContextProvider?: KnowledgeBaseContextProvider;
  emailService?: TransactionalEmailService;
  payozaService?: IPayozaService;
}

export function createApiApp(options: CreateApiAppOptions = {}): Express {
  const envConfig = options.envConfig ?? defaultEnv;
  const store = options.store ?? createPrismaDataStore();
  const metaService = options.metaService ?? new MetaWhatsAppService(envConfig);
  const knowledgeBaseService = options.knowledgeContextProvider instanceof KnowledgeBaseService ? options.knowledgeContextProvider : new KnowledgeBaseService(store);
  const aiProviderService =
    options.aiProviderService ?? new AIProviderService(envConfig, options.aiAdapters);
  const modelRegistry = new ModelRegistryService(aiProviderService);
  const aiResponseService = new AIResponseService(
    store,
    aiProviderService,
    modelRegistry,
    envConfig,
  );
  const cloudApiClient = options.cloudApiClient ?? new WhatsAppCloudApiClient(envConfig);

  // Phase 8 — Contact Management & CRM Services
  const crmService = new CrmService(store);
  const crmImportExportService = new CrmImportExportService(store, crmService, envConfig);

  const whatsappMessageService = new WhatsAppMessageService({
    store,
    envConfig,
    cloudApiClient,
    aiResponseService,
    knowledgeContextProvider: knowledgeBaseService,
  });
  const whatsappDeliveryService = new WhatsAppDeliveryService(store);
  const whatsappQueueService = new WhatsAppQueueService({
    envConfig,
    messageService: whatsappMessageService,
    deliveryService: whatsappDeliveryService,
  });
  const whatsappWebhookService = new WhatsAppWebhookService(store, whatsappQueueService);

  const app = express();
  app.set('trust proxy', 1);
  app.locals.whatsappQueueService = whatsappQueueService;
  app.locals.whatsappMessageService = whatsappMessageService;
  app.locals.whatsappDeliveryService = whatsappDeliveryService;
  app.locals.crmService = crmService;
  app.locals.crmImportExportService = crmImportExportService;

  app.use(requestIdMiddleware);
  app.use(createHelmetMiddleware());
  app.use(createCorsMiddleware(envConfig));
  app.use(cookieParser());
  app.use('/api/v1/contacts/import', express.json({ limit: '6mb' }));
  app.use('/api/contacts/import', express.json({ limit: '6mb' }));
  app.use(
    express.json({
      limit: '512kb',
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    }),
  );

  const requireAuth = createAuthMiddleware(options.verifyIdToken);
  const checkSuperAdminFn = (auth: NonNullable<Express.Request['auth']>) =>
    isPrincipalSuperAdmin(auth, envConfig, store);
  const requireTenant = createTenantMiddleware(store, checkSuperAdminFn);
  const requireSuperAdmin = createSuperAdminMiddleware(envConfig, store);
  const authRateLimiter = createAuthRateLimiter();
  const aiRateLimiter = createAiRateLimiter(envConfig);

  app.use('/api/v1/health', createHealthRouter());
  app.use('/api/v1/config', createConfigRouter(envConfig, metaService));
  app.use(
    '/api/v1/users',
    createUsersRouter(store, requireAuth, authRateLimiter, checkSuperAdminFn),
  );
  app.use('/api/v1/admin', createAdminRouter(store, envConfig, requireAuth, requireSuperAdmin));
  app.use('/api/v1/tenants', createTenantsRouter(store, requireAuth, requireTenant));
  app.use('/api/v1/dashboard', createDashboardRouter(store, requireAuth, requireTenant));
  app.use(
    '/api/v1/whatsapp',
    createWhatsAppRouter(
      store,
      metaService,
      envConfig,
      requireAuth,
      requireTenant,
      authRateLimiter,
      whatsappQueueService,
    ),
  );
  app.use('/api/v1/ai', createAiRouter(store, modelRegistry, requireAuth, requireTenant));
  app.use(
    '/api/v1/ai-bots',
    createAiBotsRouter(
      store,
      modelRegistry,
      aiResponseService,
      requireAuth,
      requireTenant,
      aiRateLimiter,
    ),
  );
  app.use(
    '/api/v1/conversations',
    createConversationsRouter(
      store,
      whatsappMessageService,
      requireAuth,
      requireTenant,
      authRateLimiter,
    ),
  );
  const contactsRouter = createContactsRouter(
    store,
    crmService,
    crmImportExportService,
    requireAuth,
    requireTenant,
  );
  const contactTagsRouter = createContactTagsRouter(store, crmService, requireAuth, requireTenant);
  const contactCustomFieldsRouter = createContactCustomFieldsRouter(
    store,
    crmService,
    requireAuth,
    requireTenant,
  );
  const contactPipelineRouter = createContactPipelineRouter(
    store,
    crmService,
    requireAuth,
    requireTenant,
  );
  const contactSegmentsRouter = createContactSegmentsRouter(
    store,
    crmService,
    requireAuth,
    requireTenant,
  );

  app.use('/api/v1/contacts', contactsRouter);
  app.use('/api/contacts', contactsRouter);
  app.use('/api/v1/contact-tags', contactTagsRouter);
  app.use('/api/contact-tags', contactTagsRouter);
  app.use('/api/v1/contact-custom-fields', contactCustomFieldsRouter);
  app.use('/api/contact-custom-fields', contactCustomFieldsRouter);
  app.use('/api/v1/contact-pipeline', contactPipelineRouter);
  app.use('/api/contact-pipeline', contactPipelineRouter);
  app.use('/api/v1/contact-segments', contactSegmentsRouter);
  app.use('/api/contact-segments', contactSegmentsRouter);
  app.use('/api/v1/knowledge-bases', createKnowledgeBaseRouter(knowledgeBaseService, requireAuth, requireTenant));
  app.use('/api/v1/ai-bots/:botId/knowledge-bases', createBotKnowledgeBaseRouter(knowledgeBaseService, requireAuth, requireTenant));
  app.use('/api/v1/messaging', createMessagingRouter(store, requireAuth, requireTenant));
  
  const emailService = options.emailService ?? new ResendEmailService(envConfig);
  const teamService = new TeamService(store, emailService);
  const inboxService = new InboxService(store);
  const teamRouter = createTeamRouter(store, teamService, requireAuth, requireTenant);
  const inboxRouter = createInboxRouter(store, inboxService, requireAuth, requireTenant);

  app.use('/api/v1/team', teamRouter);
  app.use('/api/team', teamRouter);
  app.use('/api/v1/inbox', inboxRouter);
  app.use('/api/inbox', inboxRouter);

  const payozaService = options.payozaService ?? new PayozaService(envConfig);
  app.use(
    '/api/v1/billing',
    createBillingRouter(store, payozaService, requireAuth, requireTenant),
  );
  app.use('/api/v1/webhooks', createPayozaWebhookRouter(store, payozaService));
  app.use('/api/v1/webhooks', createMetaWebhookRouter(metaService, whatsappWebhookService, store));

  app.use('/api', (_req, _res, next) => {
    next(new NotFoundError('API endpoint not found'));
  });

  app.use(errorHandler);

  return app;
}
