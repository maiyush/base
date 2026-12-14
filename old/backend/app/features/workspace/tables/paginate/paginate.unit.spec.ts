import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import PermissionService from '#services/permission/permission.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { OWNER_ID, seedTable, tableMocks } from '#tests/table-fixtures'

import WorkspaceTablePaginateUseCase from './paginate.use-case'

type Query = Parameters<WorkspaceTablePaginateUseCase['execute']>[0]

function query(overrides: Partial<Query> = {}): Query {
  return { page: 1, perPage: 10, actor: actorOf(OWNER_ID), ...overrides }
}

/** The visibility cut is the permission's: the spec says which ids pass. */
function setup(
  tables: TableMemoryRepository,
  visible: () => string[],
): WorkspaceTablePaginateUseCase {
  return configureServiceTest({
    service: WorkspaceTablePaginateUseCase,
    mocks: [
      ...tableMocks(tables, new FieldMemoryRepository()),
      provide(PermissionService, {
        visibleTableIds: async (): Promise<string[]> => visible(),
      }),
      provide(TableRepository, tables),
    ],
  })
}

describe('tables > paginated', () => {
  it('lists only what the actor sees, sorted and paged, scripts blanked', async () => {
    const tables = new TableMemoryRepository()
    const beta = seedTable(tables, { name: 'Beta', slug: 'beta' })
    const alfa = seedTable(tables, {
      name: 'Alfa',
      slug: 'alfa',
      methods: {
        onLoad: { code: 'load()' },
        beforeSave: { code: null },
        afterSave: { code: null },
      },
    })
    seedTable(tables, { name: 'Oculta', slug: 'oculta' })
    const useCase = setup(tables, () => [beta._id, alfa._id])

    const result = await useCase.execute(
      query({ 'order-name': 'asc', perPage: 1 }),
    )

    if (result.isLeft()) throw result.value
    expect(result.value.meta.total).toBe(2)
    expect(result.value.data.map((table) => table.slug)).toEqual(['alfa'])
    expect(result.value.data[0]?.methods.onLoad.code).toBe('')
  })

  it('narrows to the asked `_ids` without widening the cut', async () => {
    const tables = new TableMemoryRepository()
    const a = seedTable(tables, { slug: 'a' })
    const b = seedTable(tables, { slug: 'b' })
    const useCase = setup(tables, () => [a._id])

    const result = await useCase.execute(query({ _ids: [a._id, b._id] }))

    if (result.isLeft()) throw result.value
    expect(result.value.data.map((table) => table.slug)).toEqual(['a'])
  })

  it('answers an empty page when nothing is visible', async () => {
    const tables = new TableMemoryRepository()
    seedTable(tables)
    const useCase = setup(tables, () => [])

    const result = await useCase.execute(query())

    if (result.isLeft()) throw result.value
    expect(result.value).toMatchObject({ data: [], meta: { total: 0 } })
  })
})
