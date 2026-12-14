import {
  ROW_BULK_IDS_MAX,
  WorkspaceRowBulkDeleteValidator,
  WorkspaceRowBulkUnarchiveValidator,
  WorkspaceRowBulkArchiveValidator,
  WorkspaceRowBulkUpdateValidator,
} from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { TableFactory } from '#database/factories/table.factory'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'

import WorkspaceRowBulkArchiveUseCase from './bulk-archive.use-case'

/**
 * F4-11: the bulk row trash/restore/delete accepted the generic ceiling,
 * wider than that of the sibling bulk-update; each id goes through the access guard,
 * one query per id.
 */
function ids(count: number): string[] {
  return Array.from({ length: count }, (_, index) =>
    index.toString(16).padStart(24, '0'),
  )
}

const validators = {
  delete: WorkspaceRowBulkDeleteValidator,
  restore: WorkspaceRowBulkUnarchiveValidator,
  trash: WorkspaceRowBulkArchiveValidator,
}

describe('rows.validator > bulk operations ceiling', () => {
  for (const [name, validator] of Object.entries(validators)) {
    it(`bulk-${name} refuses above ${ROW_BULK_IDS_MAX} ids`, async () => {
      const params = { slug: 'clientes' }

      expect(
        validator.parse({ params, body: { ids: ids(ROW_BULK_IDS_MAX) } }),
      ).toBeTruthy()
      expect(() =>
        validator.parse({
          params,
          body: { ids: ids(ROW_BULK_IDS_MAX + 1) },
        }),
      ).toThrow()
    })
  }

  it('bulk-update uses the same ceiling', async () => {
    expect(() =>
      WorkspaceRowBulkUpdateValidator.parse({
        params: { slug: 'clientes' },
        body: { ids: ids(ROW_BULK_IDS_MAX + 1), data: { nome: 'x' } },
      }),
    ).toThrow()
  })
})

const R1 = '00000000000000000000aa01'
const R2 = '00000000000000000000aa02'

/** `clientes` with live `R1` (of `u-1`) and `R2` (of `u-2`). */
function world(rows?: RowMemoryRepository): MemoryWorld {
  const w = new MemoryWorld({ rows })
  w.tables.seed(TableFactory.makeTable({ slug: 'clientes' }))
  w.rows
    .of('clientes')
    .push(
      makeRow({ _id: R1, creator: 'u-1' }),
      makeRow({ _id: R2, creator: 'u-2' }),
    )
  return w
}

function setup(w: MemoryWorld): WorkspaceRowBulkArchiveUseCase {
  return w.build(WorkspaceRowBulkArchiveUseCase)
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

describe('rows > bulk-trash', () => {
  it('trashes every row the guard lets the actor delete', async () => {
    const w = world()

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toEqual({ modified: 2 })
    expect(inTrash(w)).toEqual([R1, R2])
  })

  it('a contributor trashes only their own rows', async () => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, __ownOnly: true })

    expect(result.value).toEqual({ modified: 1 })
    expect(inTrash(w)).toEqual([R1])
  })

  it('skips the rows the guard refuses, and answers 0 when none is left', async () => {
    const w = world()
    w.restrictRows().denied.set(R1, 'Fechado')
    w.restrictRows().hidden.add(R2)

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toEqual({ modified: 0 })
    expect(inTrash(w)).toEqual([])
  })

  it('answers 404 for a table that does not exist', async () => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, slug: 'sumida' })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
    expect(inTrash(w)).toEqual([])
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const failing = new (class extends RowMemoryRepository {
      override bulkTrash(): Promise<never> {
        return Promise.reject(new Error('mongo down'))
      }
    })()

    const result = await setup(world(failing)).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_BULK_ARCHIVE_ERROR',
    })
  })
})
