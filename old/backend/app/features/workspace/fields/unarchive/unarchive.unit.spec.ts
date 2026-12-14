import { FieldPresets } from '@lowcodejs/shared'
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
  RecordedEvents,
  seedFieldTable,
} from '#tests/field-fixtures'
import { tableMocks } from '#tests/table-fixtures'

import WorkspaceFieldUnarchiveUseCase from './unarchive.use-case'

const LIST_ONLY = FieldPresets.permissions(true, false, false)

function setup(): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  events: RecordedEvents
  useCase: WorkspaceFieldUnarchiveUseCase
} {
  const tables = new TableMemoryRepository()
  const fields = new FieldMemoryRepository()
  const events = new RecordedEvents()
  const useCase = configureServiceTest({
    service: WorkspaceFieldUnarchiveUseCase,
    mocks: [
      ...tableMocks(tables, fields),
      provide(FieldRepository, fields),
      provide(DomainEventsService, events),
      provide(DateContract, new DateFake(FIELD_NOW)),
    ],
  })
  return { tables, fields, events, useCase }
}

describe('fields > remove-from-trash', () => {
  it('gives back what the trash kept, without announcing', async () => {
    const { tables, fields, events, useCase } = setup()
    const field = FieldFactory.makeField({
      trashed: true,
      trashedAt: FIELD_NOW,
      permissions: FieldPresets.permissions(false, false, false),
      trashedConfig: {
        permissions: LIST_ONLY,
        showInFilter: true,
        required: true,
      },
    })
    seedFieldTable(tables, fields, [field])

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
    })

    expect(result.isRight()).toBe(true)
    expect(await fields.findActiveById(field._id)).toMatchObject({
      trashed: false,
      trashedAt: null,
      trashedConfig: null,
      permissions: LIST_ONLY,
      showInFilter: true,
      required: true,
    })
    expect(events.published).toEqual([])
  })

  it('answers 409 NOT_TRASHED for a field out of the trash', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField()
    seedFieldTable(tables, fields, [field])

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'FIELD_NOT_ARCHIVED',
    })
  })

  it('answers 404 TABLE_NOT_FOUND for an unknown table', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'nada',
      _id: 'x',
    })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })
})
