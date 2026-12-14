import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import type { JobProgress } from '#extensions/core/tools/generate-test-data/generate-test-data.types'
import { GenerationJobRegistryContract } from '#extensions/core/tools/generate-test-data/generation-job-registry.contract'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import GenerateTestDataTestDataStatusUseCase from './status.use-case'

const ACME = { _id: 'ws-acme', dataDatabase: 'acme' }

const JOB: JobProgress = {
  status: 'processing',
  processed: 25,
  total: 75,
  error: null,
  owner: 'actor-1',
  workspace: ACME._id,
}

/** The job registry lives in Redis: answered at its contract, from a map. */
function setup(
  jobs: Record<string, JobProgress>,
): GenerateTestDataTestDataStatusUseCase {
  return configureServiceTest({
    service: GenerateTestDataTestDataStatusUseCase,
    mocks: [
      provide(GenerationJobRegistryContract, {
        getJob: async (jobId: string): Promise<JobProgress | undefined> =>
          jobs[jobId],
      }),
    ],
  })
}

function statusIn(
  jobs: Record<string, JobProgress>,
  actorId: string,
): ReturnType<GenerateTestDataTestDataStatusUseCase['execute']> {
  return TenantScope.runWithWorkspaceScope(ACME, () =>
    setup(jobs).execute({ jobId: 'job-1', actor: actorOf(actorId) }),
  )
}

describe('generate-test-data > status', () => {
  it('answers the progress to the owner, in the workspace of the job', async () => {
    const result = await statusIn({ 'job-1': JOB }, 'actor-1')

    expect(result.value).toEqual({
      jobId: 'job-1',
      status: 'processing',
      processed: 25,
      total: 75,
      percentage: 33,
      error: null,
    })
  })

  it('answers 0% for a job with nothing to do', async () => {
    const result = await statusIn({ 'job-1': { ...JOB, total: 0 } }, 'actor-1')

    expect(result.value).toMatchObject({ percentage: 0 })
  })

  it('answers 404 JOB_NOT_FOUND for an unknown job, another owner or another workspace', async () => {
    const unknown = await statusIn({}, 'actor-1')
    const stranger = await statusIn({ 'job-1': JOB }, 'actor-2')
    const elsewhere = await statusIn(
      { 'job-1': { ...JOB, workspace: 'ws-other' } },
      'actor-1',
    )

    for (const result of [unknown, stranger, elsewhere]) {
      expect(result.value).toMatchObject({ status: 404, code: 'JOB_NOT_FOUND' })
    }
  })
})
