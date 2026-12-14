import { ACCESS_DENIAL, TABLE_ID_DENIAL } from '@lowcodejs/shared'
import type { RowWriteDocument, Table, TableIdDenial } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import type { Document } from 'mongodb'
import { describe, expect, it, vi } from 'vitest'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { TenantScope } from '#core/tenant-scope'
import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { GenerationJobRegistryContract } from '#extensions/core/tools/generate-test-data/generation-job-registry.contract'
import { GenerationJobRegistryFake } from '#extensions/core/tools/generate-test-data/generation-job-registry.fake'
import TestDataEstimateService from '#extensions/core/tools/generate-test-data/test-data-estimate.service'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { RowRepository } from '#repositories/row/row.repository'
import type { RowTable } from '#repositories/row/row.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import PermissionService from '#services/permission/permission.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { tableMocks } from '#tests/table-fixtures'

import GenerateTestDataTestDataGenerateUseCase from './generate.use-case'

const CIDADES = TableFactory.makeTable({
  _id: 'tbl-cidades',
  slug: 'cidades',
  fields: [FieldFactory.makeTextShortField({ slug: 'nome' })],
})

const CUSTOMERS = TableFactory.makeTable({
  _id: 'tbl-clientes',
  slug: 'clientes',
  fields: [FieldFactory.makeTextShortField({ slug: 'nome' })],
})

/** A table whose first relationship points to `cidades`. */
const ORDERS = TableFactory.makeTable({
  _id: 'tbl-pedidos',
  slug: 'pedidos',
  fields: [
    FieldFactory.makeRelationshipField(
      {
        table: { _id: CIDADES._id, slug: CIDADES.slug },
        field: { _id: 'nome', slug: 'nome' },
        order: 'asc',
      },
      { slug: 'cidade' },
    ),
  ],
})

/** The rows each dynamic table received, by slug: the store is the boundary. */
type Inserted = Map<string, Document[]>

/** Memory rows that record the raw inserts, with ids `<slug>-<n>`. */
class RecordedRows extends RowMemoryRepository {
  constructor(private readonly inserted: Inserted) {
    super()
  }

  override async insertManyRaw(
    table: RowTable,
    docs: RowWriteDocument[],
  ): Promise<string[]> {
    if (docs.length === 0) return []
    const rows = this.inserted.get(table.slug) ?? []
    rows.push(...docs)
    this.inserted.set(table.slug, rows)
    return docs.map(
      (_, index) => `${table.slug}-${rows.length - docs.length + index}`,
    )
  }
}

type World = {
  readonly tables: TableMemoryRepository
  readonly registry: GenerationJobRegistryContract
  readonly inserted: Inserted
}

function world(
  registry: GenerationJobRegistryContract = new GenerationJobRegistryFake(),
): World {
  const tables = new TableMemoryRepository()
  for (const table of [CIDADES, CUSTOMERS, ORDERS]) tables.seed(table)
  return { tables, registry, inserted: new Map() }
}

/**
 * The real estimate and the table draft (`TableSchemas.draft`); the job
 * registry (Redis) is the fake, the dynamic store records the inserts, and
 * the permission answers at the boundary through `access`.
 */
function setup(
  w: World,
  access: (tableId: string) => Either<TableIdDenial, Table>,
): GenerateTestDataTestDataGenerateUseCase {
  return configureServiceTest({
    service: GenerateTestDataTestDataGenerateUseCase,
    mocks: [
      ...tableMocks(w.tables, new FieldMemoryRepository()),
      provide(RowRepository, new RecordedRows(w.inserted)),
      provide(GenerationJobRegistryContract, w.registry),
      provide(
        TestDataEstimateService,
        configureServiceTest({ service: TestDataEstimateService }),
      ),
      provide(TableRepository, w.tables),
      provide(PermissionService, {
        accessToTableId: async (input: { readonly tableId: string }) =>
          access(input.tableId),
      }),
    ],
  })
}

/** Every table of the world, granted. */
function grantAll(tableId: string): Either<TableIdDenial, Table> {
  const table = [CIDADES, CUSTOMERS, ORDERS].find(
    (candidate) => candidate._id === tableId,
  )
  if (!table) return left(TABLE_ID_DENIAL.TABLE_NOT_FOUND)
  return right(table)
}

function generate(
  w: World,
  access: (tableId: string) => Either<TableIdDenial, Table>,
  tableId: string,
): ReturnType<GenerateTestDataTestDataGenerateUseCase['execute']> {
  return TenantScope.runInInstallationScope(() =>
    setup(w, access).execute({ tableId, quantity: 5 }, actorOf('u-1')),
  )
}

describe('generate-test-data > generate', () => {
  it('registers the job and fills the table in the background', async () => {
    const w = world()

    const result = await generate(w, grantAll, CUSTOMERS._id)

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    const jobId = result.value.jobId
    await vi.waitFor(async () =>
      expect(await w.registry.getJob(jobId)).toMatchObject({
        status: 'completed',
        processed: 5,
        owner: 'u-1',
        workspace: null,
      }),
    )
    expect(w.inserted.get('clientes')).toHaveLength(5)
  })

  it('the first relationship gets rows of its own to point to', async () => {
    const w = world()

    const result = await generate(w, grantAll, ORDERS._id)

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    const jobId = result.value.jobId
    await vi.waitFor(async () =>
      expect((await w.registry.getJob(jobId))?.status).toBe('completed'),
    )
    expect(w.inserted.get('cidades')).toHaveLength(1)
    expect(w.inserted.get('pedidos')?.[0]).toMatchObject({
      cidade: 'cidades-0',
    })
  })

  it('answers 404 for a table out of reach and starts no job', async () => {
    const w = world()
    const registry = new GenerationJobRegistryFake()

    const result = await generate(
      { ...w, registry },
      () => left(TABLE_ID_DENIAL.TABLE_NOT_FOUND),
      CUSTOMERS._id,
    )

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
    expect(registry.jobs.size).toBe(0)
  })

  it('answers 403 when the related table refuses rows, and starts no job', async () => {
    const registry = new GenerationJobRegistryFake()
    const w = world(registry)

    const result = await generate(
      w,
      (tableId) => {
        if (tableId === CIDADES._id)
          return left(ACCESS_DENIAL.INSUFFICIENT_PERMISSIONS)
        return grantAll(tableId)
      },
      ORDERS._id,
    )

    expect(result.value).toMatchObject({ status: 403 })
    expect(registry.jobs.size).toBe(0)
    expect(w.inserted.size).toBe(0)
  })

  it('answers its own 500 when the job cannot be registered', async () => {
    const failing = new (class extends GenerationJobRegistryFake {
      override setJob(): Promise<never> {
        return Promise.reject(new Error('redis down'))
      }
    })()
    const w = world(failing)

    const result = await generate(w, grantAll, CUSTOMERS._id)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'GENERATE_TEST_DATA_ERROR',
    })
    expect(w.inserted.size).toBe(0)
  })
})
