import { Queue, Worker, type ConnectionOptions, type Job } from 'bullmq';
import { Redis } from 'ioredis';
import type { AppEnv } from '../../../config/env.ts';
import { logStructured } from '../../../utils/logger.ts';
import { AIProviderError } from '../../ai/providers/ai-provider.interface.ts';
import { WhatsAppCloudApiError } from '../clients/whatsapp-cloud-api.client.ts';
import type {
  MetaMessageStatusUpdateInput,
  WhatsAppDeliveryService,
} from './whatsapp-delivery.service.ts';
import type {
  InboundWhatsAppMessagePayload,
  WhatsAppMessageService,
} from './whatsapp-message.service.ts';

export type QueueBackendType = 'bullmq_redis' | 'in_process_async_fallback';

export interface WhatsAppQueueStatus {
  queueBackend: QueueBackendType;
  redisConfigured: boolean;
  pendingInProcessJobs: number;
}

export class WhatsAppQueueService {
  private readonly envConfig: AppEnv;
  private readonly messageService: WhatsAppMessageService;
  private readonly deliveryService: WhatsAppDeliveryService;
  private readonly backend: QueueBackendType;
  private readonly activeTasks = new Set<Promise<void>>();
  private readonly maxAttempts = 3;

  private redisConnection: Redis | null = null;
  private inboundQueue: Queue<InboundWhatsAppMessagePayload> | null = null;
  private statusQueue: Queue<MetaMessageStatusUpdateInput> | null = null;
  private inboundWorker: Worker<InboundWhatsAppMessagePayload> | null = null;
  private statusWorker: Worker<MetaMessageStatusUpdateInput> | null = null;

  constructor(options: {
    envConfig: AppEnv;
    messageService: WhatsAppMessageService;
    deliveryService: WhatsAppDeliveryService;
  }) {
    this.envConfig = options.envConfig;
    this.messageService = options.messageService;
    this.deliveryService = options.deliveryService;

    const redisUrl = this.envConfig.REDIS_URL?.trim();
    if (redisUrl && this.envConfig.NODE_ENV !== 'test') {
      this.backend = 'bullmq_redis';
      this.initBullMq(redisUrl);
    } else {
      this.backend = 'in_process_async_fallback';
    }
  }

  private initBullMq(redisUrl: string): void {
    const connection = new Redis(redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });
    this.redisConnection = connection;

    const bullConnection = connection as unknown as ConnectionOptions;

    this.inboundQueue = new Queue<InboundWhatsAppMessagePayload>('whatsapp-inbound', {
      connection: bullConnection,
      defaultJobOptions: {
        attempts: this.maxAttempts,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
        removeOnComplete: 500,
        removeOnFail: 500,
      },
    });

    this.statusQueue = new Queue<MetaMessageStatusUpdateInput>('whatsapp-status', {
      connection: bullConnection,
      defaultJobOptions: {
        attempts: this.maxAttempts,
        backoff: {
          type: 'exponential',
          delay: 500,
        },
        removeOnComplete: 500,
        removeOnFail: 500,
      },
    });

    this.inboundWorker = new Worker<InboundWhatsAppMessagePayload>(
      'whatsapp-inbound',
      async (job: Job<InboundWhatsAppMessagePayload>) => {
        await this.messageService.processInboundMessage(job.data, {
          attemptNumber: job.attemptsMade + 1,
          maxAttempts: job.opts.attempts ?? this.maxAttempts,
        });
      },
      {
        connection: bullConnection,
        concurrency: this.envConfig.WHATSAPP_QUEUE_CONCURRENCY || 5,
      },
    );

    this.statusWorker = new Worker<MetaMessageStatusUpdateInput>(
      'whatsapp-status',
      async (job: Job<MetaMessageStatusUpdateInput>) => {
        await this.deliveryService.processStatusUpdate(job.data);
      },
      {
        connection: bullConnection,
        concurrency: this.envConfig.WHATSAPP_QUEUE_CONCURRENCY || 5,
      },
    );

    this.inboundWorker.on('failed', (job, err) => {
      logStructured('error', 'BullMQ whatsapp-inbound job failed', {
        jobId: job?.id ?? null,
        attemptsMade: job?.attemptsMade ?? 0,
        errorMessage: err.message.slice(0, 240),
      });
    });

    this.statusWorker.on('failed', (job, err) => {
      logStructured('error', 'BullMQ whatsapp-status job failed', {
        jobId: job?.id ?? null,
        attemptsMade: job?.attemptsMade ?? 0,
        errorMessage: err.message.slice(0, 240),
      });
    });
  }

  getStatus(): WhatsAppQueueStatus {
    return {
      queueBackend: this.backend,
      redisConfigured: Boolean(this.envConfig.REDIS_URL?.trim()),
      pendingInProcessJobs: this.activeTasks.size,
    };
  }

  private trackPromise(task: Promise<void>): void {
    this.activeTasks.add(task);
    void task.finally(() => {
      this.activeTasks.delete(task);
    });
  }

  private isRetryableError(err: unknown): boolean {
    if (err instanceof AIProviderError) return err.retryable;
    if (err instanceof WhatsAppCloudApiError) return err.retryable;
    return false;
  }

  async enqueueInboundMessage(payload: InboundWhatsAppMessagePayload): Promise<void> {
    if (this.backend === 'bullmq_redis' && this.inboundQueue) {
      await this.inboundQueue.add('process-inbound', payload, {
        jobId: `inbound_${payload.tenantId}_${payload.metaMessageId}`.replace(/[:]/g, '_'),
      });
      return;
    }

    const task = new Promise<void>((resolve) => {
      setImmediate(() => {
        void (async () => {
          for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
            try {
              await this.messageService.processInboundMessage(payload, {
                attemptNumber: attempt,
                maxAttempts: this.maxAttempts,
              });
              break;
            } catch (err) {
              const canRetry = attempt < this.maxAttempts && this.isRetryableError(err);
              if (!canRetry) {
                logStructured('error', 'In-process inbound WhatsApp job exhausted attempts', {
                  tenantId: payload.tenantId,
                  metaMessageId: payload.metaMessageId,
                  attempt,
                  errorMessage: err instanceof Error ? err.message.slice(0, 240) : String(err),
                });
                break;
              }
              const delayMs = this.envConfig.NODE_ENV === 'test' ? 15 : attempt * 500;
              await new Promise((r) => setTimeout(r, delayMs));
            }
          }
        })().finally(resolve);
      });
    });

    this.trackPromise(task);
  }

  async enqueueStatusUpdate(payload: MetaMessageStatusUpdateInput): Promise<void> {
    if (this.backend === 'bullmq_redis' && this.statusQueue) {
      await this.statusQueue.add('process-status', payload, {
        jobId: `status_${payload.tenantId}_${payload.metaMessageId}_${payload.rawStatus}_${payload.timestampIso}`.replace(
          /[:.]/g,
          '_',
        ),
      });
      return;
    }

    const task = new Promise<void>((resolve) => {
      setImmediate(() => {
        void this.deliveryService
          .processStatusUpdate(payload)
          .catch((err) => {
            logStructured('error', 'In-process status update job failed', {
              tenantId: payload.tenantId,
              metaMessageId: payload.metaMessageId,
              errorMessage: err instanceof Error ? err.message.slice(0, 240) : String(err),
            });
          })
          .finally(resolve);
      });
    });

    this.trackPromise(task);
  }

  async waitForIdle(): Promise<void> {
    while (this.activeTasks.size > 0) {
      await Promise.all(Array.from(this.activeTasks));
    }
  }

  async close(): Promise<void> {
    await this.waitForIdle();
    await Promise.all([
      this.inboundWorker?.close(),
      this.statusWorker?.close(),
      this.inboundQueue?.close(),
      this.statusQueue?.close(),
    ]);
    if (this.redisConnection) {
      await this.redisConnection.quit().catch(() => {});
      this.redisConnection = null;
    }
  }
}
