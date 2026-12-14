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
  fieldGroup,
  RecordedEvents,
  seedFieldTable,
} from '#tests/field-fixtures'
import { tableMocks } from '#tests/table-fixtures'

import WorkspaceFieldGroupUnarchiveUseCase from './unarchive.use-case'

function setup(): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  useCase: WorkspaceFieldGroupUnarchiveUseCase
} {
  const tables = new TableMemoryRepository()
  const fields = new FieldMemoryRepository()
  const useCase = configureServiceTest({
    service: WorkspaceFieldGroupUnarchiveUseCase,
    mocks: [
      ...tableMocks(tables, fields),
      provide(FieldRepository, fields),
      provide(DomainEventsService, new RecordedEvents()),
      provide(DateContract, new DateFake(FIELD_NOW)),
    ],
  })
  return { tables, fields, useCase }
}

describe('group > remove-from-trash', () => {
  it('brings the field of the group back visible when nothing was kept', async () => {
    const { tables, fields, useCase } = setup()
    const sub = FieldFactory.makeField({
      trashed: true,
      trashedAt: FIELD_NOW,
      trashedConfig: null,
      permissions: FieldPresets.permissions(false, false, false),
    })
    const items = fieldGroup('itens', [sub])
    seedFieldTable(tables, fields, [items.field], { groups: [items.group] })

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      groupSlug: 'itens',
      fieldId: sub._id,
    })

    expect(result.isRight()).toBe(true)
    expect(await fields.findActiveById(sub._id)).toMatchObject({
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      required: false,
    })
  })

  it('answers 409 NOT_TRASHED for a field out of the trash', async () => {
    const { tables, fields, useCase } = setup()
    const sub = FieldFactory.makeField()
    const items = fieldGroup('itens', [sub])
    seedFieldTable(tables, fields, [items.field], { groups: [items.group] })

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      groupSlug: 'itens',
      fieldId: sub._id,
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'FIELD_NOT_ARCHIVED',
    })
  })

  it('answers 404 GROUP_NOT_FOUND for an unknown group', async () => {
    const { tables, fields, useCase } = setup()
    seedFieldTable(tables, fields, [])

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      groupSlug: 'nada',
      fieldId: 'x',
    })

    expect(result.value).toMatchObject({ status: 404, code: 'GROUP_NOT_FOUND' })
  })
})
