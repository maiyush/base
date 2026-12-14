import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { ImportQueueContract } from '#extensions/core/tools/installation-import/import-queue.contract'
import { ImportQueueFake } from '#extensions/core/tools/installation-import/import-queue.fake'
import { IntrospectionFake } from '#extensions/core/tools/installation-import/introspection.fake'
import MongoPlanResolverService from '#extensions/core/tools/installation-import/plan-resolver.service'
import type { PlanTable } from '#extensions/core/tools/installation-import/plan.types'
import { ImportConnectionMemoryRepository } from '#extensions/core/tools/installation-import/repositories/import-connection/import-connection.memory.repository'
import { ImportJobMemoryRepository } from '#extensions/core/tools/installation-import/repositories/import-job/import-job.memory.repository'
import { ImportJobRepository } from '#extensions/core/tools/installation-import/repositories/import-job/import-job.repository'
import { ImportPlanMemoryRepository } from '#extensions/core/tools/installation-import/repositories/import-plan/import-plan.memory.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  connectionStore,
  planResolver,
  saveConnection,
} from '#tests/installation-import-fixtures'

import InstallationImportJobStartUseCase from './start.use-case'

const ALICE = 'alice'

const WORKSPACE = { _id: 'ws-1', dataDatabase: 'lowcode_ws_1' } as const

/** A table of the plan the source no longer has. */
const GONE_TABLE: PlanTable = {
  source: { id: 'src-1', slug: 'sumida', collection: 'sumida' },
  target: { create: true, name: 'Sumida' },
  scope: 'table',
  fields: [],
}

type World = {
  readonly plans: ImportPlanMemoryRepository
  readonly connections: ImportConnectionMemoryRepository
  readonly introspection: IntrospectionFake
  readonly tables: TableMemoryRepository
  readonly jobs: ImportJobRepository
  readonly queue: ImportQueueFake
}

function world(
  jobs: ImportJobRepository = new ImportJobMemoryRepository(),
): World {
  return {
    plans: new ImportPlanMemoryRepository(),
    connections: new ImportConnectionMemoryRepository(),
    introspection: new IntrospectionFake(),
    tables: new TableMemoryRepository(),
    jobs,
    queue: new ImportQueueFake(),
  }
}

function setup(w: World): InstallationImportJobStartUseCase {
  return configureServiceTest({
    service: InstallationImportJobStartUseCase,
    mocks: [
      provide(MongoPlanResolverService, planResolver(w)),
      provide(ImportQueueContract, w.queue),
      provide(ImportJobRepository, w.jobs),
    ],
  })
}

/** A plan of Alice over a live connection, with the given tables. */
async function seedPlan(
  w: World,
  tables: PlanTable[] = [],
  targetWorkspace: string | null = null,
): Promise<string> {
  const connection = await saveConnection(
    connectionStore(w.connections),
    'legado',
    ALICE,
  )
  const plan = await w.plans.create({
    sourceConnectionId: connection._id,
    targetWorkspace,
    errorThreshold: 0,
    tables,
    suggestions: {},
    owner: ALICE,
  })
  return plan._id
}

describe('installation-import > jobs > start', () => {
  it('creates the queued job and enqueues it in the installation plane', async () => {
    const w = world()
    const planId = await seedPlan(w)

    const result = await TenantScope.runInInstallationScope(() =>
      setup(w).execute({ planId, actor: actorOf(ALICE) }),
    )

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value.status).toBe('queued')
    expect(w.queue.enqueued).toEqual([
      expect.objectContaining({
        jobId: result.value.jobId,
        planId,
        actorUserId: ALICE,
        workspace: null,
      }),
    ])
  })

  it('the job carries the workspace the request runs in', async () => {
    const w = world()
    const planId = await seedPlan(w, [], WORKSPACE._id)

    await TenantScope.runWithWorkspaceScope(WORKSPACE, () =>
      setup(w).execute({ planId, actor: actorOf(ALICE) }),
    )

    expect(w.queue.enqueued.map((job) => job.workspace?._id)).toEqual([
      WORKSPACE._id,
    ])
  })

  it('answers 404 for the plan of another owner and enqueues nothing', async () => {
    const w = world()
    const planId = await seedPlan(w)

    const result = await setup(w).execute({ planId, actor: actorOf('bob') })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'IMPORT_PLAN_NOT_FOUND',
    })
    expect(w.queue.enqueued).toEqual([])
  })

  it('answers 400 with the issue of each table and enqueues nothing', async () => {
    const w = world()
    const planId = await seedPlan(w, [GONE_TABLE])

    const result = await setup(w).execute({ planId, actor: actorOf(ALICE) })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'IMPORT_PLAN_INVALID',
    })
    if (result.isLeft())
      expect(Object.keys(result.value.errors ?? {})).toEqual([
        'sumida.Não informado',
      ])
    expect(w.queue.enqueued).toEqual([])
  })

  it('answers its own 500 when the job cannot be recorded', async () => {
    const failing = new (class extends ImportJobMemoryRepository {
      override createQueued(): Promise<never> {
        return Promise.reject(new Error('mongo down'))
      }
    })()
    const w = world(failing)
    const planId = await seedPlan(w)

    const result = await TenantScope.runInInstallationScope(() =>
      setup(w).execute({ planId, actor: actorOf(ALICE) }),
    )

    expect(result.value).toMatchObject({
      status: 500,
      code: 'IMPORT_APPLY_ERROR',
    })
    expect(w.queue.enqueued).toEqual([])
  })
})
