import { describe, expect, it } from 'vitest'

import { TableFactory } from '#database/factories/table.factory'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'

import WorkspaceRowBulkUnarchiveUseCase from './bulk-unarchive.use-case'

const TRASHED_AT = new Date('2026-10-16T12:00:00Z')
const R1 = '00000000000000000000aa01'
const R2 = '00000000000000000000aa02'

/** `clientes` with `R1` (of `u-1`) and `R2` (of `u-2`) in the trash. */
function world(rows?: RowMemoryRepository): MemoryWorld {
  const w = new MemoryWorld({ rows })
  w.tables.seed(TableFactory.makeTable({ slug: 'clientes' }))
  w.rows
    .of('clientes')
    .push(
      makeRow({ _id: R1, creator: 'u-1', trashedAt: TRASHED_AT }),
      makeRow({ _id: R2, creator: 'u-2', trashedAt: TRASHED_AT }),
    )
  return w
}

function setup(w: MemoryWorld): WorkspaceRowBulkUnarchiveUseCase {
  return w.build(WorkspaceRowBulkUnarchiveUseCase)
}

const PAYLOAD = {
  slug: 'clientes',
  ids: [R1, R2],
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
  __ownOnly: false,
}

function inTrash(w: MemoryWorld): string[] {
  return w.rows
    .of('clientes')
    .filter((row) => row.trashedAt !== null)
    .map((row) => row._id)
}

describe('rows > bulk-restore', () => {
  it('restores every row the guard lets the actor write', async () => {
    const w = world()

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toEqual({ modified: 2 })
    expect(inTrash(w)).toEqual([])
  })

  it('a contributor restores only their own rows', async () => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, __ownOnly: true })

    expect(result.value).toEqual({ modified: 1 })
    expect(inTrash(w)).toEqual([R2])
  })

  it('skips the rows the guard refuses, and answers 0 when none is left', async () => {
    const w = world()
    w.restrictRows().denied.set(R1, 'Fechado')
    w.restrictRows().hidden.add(R2)

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toEqual({ modified: 0 })
    expect(inTrash(w)).toEqual([R1, R2])
  })

  it('answers 404 for a table that does not exist', async () => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, slug: 'sumida' })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
    expect(inTrash(w)).toEqual([R1, R2])
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const failing = new (class extends RowMemoryRepository {
      override bulkRestore(): Promise<never> {
        return Promise.reject(new Error('mongo down'))
      }
    })()

    const result = await setup(world(failing)).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_BULK_UNARCHIVE_ERROR',
    })
  })
})
