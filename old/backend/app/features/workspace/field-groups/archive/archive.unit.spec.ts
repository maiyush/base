import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { FieldRepository } from '#repositories/field/field.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import DomainEventsService from '#services/domain-events/domain-events.service'
import { provide } from '#tests/di-fixtures'
import {
  FIELD_NOW,
  fieldGroup,
  RecordedEvents,
  seedFieldTable,
} from '#tests/field-fixtures'
import { tableMocks } from '#tests/table-fixtures'

import WorkspaceFieldGroupArchiveUseCase from './archive.use-case'

function setup(): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  events: RecordedEvents
  useCase: WorkspaceFieldGroupArchiveUseCase
} {
  const tables = new TableMemoryRepository()
  const fields = new FieldMemoryRepository()
  const events = new RecordedEvents()
  const useCase = configureServiceTest({
    service: WorkspaceFieldGroupArchiveUseCase,
    mocks: [
      ...tableMocks(tables, fields),
      provide(FieldRepository, fields),
      provide(DomainEventsService, events),
      provide(DateContract, new DateFake(FIELD_NOW)),
    ],
  })
  return { tables, fields, events, useCase }
}

describe('group > send-to-trash', () => {
  it('trashes the field of the group and announces it', async () => {
    const { tables, fields, events, useCase } = setup()
    const sub = FieldFactory.makeField({ slug: 'quantidade' })
    const items = fieldGroup('itens', [sub])
    seedFieldTable(tables, fields, [items.field], { groups: [items.group] })

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      groupSlug: 'itens',
      fieldId: sub._id,
    })

    expect(result.isRight()).toBe(true)
    expect(await fields.findActiveById(sub._id)).toBeNull()
    expect(events.published).toMatchObject([
      { name: 'field.removed', payload: { fieldSlug: 'quantidade' } },
    ])
  })

  it('answers 404 FIELD_NOT_FOUND for a field of the table, not of the group', async () => {
    const { tables, fields, useCase } = setup()
    const root = FieldFactory.makeField({ slug: 'nome' })
    const items = fieldGroup('itens', [])
    seedFieldTable(tables, fields, [root, items.field], {
      groups: [items.group],
    })

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      groupSlug: 'itens',
      fieldId: root._id,
    })

    expect(result.value).toMatchObject({ status: 404, code: 'FIELD_NOT_FOUND' })
  })

  it('answers 403 FIELD_LOCKED for a locked field of the group', async () => {
    const { tables, fields, useCase } = setup()
    const sub = FieldFactory.makeField({ locked: true })
    const items = fieldGroup('itens', [sub])
    seedFieldTable(tables, fields, [items.field], { groups: [items.group] })

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      groupSlug: 'itens',
      fieldId: sub._id,
    })

    expect(result.value).toMatchObject({ status: 403, code: 'FIELD_LOCKED' })
    expect(await fields.findActiveById(sub._id)).not.toBeNull()
  })
})
