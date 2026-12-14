import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { stores } from '#tests/stores-fixtures'

import { ImportJobMemoryRepository } from './import-job.memory.repository'
import ImportJobMongoRepository from './import-job.mongo.repository'
import type { ImportJobRepository } from './import-job.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): ImportJobRepository =>
    getInstanceByToken<ImportJobRepository>(ImportJobMongoRepository),
  memory: (): ImportJobRepository => new ImportJobMemoryRepository(),
} satisfies Record<string, () => ImportJobRepository>

const PLAN = new ObjectId().toHexString()
const ALICE = new ObjectId().toHexString()
const BOB = new ObjectId().toHexString()

describe.each(Object.entries(IMPLEMENTATIONS))(
  'ImportJobRepository (%s)',
  (_name, make) => {
    let jobs: ImportJobRepository

    beforeEach(async () => {
      await stores.importJobs.collection().deleteMany({})
      jobs = make()
    })

    function inPlane<T>(callback: () => Promise<T>): Promise<T> {
      return TenantScope.runInInstallationScope(callback)
    }

    it('createQueued then findOwned, and nothing for another user', async () => {
      const job = await inPlane(() =>
        jobs.createQueued({ planId: PLAN, userId: ALICE }),
      )

      expect(
        await inPlane(() => jobs.findOwned(String(job._id), ALICE)),
      ).toMatchObject({
        planId: PLAN,
        userId: ALICE,
        status: 'queued',
        phase: 'queued',
        processed: 0,
        failures: [],
      })
      expect(
        await inPlane(() => jobs.findOwned(String(job._id), BOB)),
      ).toBeNull()
    })

    it('patch writes the progress of the job', async () => {
      const job = await inPlane(() =>
        jobs.createQueued({ planId: PLAN, userId: ALICE }),
      )

      await inPlane(() =>
        jobs.patch(String(job._id), {
          status: 'failed',
          processed: 3,
          failures: [
            { table: 'clientes', sourceId: null, field: null, message: 'x' },
          ],
          errorCount: 1,
        }),
      )

      expect(
        await inPlane(() => jobs.findOwned(String(job._id), ALICE)),
      ).toMatchObject({
        status: 'failed',
        processed: 3,
        errorCount: 1,
        failures: [{ table: 'clientes', message: 'x' }],
      })
    })
  },
)
