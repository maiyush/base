import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { fieldGroup, seedFieldTable } from '#tests/field-fixtures'

import WorkspaceFieldGroupShowUseCase from './show.use-case'

function setup(): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  useCase: WorkspaceFieldGroupShowUseCase
} {
  const tables = new TableMemoryRepository()
  const fields = new FieldMemoryRepository()
  const useCase = new WorkspaceFieldGroupShowUseCase(
    fields,
    tables,
    new I18nService(),
  )
  return { tables, fields, useCase }
}

describe('group > show', () => {
  it('answers the field of the group', async () => {
    const { tables, fields, useCase } = setup()
    const sub = FieldFactory.makeField({ slug: 'quantidade' })
    const items = fieldGroup('itens', [sub])
    seedFieldTable(tables, fields, [items.field], { groups: [items.group] })

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      groupSlug: 'itens',
      fieldId: sub._id,
    })

    expect(result.isRight() && result.value).toMatchObject({
      _id: sub._id,
      slug: 'quantidade',
    })
  })

  it('answers 404 FIELD_NOT_FOUND for a field of the table, not of the group', async () => {
    const { tables, fields, useCase } = setup()
    const root = FieldFactory.makeField()
    const items = fieldGroup('itens', [])
    seedFieldTable(tables, fields, [root, items.field], {
      groups: [items.group],
    })

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      groupSlug: 'itens',
      fieldId: root._id,
    })

    expect(result.value).toMatchObject({ status: 404, code: 'FIELD_NOT_FOUND' })
  })
})
