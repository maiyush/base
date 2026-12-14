import { FIELD_TYPE } from '@lowcodejs/shared'
import type { Row } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { FieldRepository } from '#repositories/field/field.repository'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { provide } from '#tests/di-fixtures'
import { seedFieldTable } from '#tests/field-fixtures'
import { tableMocks } from '#tests/table-fixtures'

import WorkspaceFieldDeleteCategoryUseCase from './delete-category.use-case'

const NOW = new Date('2026-01-15T12:00:00.000Z')

/** A row of `clientes` classified under `tipo`. */
function classified(ids: string[]): Row {
  return {
    _id: 'r-1',
    tipo: ids,
    createdAt: NOW,
    updatedAt: NOW,
    trashedAt: null,
  }
}

function setup(): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  rows: RowMemoryRepository
  useCase: WorkspaceFieldDeleteCategoryUseCase
} {
  const tables = new TableMemoryRepository()
  const fields = new FieldMemoryRepository()
  const rows = new RowMemoryRepository(NOW)
  const useCase = configureServiceTest({
    service: WorkspaceFieldDeleteCategoryUseCase,
    mocks: [
      ...tableMocks(tables, fields),
      provide(RowRepository, rows),
      provide(FieldRepository, fields),
    ],
  })
  return { tables, fields, rows, useCase }
}

describe('fields > delete-category', () => {
  it('removes the node with its children and pulls them from the rows', async () => {
    const { tables, fields, rows, useCase } = setup()
    const field = FieldFactory.makeField({
      slug: 'tipo',
      type: FIELD_TYPE.CATEGORY,
      category: [
        {
          id: 'hw',
          label: 'Hardware',
          children: [{ id: 'mouse', label: 'Mouse', children: [] }],
        },
        { id: 'sw', label: 'Software', children: [] },
      ],
    })
    seedFieldTable(tables, fields, [field])
    rows.of('clientes').push(classified(['mouse', 'sw']))

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
      categoryId: 'hw',
    })

    expect(result.isRight() && result.value.removedIds).toEqual(['hw', 'mouse'])
    expect((await fields.findActiveById(field._id))?.category).toEqual([
      { id: 'sw', label: 'Software', children: [] },
    ])
    expect(rows.of('clientes')[0]?.tipo).toEqual(['sw'])
  })

  it('answers 404 CATEGORY_NOT_FOUND for an unknown node, touching nothing', async () => {
    const { tables, fields, rows, useCase } = setup()
    const field = FieldFactory.makeField({
      slug: 'tipo',
      type: FIELD_TYPE.CATEGORY,
      category: [],
    })
    seedFieldTable(tables, fields, [field])
    rows.of('clientes').push(classified(['nada']))

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
      categoryId: 'nada',
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'CATEGORY_NOT_FOUND',
    })
    expect(rows.of('clientes')[0]?.tipo).toEqual(['nada'])
  })

  it('answers 400 INVALID_FIELD_TYPE for a field that is not CATEGORY', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField()
    seedFieldTable(tables, fields, [field])

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
      categoryId: 'hw',
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'INVALID_FIELD_TYPE',
    })
  })
})
