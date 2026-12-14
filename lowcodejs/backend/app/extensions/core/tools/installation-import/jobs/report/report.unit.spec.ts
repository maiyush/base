import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { ImportJobMemoryRepository } from '#extensions/core/tools/installation-import/repositories/import-job/import-job.memory.repository'
import { ImportJobRepository } from '#extensions/core/tools/installation-import/repositories/import-job/import-job.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import InstallationImportJobReportUseCase from './report.use-case'

function setup(
  jobs: ImportJobMemoryRepository,
): InstallationImportJobReportUseCase {
  return configureServiceTest({
    service: InstallationImportJobReportUseCase,
    mocks: [provide(ImportJobRepository, jobs)],
  })
}

describe('installation-import > jobs > report', () => {
  it('answers every stored failure and whether the list was cut', async () => {
    const jobs = new ImportJobMemoryRepository()
    const job = await jobs.createQueued({ planId: 'plan-1', userId: 'alice' })
    await jobs.patch(job._id, {
      status: 'completed',
      failures: [
        { table: 'clientes', sourceId: '1', field: 'email', message: 'x' },
      ],
      errorCount: 3,
    })

    const result = await setup(jobs).execute(job._id, actorOf('alice'))

    expect(result.value).toMatchObject({
      jobId: job._id,
      status: 'completed',
      errorCount: 3,
      truncated: true,
    })
    if (result.isRight()) expect(result.value.rows).toHaveLength(1)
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
