import { ROW_STATUS } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { TableFactory } from '#database/factories/table.factory'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { seedRestrictLinks } from '#tests/relationship-fixtures'

import WorkspaceRowDeleteUseCase from './delete.use-case'

const TRASHED = '00000000000000000000aa01'
const LIVE = '00000000000000000000aa02'
const DRAFT = '00000000000000000000aa03'
const TABLE = TableFactory.makeTable({ slug: 'clientes' })

/**
 * `clientes` with `TRASHED` (of `u-1`) in the trash, `LIVE` alive and `DRAFT`,
 * a live draft of `u-1`.
 */
function world(rows?: RowMemoryRepository): MemoryWorld {
  const w = new MemoryWorld({ rows })
  w.tables.seed(TABLE)
  w.rows.seed(
    'clientes',
    { _id: TRASHED, creator: 'u-1', trashedAt: new Date(0) },
    { _id: LIVE, creator: 'u-1', trashedAt: null },
    { _id: DRAFT, creator: 'u-1', status: ROW_STATUS.DRAFT, trashedAt: null },
  )
  return w
}

/** Deleting from the trash is MASTER only: the actor is MASTER unless told otherwise. */
function setup(w: MemoryWorld, master = true): WorkspaceRowDeleteUseCase {
  return w.build(WorkspaceRowDeleteUseCase, [
    provide(UserGroupAuthorityService, {
      isMaster: (): Promise<boolean> => Promise.resolve(master),
    }),
  ])
}

const PAYLOAD = {
  slug: 'clientes',
  _id: TRASHED,
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
  __ownOnly: false,
}

function ids(w: MemoryWorld): string[] {
  return w.rows.of('clientes').map((row) => String(row._id))
}

describe('rows > delete', () => {
  it('deletes the trashed row after its onDelete', async () => {
    const w = world()

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toBeNull()
    expect(ids(w)).toEqual([LIVE, DRAFT])
  })

  it('discards a draft without passing through the trash', async () => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, _id: DRAFT })

    expect(result.isRight()).toBe(true)
    expect(ids(w)).toEqual([TRASHED, LIVE])
  })

  it('answers 403 when a non-MASTER deletes from the trash, and deletes nothing', async () => {
    const w = world()

    const result = await setup(w, false).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 403,
      code: 'PERMANENT_DELETE_MASTER_ONLY',
    })
    expect(ids(w)).toHaveLength(3)
  })

  it('a non-MASTER still discards a draft', async () => {
    const w = world()

    const result = await setup(w, false).execute({ ...PAYLOAD, _id: DRAFT })

    expect(result.isRight()).toBe(true)
  })

  it('answers 409 for a live row, and deletes nothing', async () => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, _id: LIVE })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'ROW_NOT_ARCHIVED',
    })
    expect(ids(w)).toHaveLength(3)
  })

  it('answers 403 when a contributor deletes a row of someone else', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      actor: actorOf('u-2'),
      __ownOnly: true,
    })

    expect(result.value).toMatchObject({ status: 403, code: 'OWN_ROW_ONLY' })
    expect(ids(w)).toHaveLength(3)
  })

  it.each([
    [
      'a contributor',
      TRASHED,
      true,
      { actor: actorOf('u-2'), __ownOnly: true },
    ],
    ['a non-MASTER', TRASHED, false, {}],
    ['a MASTER on a live row', LIVE, true, {}],
  ])(
    'answers 404 ROW_NOT_FOUND, as a missing row, to %s who cannot read the row',
    async (_, id, master, signals) => {
      const w = world()
      w.restrictRows().hidden.add(id)

      const result = await setup(w, master).execute({
        ...PAYLOAD,
        _id: id,
        ...signals,
      })

      expect(result.value).toMatchObject({
        status: 404,
        code: 'ROW_NOT_FOUND',
      })
      expect(ids(w)).toHaveLength(3)
    },
  )

  it('answers 403 with the guard reason, and deletes nothing', async () => {
    const w = world()
    w.restrictRows().denied.set(TRASHED, 'Arquivado')

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({ status: 403, message: 'Arquivado' })
    expect(ids(w)).toHaveLength(3)
  })

  it('answers 409 for a RESTRICT link, and deletes nothing', async () => {
    const w = world()
    await seedRestrictLinks(w, TABLE, [TRASHED])

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 409,
      code: 'RELATIONSHIP_DELETE_RESTRICT',
    })
    expect(ids(w)).toHaveLength(3)
  })

  it.each([
    ['table', { slug: 'sumida' }, 'TABLE_NOT_FOUND'],
    ['row', { _id: '00000000000000000000aa09' }, 'ROW_NOT_FOUND'],
  ])('answers 404 for a %s that does not exist', async (_, change, code) => {
    const result = await setup(world()).execute({ ...PAYLOAD, ...change })

    expect(result.value).toMatchObject({ status: 404, code })
  })

  it('answers 404 when the row is gone by the time it is deleted', async () => {
    const vanishing = new (class extends RowMemoryRepository {
      override async deleteOne(): Promise<boolean> {
        return false
      }
    })()

    const result = await setup(world(vanishing)).execute(PAYLOAD)

    expect(result.value).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await world()
      .build(WorkspaceRowDeleteUseCase, [
        provide(TableRepository, {
          activeDetailBySlug: (): Promise<never> =>
            Promise.reject(new Error('mongo down')),
        }),
      ])
      .execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_DELETE_ERROR',
    })
  })
})
