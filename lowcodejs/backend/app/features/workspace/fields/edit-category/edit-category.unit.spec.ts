import { FIELD_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { seedFieldTable } from '#tests/field-fixtures'

import WorkspaceFieldEditCategoryUseCase from './edit-category.use-case'

const TREE = [
  {
    id: 'a',
    label: 'Artigos',
    children: [
      { id: 'a1', label: 'Metadados', children: [] },
      { id: 'a2', label: 'Web', children: [] },
    ],
  },
  { id: 'l', label: 'Livros', children: [] },
]

function setup(): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  useCase: WorkspaceFieldEditCategoryUseCase
} {
  const tables = new TableMemoryRepository()
  const fields = new FieldMemoryRepository()
  const useCase = new WorkspaceFieldEditCategoryUseCase(
    tables,
    fields,
    new I18nService(),
  )
  return { tables, fields, useCase }
}

describe('fields > edit-category', () => {
  it('renames in place, keeping the position', async () => {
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
      categoryId: 'a1',
      label: 'Metadata',
    })

    expect(result.isRight()).toBe(true)
    const stored = await fields.findActiveById(field._id)
    expect(stored?.category[0]?.children.map((c) => c.label)).toEqual([
      'Metadata',
      'Web',
    ])
  })

  it('moves a node with its children to another parent (cut and paste)', async () => {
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
      categoryId: 'a',
      parentId: 'l',
    })

    expect(result.isRight()).toBe(true)
    const stored = await fields.findActiveById(field._id)
    expect(stored?.category.map((c) => c.id)).toEqual(['l'])
    expect(stored?.category[0]?.children[0]?.children).toHaveLength(2)
  })

  it('reorders among siblings and moves to the root', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField({
      type: FIELD_TYPE.CATEGORY,
      category: TREE,
    })
    seedFieldTable(tables, fields, [field])

    await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
      categoryId: 'a2',
      parentId: null,
      index: 0,
    })

    const stored = await fields.findActiveById(field._id)
    expect(stored?.category.map((c) => c.id)).toEqual(['a2', 'a', 'l'])
  })

  it('refuses to move a node into its own descendant', async () => {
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
      categoryId: 'a',
      parentId: 'a1',
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'CATEGORY_MOVE_INTO_ITSELF',
    })
    expect((await fields.findActiveById(field._id))?.category).toEqual(TREE)
  })

  it('answers 409 when the label is taken at the target level', async () => {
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
      categoryId: 'a1',
      label: ' livros',
      parentId: null,
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'CATEGORY_ALREADY_EXISTS',
    })
  })

  it('answers 404 for an unknown node', async () => {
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
      categoryId: 'x',
      label: 'X',
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'CATEGORY_NOT_FOUND',
    })
  })
})
