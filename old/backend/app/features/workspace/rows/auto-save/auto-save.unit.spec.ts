import { right, ROW_STATUS } from '@lowcodejs/shared'
import type { ServiceMock } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { TableRepository } from '#repositories/table/table.repository'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import PermissionService from '#services/permission/permission.service'
import RowNestedProjectionService from '#services/row-nested-projection/row-nested-projection.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { rowNestedProjection } from '#tests/row-read-fixtures'
import { stubFieldVisibility } from '#tests/unit-fixtures'

import WorkspaceRowAutoSaveUseCase from './auto-save.use-case'

const NOW = new Date('2026-10-16T12:00:00Z')
const DRAFT = '00000000000000000000cc01'
const PUBLISHED = '00000000000000000000cc02'

type World = {
  readonly memory: MemoryWorld
  /** Accounts whose UPDATE_ROW on the table is own-only (contributor). */
  readonly contributors: Set<string>
}

/**
 * `clientes` with a required `nome`, a `salario` hidden on the form, a
 * password `senha` and a file `anexo`. `DRAFT` (of `u-1`) is a draft;
 * `PUBLISHED` is not.
 */
function world(): World {
  const memory = new MemoryWorld({ now: NOW })
  memory.tables.seed(
    TableFactory.makeTable({
      slug: 'clientes',
      fields: [
        FieldFactory.makeTextShortField({ slug: 'nome', required: true }),
        FieldFactory.makeTextShortField({ slug: 'salario' }),
        FieldFactory.makePasswordField({ slug: 'senha' }),
        FieldFactory.makeFileField({ slug: 'anexo' }),
      ],
    }),
  )
  memory.rows.seed(
    'clientes',
    {
      _id: DRAFT,
      nome: 'Ana',
      creator: 'u-1',
      status: ROW_STATUS.DRAFT,
      trashedAt: null,
    },
    {
      _id: PUBLISHED,
      nome: 'Bia',
      creator: 'u-1',
      status: ROW_STATUS.PUBLISHED,
      trashedAt: null,
    },
  )
  return { memory, contributors: new Set<string>() }
}

function setup(
  w: World,
  extra: ReadonlyArray<ServiceMock> = [],
): WorkspaceRowAutoSaveUseCase {
  const visibility = stubFieldVisibility(['salario'], { deleteHidden: true })
  return w.memory.build(WorkspaceRowAutoSaveUseCase, [
    provide(PermissionService, {
      ownOnlyFor: async (_table: unknown, actorUserId?: string) =>
        right(w.contributors.has(actorUserId ?? '')),
    }),
    provide(FieldVisibilityService, visibility),
    provide(
      RowNestedProjectionService,
      rowNestedProjection(visibility, w.memory.tables),
    ),
    ...extra,
  ])
}

const PAYLOAD = {
  slug: 'clientes',
  data: { salario: '9000', senha: 'Rascunho!1' },
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
}

function stored(w: World, id: string): unknown {
  return w.memory.rows.of('clientes').find((row) => row._id === id)
}

describe('rows > auto-save', () => {
  it('without an id, creates a draft of the actor even with the required missing', async () => {
    const w = world()

    const result = await setup(w).execute(PAYLOAD)

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value).not.toMatchObject({ senha: 'Rascunho!1' })
    expect(stored(w, result.value._id)).toMatchObject({
      status: 'draft',
      draftAt: NOW,
      creator: 'u-1',
      senha: 'hash:Rascunho!1',
    })
    expect(stored(w, result.value._id)).not.toHaveProperty('salario')
  })

  it('with the id of a draft, saves the change and keeps it a draft', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      _id: DRAFT,
      data: { nome: 'Ana Maria' },
    })

    expect(result.value).toMatchObject({ _id: DRAFT, nome: 'Ana Maria' })
    expect(stored(w, DRAFT)).toMatchObject({ status: 'draft' })
  })

  it('answers 409 for a published row, and keeps it published', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      _id: PUBLISHED,
      data: { nome: 'Outro' },
    })

    expect(result.value).toMatchObject({ status: 409, code: 'ROW_NOT_DRAFT' })
    expect(stored(w, PUBLISHED)).toMatchObject({
      nome: 'Bia',
      status: 'published',
    })
  })

  it('answers 422 for a filled field of the wrong shape', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      data: { nome: ['a', 'b'] },
    })

    expect(result.value).toMatchObject({
      status: 422,
      errors: { nome: expect.any(String) },
    })
    expect(w.memory.rows.of('clientes')).toHaveLength(2)
  })

  it('answers 422 for a file that is not the actor upload', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      data: { anexo: ['arq-alheio'] },
    })

    expect(result.value).toMatchObject({
      status: 422,
      errors: { anexo: expect.any(String) },
    })
    expect(w.memory.rows.of('clientes')).toHaveLength(2)
  })

  it('answers 403 with the guard reason when it refuses the new row', async () => {
    const w = world()
    w.memory.restrictRows().createDenied = 'Fora do horario'

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 403,
      message: 'Fora do horario',
    })
    expect(w.memory.rows.of('clientes')).toHaveLength(2)
  })

  it('a contributor of the table cannot save over a draft of someone else', async () => {
    const w = world()
    w.contributors.add('u-2')

    const result = await setup(w).execute({
      ...PAYLOAD,
      _id: DRAFT,
      actor: actorOf('u-2'),
    })

    expect(result.value).toMatchObject({ status: 403, code: 'OWN_ROW_ONLY' })
    expect(stored(w, DRAFT)).toMatchObject({ nome: 'Ana' })
  })

  it.each([
    ['a contributor', DRAFT, 'u-2'],
    ['the author, on a published row', PUBLISHED, 'u-1'],
  ])(
    'answers 404 ROW_NOT_FOUND, as a missing row, to %s who cannot read the row',
    async (_, id, actorId) => {
      const w = world()
      w.contributors.add('u-2')
      w.memory.restrictRows().hidden.add(id)

      const result = await setup(w).execute({
        ...PAYLOAD,
        _id: id,
        actor: actorOf(actorId),
      })

      expect(result.value).toMatchObject({
        status: 404,
        code: 'ROW_NOT_FOUND',
      })
      expect(stored(w, DRAFT)).toMatchObject({ nome: 'Ana' })
      expect(stored(w, PUBLISHED)).toMatchObject({ nome: 'Bia' })
    },
  )

  it('answers the guard refusal on an existing draft, and writes nothing', async () => {
    const w = world()
    w.memory.restrictRows().denied.set(DRAFT, 'Fechado')

    const result = await setup(w).execute({
      ...PAYLOAD,
      _id: DRAFT,
      data: { nome: 'Outra' },
    })

    expect(result.value).toMatchObject({ status: 403, message: 'Fechado' })
    expect(stored(w, DRAFT)).toMatchObject({ nome: 'Ana' })
  })

  it.each([
    ['table', { slug: 'sumida' }, 'TABLE_NOT_FOUND'],
    ['row', { _id: '00000000000000000000cc09' }, 'ROW_NOT_FOUND'],
  ])('answers 404 for a %s that does not exist', async (_, change, code) => {
    const result = await setup(world()).execute({ ...PAYLOAD, ...change })

    expect(result.value).toMatchObject({ status: 404, code })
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
      code: 'WORKSPACE_ROW_AUTO_SAVE_ERROR',
    })
  })
})
