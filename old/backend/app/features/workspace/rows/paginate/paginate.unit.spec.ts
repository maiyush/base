import { RELATIONSHIP_ON_DELETE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { TableRepository } from '#repositories/table/table.repository'
import { FILTER_MAX_IN_VALUES } from '#services/field-filter/field-filter.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'

import WorkspaceRowPaginateUseCase from './paginate.use-case'

const NAME = FieldFactory.makeTextShortField({ _id: 'f-nome', slug: 'nome' })
const SECRET = FieldFactory.makePasswordField({ _id: 'f-senha', slug: 'senha' })
const CITY = FieldFactory.makeRelationshipField(
  {
    table: { _id: '00000000000000000000bb01', slug: 'cidades' },
    field: { _id: 'f-cidade-nome', slug: 'nome' },
    order: 'asc',
    onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
  },
  { _id: 'f-cidade', slug: 'cidade' },
)
const KIND = FieldFactory.makeDropdownField([], { _id: 'f-tipo', slug: 'tipo' })

/** `clientes` with three rows, `a`, `b` and `c`. */
function world(): MemoryWorld {
  const w = new MemoryWorld()
  w.tables.seed(
    TableFactory.makeTable({
      slug: 'clientes',
      fields: [NAME, SECRET, CITY, KIND],
    }),
  )
  for (const [index, nome] of ['a', 'b', 'c'].entries())
    w.rows.seed('clientes', {
      _id: `00000000000000000000aa0${index + 1}`,
      nome,
      senha: '$argon2id$hash',
      trashedAt: null,
    })
  return w
}

const PAYLOAD = {
  query: { slug: 'clientes', page: 1, perPage: 2 },
  actor: actorOf('u-1'),
  locale: 'pt-BR',
  isAdministrator: true,
} as const

/** `count` comma-separated ids, one past the cap of a filter. */
function ids(count: number): string {
  return Array.from({ length: count }, (_, index) =>
    (index + 1).toString(16).padStart(24, '0'),
  ).join(',')
}

describe('rows > paginated', () => {
  it('answers the page, as the reader sees it', async () => {
    const result = await world()
      .build(WorkspaceRowPaginateUseCase)
      .execute(PAYLOAD)

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value.data.map((row) => row['nome'])).toEqual(['a', 'b'])
    expect(result.value.data[0]?.['senha']).not.toBe('$argon2id$hash')
    expect(result.value.meta).toMatchObject({ total: 3, lastPage: 2 })
  })

  it('leaves out the rows the guard hides', async () => {
    const w = world()
    w.restrictRows().listQuery = { nome: { $ne: 'a' } }

    const result = await w.build(WorkspaceRowPaginateUseCase).execute({
      ...PAYLOAD,
      isAdministrator: false,
    })

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value.data.map((row) => row['nome'])).toEqual(['b', 'c'])
    expect(result.value.meta).toMatchObject({ total: 2 })
  })

  it('answers 404 for a table that does not exist', async () => {
    const result = await world()
      .build(WorkspaceRowPaginateUseCase)
      .execute({ ...PAYLOAD, query: { ...PAYLOAD.query, slug: 'sumida' } })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })

  it('answers 400 naming the field whose filter has too many values', async () => {
    const result = await world()
      .build(WorkspaceRowPaginateUseCase)
      .execute({
        ...PAYLOAD,
        query: { ...PAYLOAD.query, cidade: ids(FILTER_MAX_IN_VALUES + 1) },
      })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'FILTER_TOO_MANY_VALUES',
      errors: { cidade: expect.stringContaining(String(FILTER_MAX_IN_VALUES)) },
    })
  })

  it('answers 400 without a field when the overflow is of a reference', async () => {
    const result = await world()
      .build(WorkspaceRowPaginateUseCase)
      .execute({
        ...PAYLOAD,
        query: { ...PAYLOAD.query, tipo: ids(FILTER_MAX_IN_VALUES + 1) },
      })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'FILTER_TOO_MANY_VALUES',
    })
    expect(result.value).not.toHaveProperty('errors.tipo')
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await world()
      .build(WorkspaceRowPaginateUseCase, [
        provide(TableRepository, {
          activeDetailBySlug: (): Promise<never> =>
            Promise.reject(new Error('mongo down')),
        }),
      ])
      .execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_PAGINATE_ERROR',
    })
  })
})
