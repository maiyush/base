import type { Table as TableRecord } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import type { Table } from '#domain/table/table.entity'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { DateFake } from '#services/date/date.fake'
import I18nService from '#services/i18n/i18n.service'
import { seedTable, TABLE_NOW } from '#tests/table-fixtures'

import WorkspaceTableArchiveUseCase from './archive.use-case'

/** Another request removes the table between the read and the write. */
class VanishingTables extends TableMemoryRepository {
  override async save(_table: Table): Promise<TableRecord | null> {
    return null
  }
}

function setup(tables: TableMemoryRepository): WorkspaceTableArchiveUseCase {
  return new WorkspaceTableArchiveUseCase(
    tables,
    new DateFake(TABLE_NOW),
    new I18nService(),
  )
}

describe('tables > send-to-trash', () => {
  it('sends a live table to the trash, stamped now', async () => {
    const tables = new TableMemoryRepository()
    seedTable(tables, { slug: 'clientes' })

    const result = await setup(tables).execute({
      locale: 'pt-BR',
      slug: 'clientes',
    })

    expect(result.isRight()).toBe(true)
    expect(await tables.detailBySlug('clientes')).toMatchObject({
      trashed: true,
      trashedAt: TABLE_NOW,
    })
  })

  it('answers 409 ALREADY_TRASHED for a table already there', async () => {
    const tables = new TableMemoryRepository()
    seedTable(tables, { slug: 'clientes', trashed: true, trashedAt: TABLE_NOW })

    const result = await setup(tables).execute({
      locale: 'pt-BR',
      slug: 'clientes',
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'TABLE_ALREADY_ARCHIVED',
    })
  })

  it('answers 404 TABLE_NOT_FOUND for an unknown slug', async () => {
    const result = await setup(new TableMemoryRepository()).execute({
      locale: 'pt-BR',
      slug: 'nada',
    })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })

  it('answers 404 TABLE_NOT_FOUND when the write finds no document', async () => {
    const tables = new VanishingTables()
    seedTable(tables, { slug: 'gone' })

    const result = await setup(tables).execute({
      locale: 'pt-BR',
      slug: 'gone',
    })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })
})
