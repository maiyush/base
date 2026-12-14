import { describe, expect, it } from 'vitest'

import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { seedTable, TABLE_NOW } from '#tests/table-fixtures'

import WorkspaceTableUnarchiveUseCase from './unarchive.use-case'

describe('tables > remove-from-trash', () => {
  it('brings a trashed table back', async () => {
    const tables = new TableMemoryRepository()
    seedTable(tables, { slug: 'clientes', trashed: true, trashedAt: TABLE_NOW })

    const result = await new WorkspaceTableUnarchiveUseCase(
      tables,
      new I18nService(),
    ).execute({ locale: 'pt-BR', slug: 'clientes' })

    expect(result.isRight()).toBe(true)
    expect(await tables.activeDetailBySlug('clientes')).toMatchObject({
      trashed: false,
      trashedAt: null,
    })
  })

  it('answers 409 NOT_TRASHED for a live table', async () => {
    const tables = new TableMemoryRepository()
    seedTable(tables, { slug: 'clientes' })

    const result = await new WorkspaceTableUnarchiveUseCase(
      tables,
      new I18nService(),
    ).execute({ locale: 'pt-BR', slug: 'clientes' })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'TABLE_NOT_ARCHIVED',
    })
  })

  it('answers 409 SLUG_ALREADY_ACTIVE when a live table holds the slug', async () => {
    const tables = new TableMemoryRepository()
    const trashed = seedTable(tables, {
      slug: 'clientes',
      trashed: true,
      trashedAt: TABLE_NOW,
    })
    seedTable(tables, { slug: 'clientes' })

    const result = await new WorkspaceTableUnarchiveUseCase(
      tables,
      new I18nService(),
    ).execute({ locale: 'pt-BR', slug: 'clientes' })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'SLUG_ALREADY_ACTIVE',
    })
    expect(await tables.detail(trashed._id)).toMatchObject({ trashed: true })
  })

  it('answers 404 TABLE_NOT_FOUND for an unknown slug', async () => {
    const result = await new WorkspaceTableUnarchiveUseCase(
      new TableMemoryRepository(),
      new I18nService(),
    ).execute({ locale: 'pt-BR', slug: 'nada' })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })
})
