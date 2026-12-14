import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import type { MigrationPlanView } from '#extensions/core/tools/installation-import/plan.types'
import { ImportPlanRepository } from '#extensions/core/tools/installation-import/repositories/import-plan/import-plan.repository'
import type { PlanPatch } from '#extensions/core/tools/installation-import/repositories/import-plan/import-plan.repository'
import PermissionService from '#services/permission/permission.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import InstallationImportPlanUpdateUseCase from './update.use-case'

/**
 * F7-11: `InstallationImportPlanUpdateUseCase` wrote straight to the `ImportPlan` collection,
 * repeating the filter (owner, trash, environment) that `PlanStore` claims to be the
 * plan's funnel. The write goes through the store, along with the read.
 */
const VIEW: MigrationPlanView = {
  _id: 'plan-1',
  sourceConnectionId: 'connection-1',
  targetWorkspace: null,
  mode: 'merge',
  errorThreshold: 0,
  tables: [],
  suggestions: {},
  createdAt: '2026-10-19T00:00:00.000Z',
  updatedAt: '2026-10-19T00:00:00.000Z',
}

type Call = { id: string; ownerId: string; patch: PlanPatch }

function build(updated: MigrationPlanView | null): {
  useCase: InstallationImportPlanUpdateUseCase
  calls: Call[]
} {
  const calls: Call[] = []
  const useCase = configureServiceTest({
    service: InstallationImportPlanUpdateUseCase,
    mocks: [
      provide(ImportPlanRepository, {
        load: async (): Promise<null> => null,
        view: async (): Promise<MigrationPlanView> => VIEW,
        update: async (
          id: string,
          ownerId: string,
          patch: PlanPatch,
        ): Promise<MigrationPlanView | null> => {
          calls.push({ id, ownerId, patch })
          return updated
        },
      }),
      // Without `target.id` in the body, no table is checked.
      provide(PermissionService, {}),
    ],
  })
  return { useCase, calls }
}

describe('InstallationImportPlanUpdateUseCase', () => {
  it('writes through the store, with the plan owner', async () => {
    const { useCase, calls } = build({ ...VIEW, errorThreshold: 5 })

    const result = await useCase.execute({
      id: 'plan-1',
      body: { errorThreshold: 5 },
      actor: actorOf('user-1'),
    })

    expect(calls).toEqual([
      { id: 'plan-1', ownerId: 'user-1', patch: { errorThreshold: 5 } },
    ])
    expect(result.isRight()).toBe(true)
    if (result.isRight()) expect(result.value.errorThreshold).toBe(5)
  })

  it('404 when the store does not find the plan to write', async () => {
    const { useCase } = build(null)

    const result = await useCase.execute({
      id: 'plan-1',
      body: { errorThreshold: 5 },
      actor: actorOf('user-1'),
    })

    expect(result.isLeft()).toBe(true)
    if (result.isLeft()) expect(result.value.code).toBe('IMPORT_PLAN_NOT_FOUND')
  })
})
