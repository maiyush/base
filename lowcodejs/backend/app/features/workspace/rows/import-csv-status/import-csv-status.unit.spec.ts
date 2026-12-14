import type { Actor } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { CsvImportQueueContract } from '#services/csv-import-queue/csv-import-queue.contract'
import { CsvImportQueueFake } from '#services/csv-import-queue/csv-import-queue.fake'
import { CSV_IMPORT_NAMESPACE } from '#services/csv-import-socket/csv-import-socket.contract'
import { JobResultContract } from '#services/job-result/job-result.contract'
import { JobResultFake } from '#services/job-result/job-result.fake'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import WorkspaceRowImportCsvStatusUseCase from './import-csv-status.use-case'

const WORKSPACE = { _id: 'ws-1', dataDatabase: 'lowcode_ws_1' }

type World = {
  readonly queue: CsvImportQueueFake
  readonly results: JobResultFake
  readonly jobId: string
}

/** A CSV import of `u-1` on `clientes` of `ws-1`, still running. */
async function world(): Promise<World> {
  const queue = new CsvImportQueueFake()
  const jobId = await queue.enqueue({
    slug: 'clientes',
    actorUserId: 'u-1',
    locale: 'pt-BR',
    csvContent: 'nome\nAna',
    workspace: WORKSPACE,
  })
  return { queue, results: new JobResultFake(), jobId }
}

function setup(w: World): WorkspaceRowImportCsvStatusUseCase {
  return configureServiceTest({
    service: WorkspaceRowImportCsvStatusUseCase,
    mocks: [
      provide(CsvImportQueueContract, w.queue),
      provide(JobResultContract, w.results),
    ],
  })
}

function statusOf(
  w: World,
  change: Partial<{
    slug: string
    actor: Actor
    workspaceId: string | null
  }> = {},
): ReturnType<WorkspaceRowImportCsvStatusUseCase['execute']> {
  return setup(w).execute({
    slug: 'clientes',
    jobId: w.jobId,
    actor: actorOf('u-1'),
    workspaceId: WORKSPACE._id,
    ...change,
  })
}

describe('rows > import-csv-status', () => {
  it('answers processing while the job has no final event', async () => {
    const result = await statusOf(await world())

    expect(result.value).toEqual({ status: 'processing', result: null })
  })

  it('answers the final event the worker stored', async () => {
    const w = await world()
    await w.results.save(
      CSV_IMPORT_NAMESPACE,
      w.jobId,
      { kind: 'completed', event: { imported: 1 } },
      60_000,
    )

    const result = await statusOf(w)

    expect(result.value).toEqual({
      status: 'completed',
      result: { imported: 1 },
    })
  })

  it.each([
    ['of another account', { actor: actorOf('u-2') }],
    ['of another table', { slug: 'pedidos' }],
    ['of another plane', { workspaceId: null }],
  ])('answers 404 for the job %s', async (_, change) => {
    const result = await statusOf(await world(), change)

    expect(result.value).toMatchObject({
      status: 404,
      code: 'CSV_IMPORT_NOT_FOUND',
    })
  })

  it('answers 404 for a job the queue no longer has', async () => {
    const w = await world()

    const result = await setup(w).execute({
      slug: 'clientes',
      jobId: 'sumido',
      actor: actorOf('u-1'),
      workspaceId: WORKSPACE._id,
    })

    expect(result.value).toMatchObject({ status: 404 })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const w = await world()
    const failing = new (class extends JobResultFake {
      override read(): Promise<never> {
        return Promise.reject(new Error('redis down'))
      }
    })()

    const result = await statusOf({ ...w, results: failing })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_IMPORT_CSV_STATUS_ERROR',
    })
  })
})
