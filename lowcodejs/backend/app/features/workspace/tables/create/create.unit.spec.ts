import { TABLE_PROFILE, TABLE_STYLE } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { DateFake } from '#services/date/date.fake'
import SlugService from '#services/slug/slug.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  OWNER_ID,
  seedTable,
  TABLE_NOW,
  tableMocks,
} from '#tests/table-fixtures'

import WorkspaceTableCreateUseCase from './create.use-case'

function setup(tables: TableMemoryRepository): {
  fields: FieldMemoryRepository
  useCase: WorkspaceTableCreateUseCase
} {
  const fields = new FieldMemoryRepository()
  const useCase = configureServiceTest({
    service: WorkspaceTableCreateUseCase,
    mocks: [
      ...tableMocks(tables, fields),
      provide(SlugService, new SlugService(new DateFake(TABLE_NOW))),
    ],
  })
  return { fields, useCase }
}

describe('tables > create', () => {
  it('provisions the table with the slug of the name, the owner as OWNER', async () => {
    const tables = new TableMemoryRepository()
    const { fields, useCase } = setup(tables)

    const result = await useCase.execute({
      name: 'Clientes VIP',
      style: TABLE_STYLE.KANBAN,
      actor: actorOf(OWNER_ID),
    })

    expect(result.isRight()).toBe(true)
    const stored = await tables.activeDetailBySlug('clientes-vip')
    expect(stored).toMatchObject({
      name: 'Clientes VIP',
      style: TABLE_STYLE.KANBAN,
      members: [{ user: OWNER_ID, profile: TABLE_PROFILE.OWNER }],
    })
    expect(stored?.owner._id).toBe(OWNER_ID)
    // The natives, then the default "Nome", which comes first in the orders.
    const ids = fields.all().map((field) => field._id)
    const nameField = ids.slice(-1)
    expect(stored?.fieldOrderList).toEqual([...nameField, ...ids.slice(0, -1)])
  })

  it('answers 409 TABLE_ALREADY_EXISTS for a slug in the trash too', async () => {
    const tables = new TableMemoryRepository()
    seedTable(tables, { slug: 'clientes', trashed: true, trashedAt: TABLE_NOW })
    const { useCase } = setup(tables)

    const result = await useCase.execute({
      name: 'Clientes',
      style: 'LIST',
      actor: actorOf(OWNER_ID),
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'TABLE_ALREADY_EXISTS',
    })
  })

  it('answers 422 INVALID_TABLE_SLUG for a reserved or empty slug', async () => {
    const { useCase } = setup(new TableMemoryRepository())

    const reserved = await useCase.execute({
      name: 'Paginated',
      style: 'LIST',
      actor: actorOf(OWNER_ID),
    })
    const empty = await useCase.execute({
      name: '___',
      style: 'LIST',
      actor: actorOf(OWNER_ID),
    })

    expect(reserved.value).toMatchObject({
      status: 422,
      code: 'INVALID_TABLE_SLUG',
    })
    expect(empty.value).toMatchObject({
      status: 422,
      code: 'INVALID_TABLE_SLUG',
    })
  })

  it('answers 400 OWNER_REQUIRED without an actor', async () => {
    const { useCase } = setup(new TableMemoryRepository())

    const result = await useCase.execute({
      name: 'Clientes',
      style: 'LIST',
      actor: actorOf(''),
    })

    expect(result.value).toMatchObject({ status: 400, code: 'OWNER_REQUIRED' })
  })
})
