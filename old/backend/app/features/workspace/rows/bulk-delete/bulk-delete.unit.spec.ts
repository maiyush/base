import { describe, expect, it } from 'vitest'

import { TableFactory } from '#database/factories/table.factory'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import {
  seedCascadeChildren,
  seedRestrictLinks,
} from '#tests/relationship-fixtures'

import WorkspaceRowBulkDeleteUseCase from './bulk-delete.use-case'

const TRASHED_AT = new Date('2026-10-16T12:00:00Z')
const MINE = '00000000000000000000aa01'
const THEIRS = '00000000000000000000aa02'
const LIVE = '00000000000000000000aa03'
const TABLE = TableFactory.makeTable({ slug: 'clientes' })

/**
 * `clientes` with `MINE` (of `u-1`) and `THEIRS` (of `u-2`) in the trash and
 * `LIVE` alive.
 */
function world(rows?: RowMemoryRepository): MemoryWorld {
  const w = new MemoryWorld({ rows })
  w.tables.seed(TABLE)
  w.rows.seed(
    'clientes',
    { _id: MINE, creator: 'u-1', trashedAt: TRASHED_AT },
    { _id: THEIRS, creator: 'u-2', trashedAt: TRASHED_AT },
    { _id: LIVE, creator: 'u-1', trashedAt: null },
  )
  return w
}

function setup(w: MemoryWorld): WorkspaceRowBulkDeleteUseCase {
  return w.build(WorkspaceRowBulkDeleteUseCase)
}

const PAYLOAD = {
  slug: 'clientes',
  ids: [MINE, THEIRS, LIVE],
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
  __ownOnly: false,
}

function remaining(w: MemoryWorld): string[] {
  return w.rows.of('clientes').map((row) => String(row._id))
}

/** The orders left in `pedidos` (`seedCascadeChildren`). */
function orders(w: MemoryWorld): number {
  return w.rows.of('pedidos').length
}

describe('rows > bulk-delete', () => {
  it('deletes only the trashed rows, cascading only on them', async () => {
    const w = world()

    await seedCascadeChildren(w, TABLE, [MINE, LIVE])

    const result = await setup(w).execute({ ...PAYLOAD, actor: null })

    expect(result.value).toEqual({ deleted: 2 })
    expect(remaining(w)).toEqual([LIVE])
    expect(orders(w)).toBe(1)
  })

  it('a contributor deletes and cascades only their own rows', async () => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, __ownOnly: true })

    expect(result.value).toEqual({ deleted: 1 })
    expect(remaining(w)).toEqual([THEIRS, LIVE])
  })

  it('answers 0 without cascading when the guard leaves nothing', async () => {
    const w = world()
    await seedCascadeChildren(w, TABLE, [MINE])
    for (const id of PAYLOAD.ids) w.restrictRows().hidden.add(id)

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toEqual({ deleted: 0 })
    expect(orders(w)).toBe(1)
    expect(remaining(w)).toHaveLength(3)
  })

  it('answers 409 for a RESTRICT link and deletes nothing', async () => {
    const w = world()
    await seedRestrictLinks(w, TABLE, [THEIRS])

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 409,
      code: 'RELATIONSHIP_DELETE_RESTRICT',
    })
    expect(remaining(w)).toHaveLength(3)
  })

  it('answers the refusal of a cascade child table and deletes nothing', async () => {
    const w = world()
    // `u-1` has no account here, so REMOVE_ROW on `pedidos` is refused.
    await seedCascadeChildren(w, TABLE, [MINE])

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({ status: 403 })
    expect(remaining(w)).toHaveLength(3)
  })

  it('answers 404 for a table that does not exist', async () => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, slug: 'sumida' })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const failing = new (class extends RowMemoryRepository {
      override deletableIds(): Promise<never> {
        return Promise.reject(new Error('mongo down'))
      }
    })()

    const result = await setup(world(failing)).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_BULK_DELETE_ERROR',
    })
  })
})
