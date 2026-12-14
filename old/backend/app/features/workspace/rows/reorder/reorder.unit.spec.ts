import { KANBAN_ORDER_FIELD_SLUG } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { TableRepository } from '#repositories/table/table.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'

import WorkspaceRowReorderUseCase from './reorder.use-case'

const R1 = '00000000000000000000aa01'
const R2 = '00000000000000000000aa02'
const ORDER = FieldFactory.makeTextShortField({
  _id: 'f-ordem',
  slug: KANBAN_ORDER_FIELD_SLUG,
  locked: true,
})
const NAME = FieldFactory.makeTextShortField({ _id: 'f-nome', slug: 'nome' })

const ITEMS = [
  { _id: R1, order: 1 },
  { _id: R2, order: 0 },
]

/** `tarefas`, both rows created by `u-1`. */
function world(): MemoryWorld {
  const w = new MemoryWorld()
  w.tables.seed(
    TableFactory.makeTable({ slug: 'tarefas', fields: [ORDER, NAME] }),
  )
  w.rows.seed(
    'tarefas',
    { _id: R1, nome: 'a', creator: 'u-1', trashedAt: null },
    { _id: R2, nome: 'b', creator: 'u-1', trashedAt: null },
  )
  return w
}

function positions(w: MemoryWorld): unknown[] {
  return w.rows.of('tarefas').map((row) => row[KANBAN_ORDER_FIELD_SLUG])
}

const PAYLOAD = {
  slug: 'tarefas',
  field: KANBAN_ORDER_FIELD_SLUG,
  items: ITEMS,
  actor: actorOf('u-1'),
  locale: 'pt-BR',
  __ownOnly: true,
} as const

describe('rows > reorder', () => {
  it('writes the positions and answers how many changed', async () => {
    const w = world()

    const result = await w.build(WorkspaceRowReorderUseCase).execute(PAYLOAD)

    expect(result.value).toEqual({ modified: 2 })
    expect(positions(w)).toEqual(['1', '0'])
  })

  it('a contributor moves only its own rows', async () => {
    const w = world()

    const result = await w
      .build(WorkspaceRowReorderUseCase)
      .execute({ ...PAYLOAD, actor: actorOf('u-2') })

    expect(result.value).toEqual({ modified: 0 })
    expect(positions(w)).toEqual([undefined, undefined])
  })

  it.each([
    ['table that does not exist', { slug: 'sumida' }, 404, 'TABLE_NOT_FOUND'],
    ['field that does not exist', { field: 'prazo' }, 404, 'FIELD_NOT_FOUND'],
    ['field without order', { field: 'nome' }, 403, 'FIELD_NOT_REORDERABLE'],
  ])('answers the refusal of a %s', async (_, change, status, code) => {
    const w = world()

    const result = await w
      .build(WorkspaceRowReorderUseCase)
      .execute({ ...PAYLOAD, ...change })

    expect(result.value).toMatchObject({ status, code })
    expect(positions(w)).toEqual([undefined, undefined])
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await world()
      .build(WorkspaceRowReorderUseCase, [
        provide(TableRepository, {
          activeDetailBySlug: (): Promise<never> =>
            Promise.reject(new Error('mongo down')),
        }),
      ])
      .execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_REORDER_ERROR',
    })
  })
})
