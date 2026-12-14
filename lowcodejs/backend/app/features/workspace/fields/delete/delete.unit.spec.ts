import type { Row } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { FieldRepository } from '#repositories/field/field.repository'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import DomainEventsService from '#services/domain-events/domain-events.service'
import { provide } from '#tests/di-fixtures'
import {
  FIELD_NOW,
  fieldGroup,
  RecordedEvents,
  seedFieldTable,
} from '#tests/field-fixtures'
import { tableMocks } from '#tests/table-fixtures'

import WorkspaceFieldDeleteUseCase from './delete.use-case'

/** A row of `clientes` holding a value in `slug`, for the field to clear. */
function rowWith(slug: string, value: string): Row {
  return {
    _id: 'r-1',
    [slug]: value,
    createdAt: FIELD_NOW,
    updatedAt: FIELD_NOW,
    trashedAt: null,
  }
}

/** A field store whose first `delete` throws, after the table already let go. */
class FailingDeleteFields extends FieldMemoryRepository {
  private failed = false

  override async delete(id: string): Promise<void> {
    if (this.failed) return super.delete(id)
    this.failed = true
    throw new Error('delete failed')
  }
}

function setup(fields: FieldMemoryRepository = new FieldMemoryRepository()): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  events: RecordedEvents
  rows: RowMemoryRepository
  useCase: WorkspaceFieldDeleteUseCase
} {
  const tables = new TableMemoryRepository()
  const events = new RecordedEvents()
  const rows = new RowMemoryRepository(FIELD_NOW)
  const useCase = configureServiceTest({
    service: WorkspaceFieldDeleteUseCase,
    mocks: [
      ...tableMocks(tables, fields),
      provide(UnitOfWork, new MemoryUnitOfWork()),
      provide(DomainEventsService, events),
      provide(FieldRepository, fields),
      provide(RowRepository, rows),
    ],
  })
  return { tables, fields, events, rows, useCase }
}

describe('fields > delete', () => {
  it('deletes a trashed field for good, its data first', async () => {
    const { tables, fields, events, rows, useCase } = setup()
    const field = FieldFactory.makeField({
      slug: 'antigo',
      trashed: true,
      trashedAt: FIELD_NOW,
    })
    seedFieldTable(tables, fields, [field])
    rows.of('clientes').push(rowWith('antigo', 'valor velho'))

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
    })

    expect(result.isRight()).toBe(true)
    expect(fields.all()).toEqual([])
    expect(rows.of('clientes')[0]).not.toHaveProperty('antigo')
    expect(events.published).toMatchObject([
      { name: 'field.removed', payload: { fieldSlug: 'antigo' } },
    ])
  })

  it('answers 409 FIELD_NOT_TRASHED for a live field, keeping it', async () => {
    const { tables, fields, rows, useCase } = setup()
    const field = FieldFactory.makeField()
    seedFieldTable(tables, fields, [field])
    rows.of('clientes').push(rowWith(field.slug, 'fica'))

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'FIELD_NOT_ARCHIVED',
    })
    expect(fields.all()).toHaveLength(1)
    expect(rows.of('clientes')[0]).toHaveProperty(field.slug, 'fica')
  })

  it('answers 403 NATIVE_FIELD_CANNOT_BE_DELETED for a native field', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField({
      native: true,
      locked: true,
      trashed: true,
    })
    seedFieldTable(tables, fields, [field])

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
    })

    expect(result.value).toMatchObject({
      status: 403,
      code: 'NATIVE_FIELD_CANNOT_BE_DELETED',
    })
  })

  it('deletes a trashed field of a group out of the group', async () => {
    const { tables, fields, useCase } = setup()
    const sub = FieldFactory.makeField({ trashed: true, trashedAt: FIELD_NOW })
    const items = fieldGroup('itens', [sub])
    seedFieldTable(tables, fields, [items.field], { groups: [items.group] })

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: sub._id,
      group: 'itens',
    })

    expect(result.isRight()).toBe(true)
    expect(fields.all().map((field) => field._id)).toEqual([items.field._id])
  })

  it('puts the field back in the table when deleting its document throws, and the retry finishes', async () => {
    const { tables, fields, events, useCase } = setup(new FailingDeleteFields())
    const kept = FieldFactory.makeField({ slug: 'nome' })
    const field = FieldFactory.makeField({
      slug: 'antigo',
      trashed: true,
      trashedAt: FIELD_NOW,
    })
    // The field in the middle of each order, as a create leaves it.
    const order = [kept._id, field._id, 'nativo']
    seedFieldTable(tables, fields, [field, kept], {
      fieldOrderList: order,
      fieldOrderForm: order,
      fieldOrderFilter: order,
      fieldOrderDetail: order,
    })
    const before = await tables.activeDetailBySlug('clientes')

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
    })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_FIELD_DELETE_ERROR',
    })
    const after = await tables.activeDetailBySlug('clientes')
    expect(after?.fields.map((item) => item._id)).toContain(field._id)
    expect(after?.fieldOrderList).toEqual(before?.fieldOrderList)
    expect(after?.fieldOrderForm).toEqual(before?.fieldOrderForm)
    expect(after?._schema).toEqual(before?._schema)
    expect(events.published).toEqual([])

    const retried = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
    })

    expect(retried.isRight()).toBe(true)
    expect(fields.all().map((item) => item._id)).toEqual([kept._id])
  })

  it('puts the field back in its group when deleting its document throws', async () => {
    const { tables, fields, useCase } = setup(new FailingDeleteFields())
    const sub = FieldFactory.makeField({ trashed: true, trashedAt: FIELD_NOW })
    const items = fieldGroup('itens', [sub])
    seedFieldTable(tables, fields, [items.field], { groups: [items.group] })

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: sub._id,
      group: 'itens',
    })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_FIELD_DELETE_ERROR',
    })
    const after = await tables.activeDetailBySlug('clientes')
    expect(
      after?.groups
        .find((group) => group.slug === 'itens')
        ?.fields.map((item) => item._id),
    ).toEqual([sub._id])
  })

  it('answers 404 GROUP_NOT_FOUND for an unknown group', async () => {
    const { tables, fields, useCase } = setup()
    seedFieldTable(tables, fields, [])

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: 'x',
      group: 'nada',
    })

    expect(result.value).toMatchObject({ status: 404, code: 'GROUP_NOT_FOUND' })
  })
})
