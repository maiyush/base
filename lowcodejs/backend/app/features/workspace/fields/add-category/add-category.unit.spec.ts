import { FIELD_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { seedFieldTable } from '#tests/field-fixtures'

import WorkspaceFieldAddCategoryUseCase from './add-category.use-case'

const TREE = [{ id: 'hw', label: 'Hardware', children: [] }]

function setup(): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  useCase: WorkspaceFieldAddCategoryUseCase
} {
  const tables = new TableMemoryRepository()
  const fields = new FieldMemoryRepository()
  const useCase = new WorkspaceFieldAddCategoryUseCase(
    tables,
    fields,
    new I18nService(),
  )
  return { tables, fields, useCase }
}

describe('fields > add-category', () => {
  it('adds the node under its parent and stores the tree', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField({
      type: FIELD_TYPE.CATEGORY,
      category: TREE,
    })
    seedFieldTable(tables, fields, [field])

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
      label: 'Mouse',
      parentId: 'hw',
    })

    expect(result.isRight()).toBe(true)
    if (!result.isRight()) return
    expect(result.value.node).toMatchObject({ label: 'Mouse', parentId: 'hw' })
    const stored = await fields.findActiveById(field._id)
    expect(stored?.category[0]?.children).toEqual([
      { id: result.value.node.id, label: 'Mouse', children: [] },
    ])
  })

  it('answers 409 CATEGORY_ALREADY_EXISTS for a repeated sibling', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField({
      type: FIELD_TYPE.CATEGORY,
      category: TREE,
    })
    seedFieldTable(tables, fields, [field])

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
      label: ' hardware',
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'CATEGORY_ALREADY_EXISTS',
    })
  })

  it('answers 403 FIELD_LOCKED for a locked field, before the tree', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField({
      type: FIELD_TYPE.CATEGORY,
      category: TREE,
      locked: true,
    })
    seedFieldTable(tables, fields, [field])

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
      label: 'Hardware',
    })

    expect(result.value).toMatchObject({ status: 403, code: 'FIELD_LOCKED' })
  })

  it('answers 404 PARENT_CATEGORY_NOT_FOUND for an unknown parent', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField({
      type: FIELD_TYPE.CATEGORY,
      category: TREE,
    })
    seedFieldTable(tables, fields, [field])

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
      label: 'Mouse',
      parentId: 'nada',
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'PARENT_CATEGORY_NOT_FOUND',
    })
    expect((await fields.findActiveById(field._id))?.category).toEqual(TREE)
  })
})
