import { Json } from '@lowcodejs/shared'
import { UnrecoverableError, Worker, type Job } from 'bullmq'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import { UserRepository } from '#repositories/user/user.repository'
import { MailContract } from '#services/mail/mail.contract'
import MailJobService from '#services/mail-job/mail-job.service'
import { QueueWorkerBase } from '#services/queue-worker/queue-worker.service'
import { RedisContract } from '#services/redis/redis.contract'
import { Env } from '#start/env'

import { MailWorkerContract } from './mail-worker.contract'
import {
  MAIL_JOB,
  MAIL_QUEUE_NAME,
  MailJobProcessValidator,
  type MailJobProcessPayload,
} from '../mail-queue/mail-queue.contract'

@Service()
export default class MailWorkerService
  extends QueueWorkerBase<unknown>
  implements MailWorkerContract
{
  constructor(
    private readonly emailService: MailContract,
    private readonly redis: RedisContract,
    private readonly jobs: MailJobService,
    private readonly users: UserRepository,
  ) {
    super()
  }

  protected createWorker(): Worker<unknown> {
    const worker = new Worker<unknown>(
      MAIL_QUEUE_NAME,
      async (job: Job<unknown>): Promise<void> => {
        if (job.name !== MAIL_JOB.SEND) {
          logger.warn(`[EmailWorker] Job desconhecido: ${job.name}`)
          return
        }

        const payload = this.payloadOf(MailJobProcessValidator, job)
        // The environment came along in the payload: the SMTP comes from its Setting. Without
        // an environment (authentication flow) it falls back to the installation one.
        await TenantScope.runInPlane(payload.workspace, () =>
          this.send(payload),
        )
      },
      {
        connection: this.redis.createQueueConnection(),
        prefix: this.redis.queuePrefix(),
        concurrency: Env.EMAIL_WORKER_CONCURRENCY,
      },
    )

    this.logLifecycle(worker, 'EmailWorker')

    return worker
  }

  /** The addresses whose account (when the job names it) is still active. */
  private async stillActive(
    to: ReadonlyArray<string>,
    ids: ReadonlyArray<string> | undefined,
  ): Promise<string[]> {
    if (!ids) return [...to]

    const kept: string[] = []
    for (const [index, address] of to.entries()) {
      const id = ids[index]
      if (!id || (await this.users.findActiveById(id))) kept.push(address)
    }
    return kept
  }

  private async send(payload: MailJobProcessPayload): Promise<void> {
    const { template, subject, from, locale } = payload

    const opened = this.jobs.open(payload)
    if (!opened) {
      throw new UnrecoverableError('[EmailWorker] Envelope do email nao abre')
    }
    const data = Json.objectFrom(opened.data)
    if (!data) {
      throw new UnrecoverableError('[EmailWorker] Contexto de email invalido')
    }

    // The job re-reads who is still an account before acting: whoever was trashed
    // between the enqueue and now gets nothing (`backend.md` §5.7 item 13).
    const to = await this.stillActive(opened.to, payload.recipientIds)
    if (to.length === 0) {
      logger.info('[EmailWorker] Sem destinatario ativo: email descartado')
      return
    }

    const body = await this.emailService.buildTemplate({
      template,
      data,
      locale,
    })
    const result = await this.emailService.sendEmail({
      to,
      subject,
      body,
      from,
    })

    if (!result.success) {
      const message = `[EmailWorker] Falha ao enviar email: ${result.message ?? 'erro desconhecido'}`
      // An unconfigured SMTP went through the 3 attempts with backoff, and only the
      // configuration solves it. Doc: docs.bullmq.io/patterns/stop-retrying-jobs.
      if (result.retryable === false) throw new UnrecoverableError(message)
      throw new Error(message)
    }
  }
}
