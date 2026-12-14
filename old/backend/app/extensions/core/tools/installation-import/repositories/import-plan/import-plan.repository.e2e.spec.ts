import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { stores } from '#tests/stores-fixtures'

import { ImportPlanMemoryRepository } from './import-plan.memory.repository'
import ImportPlanMongoRepository from './import-plan.mongo.repository'
import type { ImportPlanRepository } from './import-plan.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): ImportPlanRepository =>
    getInstanceByToken<ImportPlanRepository>(ImportPlanMongoRepository),
  memory: (): ImportPlanRepository => new ImportPlanMemoryRepository(),
} satisfies Record<string, () => ImportPlanRepository>

const CONNECTION = new ObjectId().toHexString()
const ALICE = new ObjectId().toHexString()
const BOB = new ObjectId().toHexString()
const ALPHA = { _id: new ObjectId().toHexString(), dataDatabase: 'alpha' }

describe.each(Object.entries(IMPLEMENTATIONS))(
  'ImportPlanRepository (%s)',
  (_name, make) => {
    let plans: ImportPlanRepository

    beforeEach(async () => {
      await stores.importPlans.collection().deleteMany({})
      plans = make()
    })

    function createIn(
      workspace: string | null,
    ): ReturnType<ImportPlanRepository['create']> {
      return plans.create({
        sourceConnectionId: CONNECTION,
        targetWorkspace: workspace,
        errorThreshold: 10,
        tables: [],
        suggestions: {},
        owner: ALICE,
      })
    }

    it('create then view and load, only for the owner', async () => {
      const created = await TenantScope.runInInstallationScope(() =>
        createIn(null),
      )

      const view = await TenantScope.runInInstallationScope(() =>
        plans.view(created._id, ALICE),
      )
      const load = await TenantScope.runInInstallationScope(() =>
        plans.load(created._id, ALICE),
      )

      expect(view).toMatchObject({
        _id: created._id,
        sourceConnectionId: CONNECTION,
        targetWorkspace: null,
        mode: 'merge',
        errorThreshold: 10,
        tables: [],
        suggestions: {},
      })
      expect(load).toEqual({
        _id: created._id,
        sourceConnectionId: CONNECTION,
        targetWorkspace: null,
        mode: 'merge',
        errorThreshold: 10,
        tables: [],
      })
      expect(
        await TenantScope.runInInstallationScope(() =>
          plans.view(created._id, BOB),
        ),
      ).toBeNull()
    })

    it('reads a plan only in the plane it imports into', async () => {
      const created = await TenantScope.runWithWorkspaceScope(ALPHA, () =>
        createIn(ALPHA._id),
      )

      expect(
        await TenantScope.runWithWorkspaceScope(ALPHA, () =>
          plans.view(created._id, ALICE),
        ),
      ).not.toBeNull()
      expect(
        await TenantScope.runInInstallationScope(() =>
          plans.view(created._id, ALICE),
        ),
      ).toBeNull()
    })

    it('update writes the patch through the same cut', async () => {
      const created = await TenantScope.runInInstallationScope(() =>
        createIn(null),
      )

      const updated = await TenantScope.runInInstallationScope(() =>
        plans.update(created._id, ALICE, { errorThreshold: 3 }),
      )
      const foreign = await TenantScope.runInInstallationScope(() =>
        plans.update(created._id, BOB, { errorThreshold: 99 }),
      )

      expect(updated).toMatchObject({ errorThreshold: 3 })
      expect(foreign).toBeNull()
    })
  },
)
