import { RELATIONSHIP_ON_DELETE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { TableFactory } from '#database/factories/table.factory'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import {
  seedCascadeChildren,
  seedRestrictLinks,
} from '#tests/relationship-fixtures'

import WorkspaceRowPurgeUseCase from './purge.use-case'

const TABLE = TableFactory.makeTable({
  _id: '00000000000000000000dd01',
  slug: 'clientes',
})
const MINE = '00000000000000000000aa01'
const THEIRS = '00000000000000000000aa02'
const LIVE = '00000000000000000000aa03'

/**
 * `MINE` (of `u-1`, department `a`) and `THEIRS` (of `u-2`, department `b`)
 * in the trash, and `LIVE` alive.
 */
function world(rows?: RowMemoryRepository): MemoryWorld {
  const w = new MemoryWorld({ rows })
  w.tables.seed(TABLE)
  w.rows.seed(
    'clientes',
    { _id: MINE, creator: 'u-1', setor: 'a', trashedAt: new Date(0) },
    { _id: THEIRS, creator: 'u-2', setor: 'b', trashedAt: new Date(0) },
    { _id: LIVE, creator: 'u-1', setor: 'a', trashedAt: null },
  )
  return w
}

function setup(w: MemoryWorld): WorkspaceRowPurgeUseCase {
  return w.build(WorkspaceRowPurgeUseCase)
}

/** The parent each order still points at (`seedCascadeChildren`). */
function customers(w: MemoryWorld): unknown[] {
  return w.rows.of('pedidos').map((row) => row['cliente'])
}

const PAYLOAD = {
  slug: 'clientes',
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
  __ownOnly: false,
}

function ids(w: MemoryWorld): string[] {
  return w.rows.of('clientes').map((row) => String(row._id))
}

describe('rows > empty-trash', () => {
  it('without guard nor relationship, empties the whole trash at once', async () => {
    const w = world()

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toEqual({ deleted: 2 })
    expect(ids(w)).toEqual([LIVE])
  })

  it('a contributor empties only their own trashed rows', async () => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, __ownOnly: true })

    expect(result.value).toEqual({ deleted: 1 })
    expect(ids(w)).toEqual([THEIRS, LIVE])
  })

  it('with relationships, runs the onDelete on each trashed row first', async () => {
    const w = world()
    await seedCascadeChildren(
      w,
      TABLE,
      [MINE, THEIRS],
      RELATIONSHIP_ON_DELETE.SET_NULL,
    )

    const result = await setup(w).execute({ ...PAYLOAD, __ownOnly: true })

    expect(result.value).toEqual({ deleted: 1 })
    expect(customers(w)).toEqual([null, THEIRS])
    expect(ids(w)).toEqual([THEIRS, LIVE])
  })

  it('with an active guard, empties only the trashed rows the actor sees', async () => {
    const w = world()
    w.restrictRows().listQuery = { setor: 'b' }

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toEqual({ deleted: 1 })
    expect(ids(w)).toEqual([MINE, LIVE])
  })

  it('answers 0 when the guard leaves nothing in the trash', async () => {
    const w = world()
    w.restrictRows().listQuery = { setor: 'z' }

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toEqual({ deleted: 0 })
    expect(ids(w)).toHaveLength(3)
  })

  it('answers 409 for a RESTRICT link, and deletes nothing', async () => {
    const w = world()
    await seedRestrictLinks(w, TABLE, [THEIRS])

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 409,
      code: 'RELATIONSHIP_DELETE_RESTRICT',
    })
    expect(ids(w)).toHaveLength(3)
  })

  it('answers 404 for a table that does not exist', async () => {
    const result = await setup(world()).execute({ ...PAYLOAD, slug: 'sumida' })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const failing = new (class extends RowMemoryRepository {
      override emptyTrash(): Promise<never> {
        return Promise.reject(new Error('mongo down'))
      }
    })()

    const result = await setup(world(failing)).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_PURGE_ERROR',
    })
  })
})
