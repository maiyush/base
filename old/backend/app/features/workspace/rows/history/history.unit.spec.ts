import { LOGGER_ACTION_TYPE, LOGGER_OBJECT_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { actorOf } from '#tests/actor-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'

import WorkspaceRowHistoryUseCase from './history.use-case'

const ROW_ID = '00000000000000000000aa01'
const NAME = FieldFactory.makeTextShortField({ _id: 'f-nome', slug: 'nome' })

/** `documentos` with one row and audit logs about it and about others. */
async function world(): Promise<MemoryWorld> {
  const w = new MemoryWorld()
  w.tables.seed(TableFactory.makeTable({ slug: 'documentos', fields: [NAME] }))
  w.rows.seed('documentos', { _id: ROW_ID, nome: 'Artigo', trashedAt: null })
  const entry = {
    user: 'u-1',
    action: LOGGER_ACTION_TYPE.UPDATE,
    object: LOGGER_OBJECT_TYPE.ROW,
    content: null,
  }
  await w.logs.append({ ...entry, url: '/single', object_id: ROW_ID })
  await w.logs.append({
    ...entry,
    url: '/bulk',
    object_id: `00000000000000000000aa09,${ROW_ID}`,
  })
  await w.logs.append({
    ...entry,
    url: '/other',
    object_id: '00000000000000000000aa09',
  })
  return w
}

const PAYLOAD = {
  slug: 'documentos',
  _id: ROW_ID,
  actor: actorOf('u-1'),
  locale: 'pt-BR',
  isOwner: true,
} as const

describe('rows > history', () => {
  it('lists the logs that name the row, alone or in a bulk', async () => {
    const result = await (
      await world()
    )
      .build(WorkspaceRowHistoryUseCase)
      .execute(PAYLOAD)

    expect(result.isRight()).toBe(true)
    if (!result.isRight()) return
    expect(result.value.data.map((log) => log.url).sort()).toEqual([
      '/bulk',
      '/single',
    ])
  })

  it('answers 404 for a row the guard hides', async () => {
    const w = await world()
    w.restrictRows().hidden.add(ROW_ID)

    const result = await w.build(WorkspaceRowHistoryUseCase).execute(PAYLOAD)

    expect(result.value).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
  })
})
