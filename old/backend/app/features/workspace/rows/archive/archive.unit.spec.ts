import type { Row } from '@lowcodejs/shared'
import type { ServiceMock } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import RowNestedProjectionService from '#services/row-nested-projection/row-nested-projection.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'
import { rowNestedProjection } from '#tests/row-read-fixtures'
import { stubFieldVisibility } from '#tests/unit-fixtures'

import WorkspaceRowArchiveUseCase from './archive.use-case'

const NOW = new Date('2026-10-16T12:00:00Z')
const LIVE = '00000000000000000000aa01'
const TRASHED = '00000000000000000000aa02'

/** A hidden `salario` and a password `senha`. */
const CUSTOMERS = TableFactory.makeTable({
  slug: 'clientes',
  fields: [
    FieldFactory.makeTextShortField({ slug: 'nome' }),
    FieldFactory.makeTextShortField({ slug: 'salario' }),
    FieldFactory.makePasswordField({ slug: 'senha' }),
  ],
})

/** `LIVE` of `u-1` alive and `TRASHED` already in the trash. */
function world(rows?: RowMemoryRepository): MemoryWorld {
  const w = new MemoryWorld({ now: NOW, rows })
  w.tables.seed(CUSTOMERS)
  w.rows.of('clientes').push(
    makeRow({
      _id: LIVE,
      nome: 'Ana',
      salario: '9000',
      senha: 'hash:segredo',
      creator: 'u-1',
    }),
    makeRow({ _id: TRASHED, creator: 'u-1', trashedAt: NOW }),
  )
  return w
}

function setup(
  w: MemoryWorld,
  extra: ReadonlyArray<ServiceMock> = [],
): WorkspaceRowArchiveUseCase {
  return w.build(WorkspaceRowArchiveUseCase, [
    provide(
      RowNestedProjectionService,
      rowNestedProjection(
        stubFieldVisibility(['salario'], { deleteHidden: true }),
        w.tables,
      ),
    ),
    ...extra,
  ])
}

const PAYLOAD = {
  slug: 'clientes',
  _id: LIVE,
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
}

function trashedAtOf(w: MemoryWorld, id: string): unknown {
  return w.rows.of('clientes').find((row) => row._id === id)?.trashedAt
}

describe('rows > send-to-trash', () => {
  it('trashes the row at the clock and answers it masked and projected', async () => {
    const w = world()

    const result = await setup(w).execute(PAYLOAD)

    expect(result.isRight()).toBe(true)
    expect(trashedAtOf(w, LIVE)).toEqual(NOW)
    expect(result.value).toMatchObject({ _id: LIVE, nome: 'Ana' })
    expect(result.value).not.toHaveProperty('salario')
    expect(result.value).not.toMatchObject({ senha: 'hash:segredo' })
  })

  it('answers 409 for a row already in the trash', async () => {
    const result = await setup(world()).execute({ ...PAYLOAD, _id: TRASHED })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'ROW_ALREADY_ARCHIVED',
    })
  })

  it('answers 403 when a contributor trashes a row of someone else', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      actor: actorOf('u-2'),
      __ownOnly: true,
    })

    expect(result.value).toMatchObject({ status: 403, code: 'OWN_ROW_ONLY' })
    expect(trashedAtOf(w, LIVE)).toBeNull()
  })

  it.each([
    ['a contributor', LIVE, { actor: actorOf('u-2'), __ownOnly: true }],
    ['a member, on a row already in the trash', TRASHED, {}],
  ])(
    'answers 404 ROW_NOT_FOUND, as a missing row, to %s who cannot read the row',
    async (_, id, signals) => {
      const w = world()
      w.restrictRows().hidden.add(id)

      const result = await setup(w).execute({ ...PAYLOAD, _id: id, ...signals })

      expect(result.value).toMatchObject({
        status: 404,
        code: 'ROW_NOT_FOUND',
      })
      expect(trashedAtOf(w, LIVE)).toBeNull()
    },
  )

  it('answers 403 with the guard reason, and trashes nothing', async () => {
    const w = world()
    w.restrictRows().denied.set(LIVE, 'Fechado')

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({ status: 403, message: 'Fechado' })
    expect(trashedAtOf(w, LIVE)).toBeNull()
  })

  it.each([
    ['table', { slug: 'sumida' }, 'TABLE_NOT_FOUND'],
    ['row', { _id: '00000000000000000000aa09' }, 'ROW_NOT_FOUND'],
  ])('answers 404 for a %s that does not exist', async (_, change, code) => {
    const result = await setup(world()).execute({ ...PAYLOAD, ...change })

    expect(result.value).toMatchObject({ status: 404, code })
  })

  it('answers 404 when the row is gone by the time it is written', async () => {
    const vanishing = new (class extends RowMemoryRepository {
      override async update(): Promise<Row | null> {
        return null
      }
    })()

    const result = await setup(world(vanishing)).execute(PAYLOAD)

    expect(result.value).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await setup(world(), [
      provide(TableRepository, {
        activeDetailBySlug: (): Promise<never> =>
          Promise.reject(new Error('mongo down')),
      }),
    ]).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_ARCHIVE_ERROR',
    })
  })
})
