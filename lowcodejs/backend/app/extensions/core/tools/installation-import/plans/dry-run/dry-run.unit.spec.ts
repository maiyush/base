import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import ImportDryRunService from '#extensions/core/tools/installation-import/dry-run.service'
import { IntrospectionFake } from '#extensions/core/tools/installation-import/introspection.fake'
import MongoPlanResolverService from '#extensions/core/tools/installation-import/plan-resolver.service'
import type { PlanTable } from '#extensions/core/tools/installation-import/plan.types'
import { ImportConnectionMemoryRepository } from '#extensions/core/tools/installation-import/repositories/import-connection/import-connection.memory.repository'
import { ImportPlanMemoryRepository } from '#extensions/core/tools/installation-import/repositories/import-plan/import-plan.memory.repository'
import { SourceReaderContract } from '#extensions/core/tools/installation-import/source-reader.contract'
import ImportValueTransformService from '#extensions/core/tools/installation-import/value-transform.service'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  connectionStore,
  planResolver,
  saveConnection,
} from '#tests/installation-import-fixtures'

import InstallationImportPlanDryRunUseCase from './dry-run.use-case'

const ALICE = 'alice'

/** Only the definition: the dry-run reports it without reading a record. */
const CUSTOMERS: PlanTable = {
  source: { id: 'src-clientes', slug: 'clientes', collection: 'clientes' },
  target: { create: true, name: 'Clientes' },
  scope: 'table',
  fields: [],
}

type World = {
  readonly plans: ImportPlanMemoryRepository
  readonly connections: ImportConnectionMemoryRepository
  readonly introspection: IntrospectionFake
  readonly tables: TableMemoryRepository
}

function world(): World {
  const introspection = new IntrospectionFake()
  introspection.tables.set('clientes', {
    id: 'src-clientes',
    name: 'Clientes',
    slug: 'clientes',
    description: null,
    collection: 'clientes',
    fieldCount: 0,
    rowCount: 3,
    fields: [],
    samples: [],
  })
  return {
    plans: new ImportPlanMemoryRepository(),
    connections: new ImportConnectionMemoryRepository(),
    introspection,
    tables: new TableMemoryRepository(),
  }
}

/**
 * The real dry-run over the real resolver. No case reaches the source rows
 * (the plan tables are `scope: 'table'`), so the reader and the value
 * transform are empty doubles nobody calls.
 */
function setup(w: World): InstallationImportPlanDryRunUseCase {
  const dryRun = configureServiceTest({
    service: ImportDryRunService,
    mocks: [
      provide(MongoPlanResolverService, planResolver(w)),
      provide(SourceReaderContract, {}),
      provide(ImportValueTransformService, {}),
    ],
  })
  return configureServiceTest({
    service: InstallationImportPlanDryRunUseCase,
    mocks: [provide(ImportDryRunService, dryRun)],
  })
}

async function seedPlan(w: World, tables: PlanTable[]): Promise<string> {
  const connection = await saveConnection(
    connectionStore(w.connections),
    'legado',
    ALICE,
  )
  const plan = await w.plans.create({
    sourceConnectionId: connection._id,
    targetWorkspace: null,
    errorThreshold: 0,
    tables,
    suggestions: {},
    owner: ALICE,
  })
  return plan._id
}

describe('installation-import > plans > dry-run', () => {
  it('reports each table of the plan without touching the target', async () => {
    const w = world()
    const planId = await seedPlan(w, [CUSTOMERS])

    const result = await setup(w).execute({
      planId,
      actor: actorOf(ALICE),
      limit: 10,
    })

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value.issues).toEqual([])
    expect(result.value.tables).toEqual([
      expect.objectContaining({
        source: 'clientes',
        target: 'Clientes',
        willCreateTable: true,
        sampled: 0,
      }),
    ])
  })

  it('a plan with a structural problem answers 200 with the issues', async () => {
    const w = world()
    const planId = await seedPlan(w, [
      { ...CUSTOMERS, source: { ...CUSTOMERS.source, slug: 'sumida' } },
    ])

    const result = await setup(w).execute({
      planId,
      actor: actorOf(ALICE),
      limit: 10,
    })

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value.issues.map((issue) => issue.table)).toEqual(['sumida'])
    expect(result.value.tables).toEqual([])
  })

  it('answers 404 for the plan of another owner', async () => {
    const w = world()
    const planId = await seedPlan(w, [CUSTOMERS])

    const result = await setup(w).execute({
      planId,
      actor: actorOf('bob'),
      limit: 10,
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'IMPORT_PLAN_NOT_FOUND',
    })
  })

  it('answers 400 when the source cannot be read', async () => {
    const w = world()
    const planId = await seedPlan(w, [CUSTOMERS])
    w.introspection.unreachable = true

    const result = await setup(w).execute({
      planId,
      actor: actorOf(ALICE),
      limit: 10,
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'IMPORT_DRY_RUN_FAILED',
    })
  })
})
