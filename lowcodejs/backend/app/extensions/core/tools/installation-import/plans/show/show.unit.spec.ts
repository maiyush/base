import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { ImportPlanMemoryRepository } from '#extensions/core/tools/installation-import/repositories/import-plan/import-plan.memory.repository'
import { ImportPlanRepository } from '#extensions/core/tools/installation-import/repositories/import-plan/import-plan.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import InstallationImportPlanShowUseCase from './show.use-case'

function setup(
  plans: ImportPlanMemoryRepository,
): InstallationImportPlanShowUseCase {
  return configureServiceTest({
    service: InstallationImportPlanShowUseCase,
    mocks: [provide(ImportPlanRepository, plans)],
  })
}

describe('installation-import > plans > show', () => {
  it('answers the owner plan and 404 for anyone else', async () => {
    const plans = new ImportPlanMemoryRepository()
    const plan = await TenantScope.runInInstallationScope(() =>
      plans.create({
        sourceConnectionId: 'connection-1',
        targetWorkspace: null,
        errorThreshold: 10,
        tables: [],
        suggestions: {},
        owner: 'alice',
      }),
    )

    const own = await TenantScope.runInInstallationScope(() =>
      setup(plans).execute(plan._id, actorOf('alice')),
    )
    const foreign = await TenantScope.runInInstallationScope(() =>
      setup(plans).execute(plan._id, actorOf('bob')),
    )

    expect(own.value).toMatchObject({ _id: plan._id, errorThreshold: 10 })
    expect(foreign.value).toMatchObject({
      status: 404,
      code: 'IMPORT_PLAN_NOT_FOUND',
    })
  })
})
