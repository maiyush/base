import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { createIsolatedPair } from '#tests/auth-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'

import { ImportTestHelpers } from './test/helpers.import'

/**
 * Isolation of the import job between environments, at the model.
 *
 * The job was global to the installation. It keeps `failures[]`, and each failure carries
 * the value of the field that came from the source installation. The routes that read
 * it (`jobs/show`, `jobs/report`) cover their own 404 across environments; what is left
 * here is the stamp every one of them depends on.
 */
describe('E2E Import Job Isolation', () => {
  beforeEach(async () => {
    await ImportTestHelpers.reset()
  })

  it('the job is born stamped with the environment of whoever created it', async () => {
    const { alpha } = await createIsolatedPair('import-job', [
      'USE_INSTALLATION_IMPORT',
    ])
    const jobId = await ImportTestHelpers.seedJob(alpha)

    const stored = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      orFail(stores.importJobs.collection().findOne({ _id: jobId })),
    )

    expect(String(stored.workspace)).toBe(alpha.workspace._id)
  })
})
