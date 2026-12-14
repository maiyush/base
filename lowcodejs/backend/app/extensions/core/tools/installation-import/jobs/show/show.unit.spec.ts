import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { ImportJobMemoryRepository } from '#extensions/core/tools/installation-import/repositories/import-job/import-job.memory.repository'
import { ImportJobRepository } from '#extensions/core/tools/installation-import/repositories/import-job/import-job.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import InstallationImportJobShowUseCase from './show.use-case'

function setup(
  jobs: ImportJobMemoryRepository,
): InstallationImportJobShowUseCase {
  return configureServiceTest({
    service: InstallationImportJobShowUseCase,
    mocks: [provide(ImportJobRepository, jobs)],
  })
}

describe('installation-import > jobs > show', () => {
  it('answers the progress of the actor job with a preview of the failures', async () => {
    const jobs = new ImportJobMemoryRepository()
    const job = await jobs.createQueued({ planId: 'plan-1', userId: 'alice' })
    await jobs.patch(job._id, {
      status: 'running',
      processed: 2,
      failures: Array.from({ length: 25 }, (_, index) => ({
        table: 'clientes',
        sourceId: String(index),
        field: null,
        message: 'x',
      })),
      errorCount: 25,
    })

    const result = await setup(jobs).execute(job._id, actorOf('alice'))

    expect(result.value).toMatchObject({
      _id: job._id,
      planId: 'plan-1',
      status: 'running',
      processed: 2,
      errorCount: 25,
    })
    if (result.isRight()) expect(result.value.errors).toHaveLength(20)
  })

  it('answers 404 for the job of another user', async () => {
    const jobs = new ImportJobMemoryRepository()
    const job = await jobs.createQueued({ planId: 'plan-1', userId: 'alice' })

    const result = await setup(jobs).execute(job._id, actorOf('bob'))

    expect(result.value).toMatchObject({
      status: 404,
      code: 'IMPORT_JOB_NOT_FOUND',
    })
  })
})
