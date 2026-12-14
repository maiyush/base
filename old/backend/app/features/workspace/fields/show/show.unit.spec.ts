import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { FIELD_NOW, seedFieldTable } from '#tests/field-fixtures'

import WorkspaceFieldShowUseCase from './show.use-case'

function setup(): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  useCase: WorkspaceFieldShowUseCase
} {
  const tables = new TableMemoryRepository()
  const fields = new FieldMemoryRepository()
  const useCase = new WorkspaceFieldShowUseCase(
    fields,
    tables,
    new I18nService(),
  )
  return { tables, fields, useCase }
}

describe('fields > show', () => {
  it('answers the field of the table, the trashed one too', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField({
      slug: 'status',
      trashed: true,
      trashedAt: FIELD_NOW,
    })
    seedFieldTable(tables, fields, [field])

    const result = await useCase.execute({
      locale: 'pt-BR',
      slug: 'clientes',
      _id: field._id,
    })

    expect(result.isRight() && result.value).toMatchObject({
      _id: field._id,
      slug: 'status',
      trashed: true,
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
  })
})
