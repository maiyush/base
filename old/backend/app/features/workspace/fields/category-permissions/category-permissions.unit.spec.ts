import { FIELD_TYPE, PERMISSION_TARGET } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { seedFieldTable } from '#tests/field-fixtures'

import WorkspaceFieldCategoryPermissionsUseCase from './category-permissions.use-case'

const TREE = [
  {
    id: 'rh',
    label: 'RH',
    children: [{ id: 'folha', label: 'Folha', children: [] }],
  },
]
const BOARD = { kind: PERMISSION_TARGET.GROUP, group: 'diretoria' }

function setup(): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  useCase: WorkspaceFieldCategoryPermissionsUseCase
} {
  const tables = new TableMemoryRepository()
  const fields = new FieldMemoryRepository()
  const useCase = new WorkspaceFieldCategoryPermissionsUseCase(
    tables,
    fields,
    new I18nService(),
  )
  return { tables, fields, useCase }
}

describe('fields > category-permissions', () => {
  it('stores the actions sent on the node and leaves out the absent ones', async () => {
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
      categoryId: 'folha',
      VIEW_ROW: BOARD,
      UPDATE_ROW: null,
    })

    expect(result.isRight()).toBe(true)
    const stored = await fields.findActiveById(field._id)
    expect(stored?.category[0]?.children[0]?.permissions).toEqual({
      VIEW_ROW: BOARD,
    })
    expect(stored?.category[0]?.permissions).toBeUndefined()
  })

  it('answers 404 CATEGORY_NOT_FOUND for an unknown node', async () => {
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
      categoryId: 'nada',
      VIEW_ROW: BOARD,
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'CATEGORY_NOT_FOUND',
    })
  })

  it('answers 400 INVALID_FIELD_TYPE for a field that is not a CATEGORY', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeTextShortField()
    seedFieldTable(tables, fields, [field])

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
      categoryId: 'rh',
      VIEW_ROW: BOARD,
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'INVALID_FIELD_TYPE',
    })
  })
})
