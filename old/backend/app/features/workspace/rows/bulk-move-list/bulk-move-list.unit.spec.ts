import { KANBAN_ORDER_FIELD_SLUG } from '@lowcodejs/shared'
import type { ServiceMock } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { TableRepository } from '#repositories/table/table.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'

import WorkspaceRowBulkMoveListUseCase from './bulk-move-list.use-case'

const LIST = FieldFactory.makeDropdownField(
  [
    { id: 'todo', label: 'A fazer', color: null },
    { id: 'feito', label: 'Feito', color: null },
  ],
  { slug: 'lista' },
)

/**
 * `tarefas` (board with the locked order field) and `sem-quadro` (no list
 * field). In `todo`: `t-1` (order 2, of `u-1`) and `t-2` (order 1, of `u-2`);
 * in `feito`: `f-1` at order 5.
 */
function world(): MemoryWorld {
  const w = new MemoryWorld()
  w.tables.seed(
    TableFactory.makeTable({
      slug: 'tarefas',
      fields: [
        LIST,
        FieldFactory.makeTextShortField({
          slug: KANBAN_ORDER_FIELD_SLUG,
          locked: true,
        }),
      ],
    }),
  )
  w.tables.seed(TableFactory.makeTable({ slug: 'sem-quadro', fields: [] }))
  w.rows.of('tarefas').push(
    makeRow({
      _id: 't-1',
      lista: ['todo'],
      [KANBAN_ORDER_FIELD_SLUG]: '2',
      creator: 'u-1',
    }),
    makeRow({
      _id: 't-2',
      lista: ['todo'],
      [KANBAN_ORDER_FIELD_SLUG]: '1',
      creator: 'u-2',
    }),
    makeRow({ _id: 'f-1', lista: ['feito'], [KANBAN_ORDER_FIELD_SLUG]: '5' }),
  )
  return w
}

function setup(
  w: MemoryWorld,
  extra: ReadonlyArray<ServiceMock> = [],
): WorkspaceRowBulkMoveListUseCase {
  return w.build(WorkspaceRowBulkMoveListUseCase, extra)
}

const PAYLOAD = {
  slug: 'tarefas',
  from: 'todo',
  to: 'feito',
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
}

function placed(w: MemoryWorld): Record<string, unknown> {
  return Object.fromEntries(
    w.rows
      .of('tarefas')
      .map((row) => [row._id, [row['lista'], row[KANBAN_ORDER_FIELD_SLUG]]]),
  )
}

describe('rows > bulk-move-list', () => {
  it('moves the column after the destination cards, keeping their order', async () => {
    const w = world()

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toEqual({ moved: 2, skipped: 0, remaining: 0 })
    expect(placed(w)).toEqual({
      't-2': [['feito'], '6'],
      't-1': [['feito'], '7'],
      'f-1': [['feito'], '5'],
    })
  })

  it('skips the cards the guard refuses, and a contributor moves only theirs', async () => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, __ownOnly: true })

    expect(result.value).toMatchObject({ moved: 1 })
    expect(placed(w)).toMatchObject({
      't-1': [['feito'], '7'],
      't-2': [['todo'], '1'],
    })
  })

  it('counts as skipped the cards the guard denies', async () => {
    const w = world()
    w.restrictRows().denied.set('t-1', 'Fechado')

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toEqual({ moved: 1, skipped: 1, remaining: 0 })
    expect(placed(w)).toMatchObject({ 't-1': [['todo'], '2'] })
  })

  it.each([
    ['source column', { from: 'sumida' }],
    ['target column', { to: 'sumida' }],
    ['same column twice', { to: 'todo' }],
  ])('answers 400 for an unknown %s, and moves nothing', async (_, change) => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, ...change })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'INVALID_PARAMETERS',
    })
    expect(placed(w)).toMatchObject({ 't-1': [['todo'], '2'] })
  })

  it('answers 404 for a table without a board list field', async () => {
    const result = await setup(world()).execute({
      ...PAYLOAD,
      slug: 'sem-quadro',
    })

    expect(result.value).toMatchObject({ status: 404, code: 'FIELD_NOT_FOUND' })
  })

  it('answers 404 for a table that does not exist', async () => {
    const result = await setup(world()).execute({ ...PAYLOAD, slug: 'sumida' })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await setup(world(), [
      provide(TableRepository, {
        activeDetailBySlug: (): Promise<never> =>
          Promise.reject(new Error('mongo down')),
      }),
    ]).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_BULK_MOVE_LIST_ERROR',
    })
  })
})
