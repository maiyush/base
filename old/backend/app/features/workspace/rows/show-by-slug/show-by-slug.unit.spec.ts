import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { TableRepository } from '#repositories/table/table.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'

import WorkspaceRowShowBySlugUseCase from './show-by-slug.use-case'

const ROW_ID = '00000000000000000000aa01'
const NAME = FieldFactory.makeTextShortField({ _id: 'f-nome', slug: 'nome' })

/** `clientes` slugged by `nome`, with one row of shared slug `ana`. */
function world(): MemoryWorld {
  const w = new MemoryWorld()
  w.tables.seed(
    TableFactory.makeTable({
      slug: 'clientes',
      fields: [NAME],
      rowSlugFieldId: NAME._id,
    }),
  )
  w.tables.seed(TableFactory.makeTable({ slug: 'sem-slug', fields: [] }))
  w.rows.seed('clientes', {
    _id: ROW_ID,
    nome: 'Ana',
    sharedRowSlug: 'ana',
    trashedAt: null,
  })
  return w
}

function setup(w: MemoryWorld): WorkspaceRowShowBySlugUseCase {
  return w.build(WorkspaceRowShowBySlugUseCase)
}

const PAYLOAD = {
  slug: 'clientes',
  rowSlug: 'ana',
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
}

describe('rows > show-by-slug', () => {
  it.each([
    ['shared slug', 'ana'],
    ['id, the last resort of a link', ROW_ID],
  ])('answers the row found by its %s', async (_, rowSlug) => {
    const result = await setup(world()).execute({ ...PAYLOAD, rowSlug })

    expect(result.value).toMatchObject({ _id: ROW_ID, nome: 'Ana' })
  })

  it('fills the missing slugs once and finds the row on the second read', async () => {
    const w = world()
    w.rows.seed('clientes', {
      _id: '00000000000000000000aa02',
      nome: 'Bia',
      trashedAt: null,
    })

    const result = await setup(w).execute({ ...PAYLOAD, rowSlug: 'bia' })

    expect(result.value).toMatchObject({
      _id: '00000000000000000000aa02',
      nome: 'Bia',
    })
  })

  it('answers 400 when the table has no slug field', async () => {
    const result = await setup(world()).execute({
      ...PAYLOAD,
      slug: 'sem-slug',
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'TABLE_SLUG_FIELD_NOT_CONFIGURED',
    })
  })

  it('answers 404, and not 403, for a row the guard hides', async () => {
    const w = world()
    w.restrictRows().hidden.add(ROW_ID)

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
  })

  it.each([
    ['table', { slug: 'sumida' }, 'TABLE_NOT_FOUND'],
    ['row', { rowSlug: 'bia' }, 'ROW_NOT_FOUND'],
  ])('answers 404 for a %s that does not exist', async (_, change, code) => {
    const result = await setup(world()).execute({ ...PAYLOAD, ...change })

    expect(result.value).toMatchObject({ status: 404, code })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await world()
      .build(WorkspaceRowShowBySlugUseCase, [
        provide(TableRepository, {
          activeDetailBySlug: (): Promise<never> =>
            Promise.reject(new Error('mongo down')),
        }),
      ])
      .execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_SHOW_BY_SLUG_ERROR',
    })
  })
})
