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

import WorkspaceFieldArchiveUseCase from './archive.use-case'

const LIST_ONLY = FieldPresets.permissions(true, false, false)

function setup(): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  events: RecordedEvents
  useCase: WorkspaceFieldArchiveUseCase
} {
  const tables = new TableMemoryRepository()
  const fields = new FieldMemoryRepository()
  const events = new RecordedEvents()
  const useCase = configureServiceTest({
    service: WorkspaceFieldArchiveUseCase,
    mocks: [
      ...tableMocks(tables, fields),
      provide(FieldRepository, fields),
      provide(DomainEventsService, events),
      provide(DateContract, new DateFake(FIELD_NOW)),
    ],
  })
  return { tables, fields, events, useCase }
}

describe('fields > send-to-trash', () => {
  it('trashes the field, keeping what the trash turns off, and announces it', async () => {
    const { tables, fields, events, useCase } = setup()
    const field = FieldFactory.makeField({
      slug: 'status',
      required: true,
      showInFilter: true,
      permissions: LIST_ONLY,
    })
    seedFieldTable(tables, fields, [field])

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
    })

    expect(result.isRight()).toBe(true)
    expect(await fields.findActiveById(field._id)).toBeNull()
    expect(fields.all()[0]).toMatchObject({
      trashed: true,
      trashedAt: FIELD_NOW,
      required: false,
      showInFilter: false,
      trashedConfig: {
        permissions: LIST_ONLY,
        showInFilter: true,
        required: true,
      },
    })
    expect(events.published).toEqual([
      {
        name: 'field.removed',
        payload: {
          tableSlug: 'clientes',
          fieldId: field._id,
          fieldSlug: 'status',
        },
      },
    ])
  })

  it('answers 403 NATIVE_FIELD_CANNOT_BE_TRASHED for a native field', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField({ native: true, locked: true })
    seedFieldTable(tables, fields, [field])

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
    })

    expect(result.value).toMatchObject({
      status: 403,
      code: 'NATIVE_FIELD_CANNOT_BE_TRASHED',
    })
    expect(await fields.findActiveById(field._id)).not.toBeNull()
  })

  it('answers 409 ALREADY_TRASHED for a field in the trash', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField({
      trashed: true,
      trashedAt: FIELD_NOW,
    })
    seedFieldTable(tables, fields, [field])

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'FIELD_ALREADY_ARCHIVED',
    })
  })

  it('answers 404 FIELD_NOT_FOUND for a field of another table', async () => {
    const { tables, fields, useCase } = setup()
    seedFieldTable(tables, fields, [FieldFactory.makeField()])
    const alien = FieldFactory.makeField()
    fields.seed(alien)

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: alien._id,
    })

    expect(result.value).toMatchObject({ status: 404, code: 'FIELD_NOT_FOUND' })
    expect(await fields.findActiveById(alien._id)).not.toBeNull()
  })
})
