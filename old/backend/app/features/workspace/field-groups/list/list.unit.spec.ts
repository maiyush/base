import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { fieldGroup, seedFieldTable } from '#tests/field-fixtures'

import WorkspaceFieldGroupListUseCase from './list.use-case'

function setup(): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  useCase: WorkspaceFieldGroupListUseCase
} {
  const tables = new TableMemoryRepository()
  const fields = new FieldMemoryRepository()
  const useCase = new WorkspaceFieldGroupListUseCase(tables, new I18nService())
  return { tables, fields, useCase }
}

describe('group > list', () => {
  it('answers the fields of the group, and not those of the table', async () => {
    const { tables, fields, useCase } = setup()
    const root = FieldFactory.makeField({ slug: 'cliente' })
    const items = fieldGroup('itens', [
      FieldFactory.makeField({ slug: 'produto' }),
      FieldFactory.makeField({ slug: 'quantidade' }),
    ])
    seedFieldTable(tables, fields, [root, items.field], {
      groups: [items.group],
    })

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      groupSlug: 'itens',
    })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.map((field) => field.slug)).toEqual([
      'produto',
      'quantidade',
    ])
  })

  it('answers 404 GROUP_NOT_FOUND for a group the table does not have', async () => {
    const { tables, fields, useCase } = setup()
    seedFieldTable(tables, fields, [FieldFactory.makeField()])

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      groupSlug: 'nada',
    })

    expect(result.value).toMatchObject({ status: 404, code: 'GROUP_NOT_FOUND' })
  })

  it('answers 404 TABLE_NOT_FOUND for an unknown table', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'nada',
      groupSlug: 'itens',
    })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })
})
