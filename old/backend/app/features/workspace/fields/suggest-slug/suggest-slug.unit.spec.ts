import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import I18nService from '#services/i18n/i18n.service'
import SlugService from '#services/slug/slug.service'
import { provide } from '#tests/di-fixtures'
import { seedFieldTable } from '#tests/field-fixtures'
import { TABLE_NOW } from '#tests/table-fixtures'

import WorkspaceFieldSuggestSlugUseCase from './suggest-slug.use-case'

function setup(): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  useCase: WorkspaceFieldSuggestSlugUseCase
} {
  const tables = new TableMemoryRepository()
  const fields = new FieldMemoryRepository()
  const slugs = configureServiceTest({
    service: SlugService,
    mocks: [provide(DateContract, new DateFake(TABLE_NOW))],
  })
  const useCase = new WorkspaceFieldSuggestSlugUseCase(
    slugs,
    tables,
    new I18nService(),
  )
  return { tables, fields, useCase }
}

describe('fields > suggest-slug', () => {
  it('suggests the normalized name when the table does not use it', async () => {
    const { tables, fields, useCase } = setup()
    seedFieldTable(tables, fields, [FieldFactory.makeField({ slug: 'nome' })])

    const result = await useCase.execute({
      locale: 'pt-BR',
      tableSlug: 'clientes',
      name: 'Data de Nascimento',
    })

    expect(result.value).toEqual({ slug: 'data-de-nascimento' })
  })

  it('suffixes a slug a live field already has', async () => {
    const { tables, fields, useCase } = setup()
    seedFieldTable(tables, fields, [FieldFactory.makeField({ slug: 'email' })])

    const result = await useCase.execute({
      locale: 'pt-BR',
      tableSlug: 'clientes',
      name: 'Email',
    })

    expect(result.value).toEqual({ slug: 'email-2' })
  })

  it('reuses the slug of a field in the trash', async () => {
    const { tables, fields, useCase } = setup()
    seedFieldTable(tables, fields, [
      FieldFactory.makeField({
        slug: 'email',
        trashed: true,
        trashedAt: TABLE_NOW,
      }),
    ])

    const result = await useCase.execute({
      locale: 'pt-BR',
      tableSlug: 'clientes',
      name: 'Email',
    })

    expect(result.value).toEqual({ slug: 'email' })
  })

  it('answers 404 TABLE_NOT_FOUND for an unknown table', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({
      locale: 'pt-BR',
      tableSlug: 'nada',
      name: 'Email',
    })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })
})
