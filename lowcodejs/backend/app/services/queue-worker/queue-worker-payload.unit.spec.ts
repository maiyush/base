/// <reference types="vite/client" />
import { UnrecoverableError, type Job, type Worker } from 'bullmq'
import { describe, expect, it } from 'vitest'

import type { z } from '#core/validator'
import { ImportJobProcessValidator } from '#extensions/core/tools/installation-import/import-queue.contract'
import { CsvImportJobProcessValidator } from '#services/csv-import-queue/csv-import-queue.contract'
import { RowFileBatchJobProcessValidator } from '#services/file-batch-queue/file-batch-queue.contract'
import { FileImportJobProcessValidator } from '#services/file-import-queue/file-import-queue.contract'
import { MailJobProcessValidator } from '#services/mail-queue/mail-queue.contract'
import { QueueWorkerBase } from '#services/queue-worker/queue-worker.service'
import {
  CleanupJobProcessValidator,
  MigrateJobProcessValidator,
} from '#services/storage-migration-queue/storage-migration-queue.contract'
import { OptimizeJobProcessValidator } from '#services/storage-optimization-queue/storage-optimization-queue.contract'

/**
 * The job payload arrives from Redis as JSON and the BullMQ generic proves
 * nothing about it. The worker checks it at the entry: a payload outside the format fails the
 * job instead of going on with `undefined` where the code expects the plan or the id.
 */

/** Only exposes `payloadOf`; no worker starts. */
class ProbeWorker extends QueueWorkerBase<unknown> {
  protected createWorker(): Worker<unknown> {
    throw new Error('o spec nao sobe worker')
  }

  check<Schema extends z.ZodType>(
    validator: Schema,
    data: unknown,
  ): z.infer<Schema> {
    const job: Pick<Job<unknown>, 'id' | 'name' | 'data'> = {
      id: '7',
      name: 'import',
      data,
    }
    return this.payloadOf(validator, job)
  }
}

const probe = new ProbeWorker()

describe('queue-worker > job payload checked at the entry', () => {
  it('accepts the payload the queue writes, with the installation plan', async () => {
    const payload = probe.check(CsvImportJobProcessValidator, {
      slug: 'clientes',
      actorUserId: 'u1',
      csvContent: 'a,b\n1,2',
      workspace: null,
    })

    expect(payload).toEqual({
      slug: 'clientes',
      actorUserId: 'u1',
      // A job enqueued before the owner language falls into the base language.
      locale: 'pt-BR',
      csvContent: 'a,b\n1,2',
      workspace: null,
    })
  })

  it("keeps the owner's language and refuses one outside the list", async () => {
    const job = { batchId: 'b1', actorUserId: 'u1', workspace: null }

    const payload = probe.check(RowFileBatchJobProcessValidator, {
      ...job,
      locale: 'es',
    })
    expect(payload.locale).toBe('es')

    expect(() =>
      probe.check(RowFileBatchJobProcessValidator, { ...job, locale: 'fr' }),
    ).toThrowError(/locale/)
  })

  it('keeps the storage prefix as it came (empty is the same as absent for the scope)', () => {
    const payload = probe.check(RowFileBatchJobProcessValidator, {
      batchId: 'b1',
      actorUserId: 'u1',
      workspace: { _id: 'w1', dataDatabase: 'data_w1', storagePrefix: '' },
    })

    expect(payload.workspace).toEqual({
      _id: 'w1',
      dataDatabase: 'data_w1',
      storagePrefix: '',
    })
  })

  it('fails the job without the plan, with the message in pt-BR', async () => {
    expect(() =>
      probe.check(FileImportJobProcessValidator, {
        importId: 'i1',
        actorUserId: 'u1',
      }),
    ).toThrowError(/^Payload inválido no job 7 \(import\):.*workspace/)
  })

  it('accepts a job enqueued before the rename, with userId', async () => {
    const payload = probe.check(RowFileBatchJobProcessValidator, {
      batchId: 'b1',
      userId: 'u1',
      workspace: null,
    })

    expect(payload.actorUserId).toBe('u1')
  })

  it('fails without retry: the same JSON never becomes valid', async () => {
    expect(() =>
      probe.check(FileImportJobProcessValidator, { importId: 'i1' }),
    ).toThrow(UnrecoverableError)
  })
})

describe('queue-worker > payload of every worker checked (1.26)', () => {
  it('email: accepts what the queue writes', async () => {
    const payload = probe.check(MailJobProcessValidator, {
      template: 'notification',
      sealed: 'enc:v2:a:b:c',
      subject: 'Aviso',
      workspace: null,
    })

    expect(payload.template).toBe('notification')
    expect(payload.sealed).toBe('enc:v2:a:b:c')
  })

  it('email: refuses a template outside the list (EJS runs it as a path)', async () => {
    expect(() =>
      probe.check(MailJobProcessValidator, {
        template: '../../../tmp/evil',
        sealed: 'enc:v2:a:b:c',
        subject: 'x',
      }),
    ).toThrowError(/Payload inválido.*template/)
  })

  it('email: refuses a sealed envelope that is not text', async () => {
    expect(() =>
      probe.check(MailJobProcessValidator, {
        template: 'notification',
        sealed: { $ne: null },
        subject: 'x',
      }),
    ).toThrowError(/Payload inválido/)
  })

  it('optimization: a job queued before the plane capture still runs', async () => {
    const payload = probe.check(OptimizeJobProcessValidator, {
      storageId: 's1',
    })

    expect(payload).toEqual({ storageId: 's1' })
  })

  it('optimization: refuses a job without the storage id', async () => {
    expect(() =>
      probe.check(OptimizeJobProcessValidator, { storageId: 7 }),
    ).toThrowError(/storageId/)
  })

  it('migration: refuses an unknown driver and accepts the cleanup it writes', async () => {
    expect(() =>
      probe.check(MigrateJobProcessValidator, {
        source_driver: 'local',
        target_driver: 'ftp',
        file_ids: ['f1'],
        concurrency: 2,
        workspace: null,
      }),
    ).toThrowError(/target_driver/)

    const cleanup = probe.check(CleanupJobProcessValidator, {
      driver_to_clear: 's3',
      file_ids: ['f1', 'f2'],
      workspace: { _id: 'w1', dataDatabase: 'data_w1' },
    })
    expect(cleanup.file_ids).toEqual(['f1', 'f2'])
  })

  it('installation import: a job queued with userId keeps its actor', async () => {
    const payload = probe.check(ImportJobProcessValidator, {
      jobId: 'j1',
      planId: 'p1',
      userId: 'u1',
      workspace: null,
    })

    expect(payload.actorUserId).toBe('u1')
  })
})
