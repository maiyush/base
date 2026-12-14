import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { TableRepository } from '#repositories/table/table.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'

import WorkspaceRowBulkUpdateUseCase from './bulk-update.use-case'

const R1 = '00000000000000000000aa01'
const R2 = '00000000000000000000aa02'
const STAGE = FieldFactory.makeTextShortField({ _id: 'f-etapa', slug: 'etapa' })

/** `clientes` with `R1` of `u-1` and `R2` of `u-2`. */
function world(): MemoryWorld {
  const w = new MemoryWorld()
  w.tables.seed(TableFactory.makeTable({ slug: 'clientes', fields: [STAGE] }))
  w.rows.seed(
    'clientes',
    { _id: R1, etapa: 'novo', creator: 'u-1', trashedAt: null },
    { _id: R2, etapa: 'novo', creator: 'u-2', trashedAt: null },
  )
  return w
}

function setup(w: MemoryWorld): WorkspaceRowBulkUpdateUseCase {
  return w.build(WorkspaceRowBulkUpdateUseCase)
}

const PAYLOAD = {
  slug: 'clientes',
  ids: [R1, R2],
  data: { etapa: 'feito' },
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
}

function statuses(w: MemoryWorld): unknown[] {
  return w.rows.of('clientes').map((row) => row['etapa'])
}

describe('rows > bulk-update', () => {
  it('writes the change on every row and counts them', async () => {
    const w = world()

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toEqual({ modified: 2 })
    expect(statuses(w)).toEqual(['feito', 'feito'])
  })

  it('a contributor skips the rows of others silently', async () => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, __ownOnly: true })

    expect(result.value).toEqual({ modified: 1 })
    expect(statuses(w)).toEqual(['feito', 'novo'])
  })

  it('reports by id the rows the batch could not write', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      ids: [R1, '00000000000000000000aa09'],
    })

    expect(result.value).toEqual({
      modified: 1,
      errors: { '00000000000000000000aa09': 'ROW_NOT_FOUND' },
    })
  })

  it('answers 404 for a table that does not exist', async () => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, slug: 'sumida' })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
    expect(statuses(w)).toEqual(['novo', 'novo'])
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await world()
      .build(WorkspaceRowBulkUpdateUseCase, [
        provide(TableRepository, {
          activeDetailBySlug: (): Promise<never> =>
            Promise.reject(new Error('mongo down')),
        }),
      ])
      .execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_BULK_UPDATE_ERROR',
    })
  })
})
