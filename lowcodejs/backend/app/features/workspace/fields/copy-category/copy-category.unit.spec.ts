import { FIELD_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { seedFieldTable } from '#tests/field-fixtures'

import WorkspaceFieldCopyCategoryUseCase from './copy-category.use-case'

const TREE = [
  {
    id: 'a',
    label: 'Artigos',
    children: [{ id: 'a1', label: 'Metadados', children: [] }],
  },
  { id: 'l', label: 'Livros', children: [] },
]

function setup(): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  useCase: WorkspaceFieldCopyCategoryUseCase
} {
  const tables = new TableMemoryRepository()
  const fields = new FieldMemoryRepository()
  const useCase = new WorkspaceFieldCopyCategoryUseCase(
    tables,
    fields,
    new I18nService(),
  )
  return { tables, fields, useCase }
}

describe('fields > copy-category', () => {
  it('pastes a copy with new ids under the target', async () => {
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
    if (!result.isRight()) return
    const copy = result.value.node
    expect(copy.label).toBe('Artigos')
    expect(copy.id).not.toBe('a')
    expect(copy.children[0]?.id).not.toBe('a1')
    const stored = await fields.findActiveById(field._id)
    expect(stored?.category[1]?.children[0]?.id).toBe(copy.id)
    expect(stored?.category[0]?.id).toBe('a')
  })

  it('names the copy "(cópia)" when pasted beside the original', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField({
      type: FIELD_TYPE.CATEGORY,
      category: TREE,
    })
    seedFieldTable(tables, fields, [field])

    const first = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
      categoryId: 'l',
      parentId: null,
    })
    const second = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
      categoryId: 'l',
    })

    expect(first.isRight() && first.value.node.label).toBe('Livros (cópia)')
    expect(second.isRight() && second.value.node.label).toBe('Livros (cópia 2)')
  })

  it('answers 404 for an unknown target parent', async () => {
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
      parentId: 'x',
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'PARENT_CATEGORY_NOT_FOUND',
    })
  })
})
