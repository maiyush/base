import { FIELD_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { TableRepository } from '#repositories/table/table.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'

import WorkspaceRowBulkCategoryUseCase from './bulk-category.use-case'

const R1 = '00000000000000000000aa01'
const R2 = '00000000000000000000aa02'
const FOLDERS = FieldFactory.makeField({
  _id: '00000000000000000000ff01',
  slug: 'pastas',
  type: FIELD_TYPE.CATEGORY,
  multiple: true,
  category: [
    {
      id: 'artigos',
      label: 'Artigos',
      children: [{ id: 'web', label: 'Web', children: [] }],
    },
    { id: 'livros', label: 'Livros', children: [] },
  ],
})

/** `documentos` with `R1` in "Livros" and `R2` without a folder. */
function world(): MemoryWorld {
  const w = new MemoryWorld()
  w.tables.seed(
    TableFactory.makeTable({ slug: 'documentos', fields: [FOLDERS] }),
  )
  w.rows.seed(
    'documentos',
    { _id: R1, pastas: ['livros'], creator: 'u-1', trashedAt: null },
    { _id: R2, pastas: [], creator: 'u-1', trashedAt: null },
  )
  return w
}

const PAYLOAD = {
  slug: 'documentos',
  ids: [R1, R2],
  fieldId: FOLDERS._id,
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
}

function folders(w: MemoryWorld): unknown[] {
  return w.rows.of('documentos').map((row) => row['pastas'])
}

describe('rows > bulk-category', () => {
  it('adds a folder without removing the others', async () => {
    const w = world()

    const result = await w
      .build(WorkspaceRowBulkCategoryUseCase)
      .execute({ ...PAYLOAD, addIds: ['web'] })

    expect(result.value).toEqual({ modified: 2 })
    expect(folders(w)).toEqual([['livros', 'web'], ['web']])
  })

  it('removes only the folders asked for', async () => {
    const w = world()

    const result = await w
      .build(WorkspaceRowBulkCategoryUseCase)
      .execute({ ...PAYLOAD, ids: [R1], removeIds: ['livros'] })

    expect(result.value).toEqual({ modified: 1 })
    expect(folders(w)).toEqual([[], []])
  })

  it('reports by id the rows the batch could not write', async () => {
    const w = world()

    const result = await w.build(WorkspaceRowBulkCategoryUseCase).execute({
      ...PAYLOAD,
      ids: [R1, '00000000000000000000aa09'],
      addIds: ['web'],
    })

    expect(result.value).toEqual({
      modified: 1,
      errors: { '00000000000000000000aa09': 'ROW_NOT_FOUND' },
    })
  })

  it('answers 404 FIELD_NOT_FOUND for a field that is not a CATEGORY', async () => {
    const w = world()

    const result = await w
      .build(WorkspaceRowBulkCategoryUseCase)
      .execute({ ...PAYLOAD, fieldId: '00000000000000000000ff09' })

    expect(result.value).toMatchObject({ status: 404, code: 'FIELD_NOT_FOUND' })
    expect(folders(w)).toEqual([['livros'], []])
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await world()
      .build(WorkspaceRowBulkCategoryUseCase, [
        provide(TableRepository, {
          activeDetailBySlug: (): Promise<never> =>
            Promise.reject(new Error('mongo down')),
        }),
      ])
      .execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_BULK_CATEGORY_ERROR',
    })
  })
})
