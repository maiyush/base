import { TABLE_ID_DENIAL } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { left, right } from '#core/either'
import { TenantScope } from '#core/tenant-scope'
import { TableFactory } from '#database/factories/table.factory'
import CascadeAutoMatchService from '#extensions/core/tools/installation-import/auto-match.service'
import MongoConnectionStoreService from '#extensions/core/tools/installation-import/connection-store.service'
import DiffPlanService from '#extensions/core/tools/installation-import/diff-plan.service'
import { IntrospectionContract } from '#extensions/core/tools/installation-import/introspection.contract'
import { IntrospectionFake } from '#extensions/core/tools/installation-import/introspection.fake'
import type { SourceTable } from '#extensions/core/tools/installation-import/ir.types'
import { ImportConnectionMemoryRepository } from '#extensions/core/tools/installation-import/repositories/import-connection/import-connection.memory.repository'
import { ImportPlanMemoryRepository } from '#extensions/core/tools/installation-import/repositories/import-plan/import-plan.memory.repository'
import { ImportPlanRepository } from '#extensions/core/tools/installation-import/repositories/import-plan/import-plan.repository'
import FieldTypeCompatService from '#extensions/core/tools/installation-import/type-compat.service'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import PermissionService from '#services/permission/permission.service'
import SlugService from '#services/slug/slug.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  connectionStore,
  saveConnection,
} from '#tests/installation-import-fixtures'

import InstallationImportPlanCreateUseCase from './create.use-case'

const ALICE = 'alice'

/** The target table the actor may write; `tbl-proibida` it may not. */
const CUSTOMERS = TableFactory.makeTable({
  _id: 'tbl-clientes',
  name: 'Clientes',
  slug: 'clientes',
})
const PROIBIDA = TableFactory.makeTable({
  _id: 'tbl-proibida',
  name: 'Pedidos',
  slug: 'pedidos',
})

function sourceTable(slug: string, name: string): SourceTable {
  return {
    id: `src-${slug}`,
    name,
    slug,
    description: null,
    collection: slug,
    fieldCount: 0,
    rowCount: 0,
    fields: [],
    samples: [],
  }
}

type World = {
  readonly connections: ImportConnectionMemoryRepository
  readonly introspection: IntrospectionFake
  readonly plans: ImportPlanRepository
  readonly tables: TableMemoryRepository
}

function world(
  plans: ImportPlanRepository = new ImportPlanMemoryRepository(),
): World {
  const introspection = new IntrospectionFake()
  introspection.tables.set('clientes', sourceTable('clientes', 'Clientes'))
  introspection.tables.set('pedidos', sourceTable('pedidos', 'Pedidos'))
  const tables = new TableMemoryRepository()
  tables.seed(CUSTOMERS)
  tables.seed(PROIBIDA)
  return {
    connections: new ImportConnectionMemoryRepository(),
    introspection,
    plans,
    tables,
  }
}

/**
 * The real store, builder, auto-match and type check; the legacy source is
 * the `IntrospectionFake`. The permission answers at the boundary: field and
 * row creation only on `CLIENTES`.
 */
function setup(w: World): InstallationImportPlanCreateUseCase {
  const slug = configureServiceTest({
    service: SlugService,
    mocks: [provide(DateContract, new DateFake(new Date()))],
  })
  const autoMatch = configureServiceTest({
    service: CascadeAutoMatchService,
    mocks: [provide(SlugService, slug)],
  })
  const typeCompat = configureServiceTest({ service: FieldTypeCompatService })
  return configureServiceTest({
    service: InstallationImportPlanCreateUseCase,
    mocks: [
      provide(MongoConnectionStoreService, connectionStore(w.connections)),
      provide(IntrospectionContract, w.introspection),
      provide(CascadeAutoMatchService, autoMatch),
      provide(
        DiffPlanService,
        configureServiceTest({
          service: DiffPlanService,
          mocks: [
            provide(CascadeAutoMatchService, autoMatch),
            provide(FieldTypeCompatService, typeCompat),
            provide(SlugService, slug),
          ],
        }),
      ),
      provide(PermissionService, {
        accessToTableId: async (input: { readonly tableId: string }) => {
          if (input.tableId === CUSTOMERS._id) return right(CUSTOMERS)
          return left(TABLE_ID_DENIAL.TABLE_NOT_FOUND)
        },
      }),
      provide(ImportPlanRepository, w.plans),
      provide(TableRepository, w.tables),
    ],
  })
}

type Requested = {
  source: string
  targetTableId?: string | null
  createName?: string | null
  scope: 'table' | 'table+fields' | 'full'
  filter?: string | null
}

async function create(
  w: World,
  requested: Requested[],
  options: { actor?: string; connectionId?: string } = {},
): ReturnType<InstallationImportPlanCreateUseCase['execute']> {
  const connection = await saveConnection(
    connectionStore(w.connections),
    'legado',
    ALICE,
  )
  return TenantScope.runInInstallationScope(() =>
    setup(w).execute({
      sourceConnectionId: options.connectionId ?? connection._id,
      errorThreshold: 10,
      tables: requested,
      actor: actorOf(options.actor ?? ALICE),
    }),
  )
}

describe('installation-import > plans > create', () => {
  it('saves the plan, matching the source table to the writable target', async () => {
    const w = world()

    const result = await create(w, [{ source: 'clientes', scope: 'full' }])

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value.tables.map((table) => table.target)).toEqual([
      { id: CUSTOMERS._id },
    ])
    expect(await w.plans.view(result.value._id, ALICE)).toMatchObject({
      errorThreshold: 10,
      targetWorkspace: null,
    })
  })

  it('a table the actor cannot write is not a target: the plan creates one', async () => {
    const w = world()

    const result = await create(w, [{ source: 'pedidos', scope: 'table' }])

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value.tables.map((table) => table.target)).toEqual([
      { create: true, name: 'Pedidos' },
    ])
  })

  it('answers 404 for a connection of another owner', async () => {
    const w = world()

    const result = await create(w, [{ source: 'clientes', scope: 'full' }], {
      actor: 'bob',
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'IMPORT_CONNECTION_NOT_FOUND',
    })
  })

  it('answers 400 when the source cannot be read', async () => {
    const w = world()
    w.introspection.unreachable = true

    const result = await create(w, [{ source: 'clientes', scope: 'full' }])

    expect(result.value).toMatchObject({
      status: 400,
      code: 'IMPORT_INTROSPECTION_FAILED',
    })
  })

  it('answers 404 for a source table that does not exist', async () => {
    const w = world()

    const result = await create(w, [{ source: 'sumida', scope: 'full' }])

    expect(result.value).toMatchObject({
      status: 404,
      code: 'IMPORT_SOURCE_TABLE_NOT_FOUND',
    })
  })

  it('answers 404 for an explicit target the actor cannot write', async () => {
    const w = world()

    const result = await create(w, [
      { source: 'pedidos', targetTableId: PROIBIDA._id, scope: 'full' },
    ])

    expect(result.value).toMatchObject({
      status: 404,
      code: 'IMPORT_TARGET_TABLE_NOT_FOUND',
    })
  })

  it('answers its own 500 when the plan cannot be saved', async () => {
    const failing = new (class extends ImportPlanMemoryRepository {
      override create(): Promise<never> {
        return Promise.reject(new Error('mongo down'))
      }
    })()

    const result = await create(world(failing), [
      { source: 'clientes', scope: 'full' },
    ])

    expect(result.value).toMatchObject({
      status: 500,
      code: 'IMPORT_PLAN_SAVE_ERROR',
    })
  })
})
