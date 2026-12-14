import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { TableRepository } from '#repositories/table/table.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'

import WorkspaceRowShowUseCase from './show.use-case'

const ROW_ID = '00000000000000000000aa01'
const NAME = FieldFactory.makeTextShortField({ _id: 'f-nome', slug: 'nome' })

/** `clientes` with one row, `Ana`, in the memory repositories. */
function world(): MemoryWorld {
  const w = new MemoryWorld()
  w.tables.seed(TableFactory.makeTable({ slug: 'clientes', fields: [NAME] }))
  w.rows.seed('clientes', { _id: ROW_ID, nome: 'Ana', trashedAt: null })
  return w
}

const PAYLOAD = {
  slug: 'clientes',
  _id: ROW_ID,
  actor: actorOf('u-1'),
  locale: 'pt-BR',
  isOwner: true,
} as const

describe('rows > show', () => {
  it('answers the row', async () => {
    const result = await world().build(WorkspaceRowShowUseCase).execute(PAYLOAD)

    expect(result.value).toMatchObject({ _id: ROW_ID, nome: 'Ana' })
  })

  it('reads as the visitor when there is no session', async () => {
    const result = await world()
      .build(WorkspaceRowShowUseCase)
      .execute({ ...PAYLOAD, actor: null })

    expect(result.value).toMatchObject({ _id: ROW_ID })
  })

  it('answers 404, and not 403, for a row the guard hides', async () => {
    const w = world()
    w.restrictRows().hidden.add(ROW_ID)

    const result = await w.build(WorkspaceRowShowUseCase).execute(PAYLOAD)

    expect(result.value).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
  })

  it.each([
    ['table', { slug: 'sumida' }, 'TABLE_NOT_FOUND'],
    ['row', { _id: '00000000000000000000aa09' }, 'ROW_NOT_FOUND'],
  ])('answers 404 for a %s that does not exist', async (_, change, code) => {
    const result = await world()
      .build(WorkspaceRowShowUseCase)
      .execute({ ...PAYLOAD, ...change })

    expect(result.value).toMatchObject({ status: 404, code })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await world()
      .build(WorkspaceRowShowUseCase, [
        provide(TableRepository, {
          activeDetailBySlug: (): Promise<never> =>
            Promise.reject(new Error('mongo down')),
        }),
      ])
      .execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_SHOW_ERROR',
    })
  })
})
