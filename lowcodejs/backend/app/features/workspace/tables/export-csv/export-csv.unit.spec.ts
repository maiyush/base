import { text } from 'node:stream/consumers'

import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import CsvExportService from '#services/csv-export/csv-export.service'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import SlugService from '#services/slug/slug.service'
import { provide } from '#tests/di-fixtures'
import { seedTable, TABLE_NOW } from '#tests/table-fixtures'

import WorkspaceTableExportCsvUseCase from './export-csv.use-case'

function setup(tables: TableMemoryRepository): WorkspaceTableExportCsvUseCase {
  const date = new DateFake(TABLE_NOW)
  return configureServiceTest({
    service: WorkspaceTableExportCsvUseCase,
    mocks: [
      provide(DateContract, date),
      provide(
        CsvExportService,
        new CsvExportService(new SlugService(date), date),
      ),
      provide(TableRepository, tables),
    ],
  })
}

describe('tables > export-csv', () => {
  it('writes one row per live table, with the owner name', async () => {
    const tables = new TableMemoryRepository()
    seedTable(tables, { name: 'Clientes', slug: 'clientes' })
    seedTable(tables, {
      name: 'Descartada',
      slug: 'descartada',
      trashed: true,
      trashedAt: TABLE_NOW,
    })

    const result = await setup(tables).execute({ locale: 'pt-BR' })

    if (result.isLeft()) throw result.value
    const csv = await text(result.value)
    expect(csv).toMatch(/Clientes.*clientes.*Dona/)
    expect(csv).not.toContain('descartada')
  })

  it('exports the trash when asked', async () => {
    const tables = new TableMemoryRepository()
    seedTable(tables, { name: 'Viva', slug: 'viva' })
    seedTable(tables, {
      name: 'Descartada',
      slug: 'descartada',
      trashed: true,
      trashedAt: TABLE_NOW,
    })

    const result = await setup(tables).execute({
      locale: 'pt-BR',
      trashed: true,
    })

    if (result.isLeft()) throw result.value
    const csv = await text(result.value)
    expect(csv).toContain('descartada')
    expect(csv).not.toContain('viva')
  })
})
