import { Readable } from 'node:stream'

import type { CsvRow } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import WorkspaceTableImportErrorsCsvUseCase from '#features/workspace/table-imports/errors-csv/errors-csv.use-case'
import { TableImportMemoryRepository } from '#repositories/table-import/table-import.memory.repository'
import { TableImportRepository } from '#repositories/table-import/table-import.repository'
import CsvExportService from '#services/csv-export/csv-export.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { OWNER, seedImport, STRANGER } from '#tests/table-import-fixtures'

/** Keeps the rows the export would write. */
class CsvExportDouble {
  source: AsyncIterable<CsvRow> | null = null

  buildStream(input: { source: AsyncIterable<CsvRow> }): Readable {
    this.source = input.source
    return Readable.from([])
  }

  async rows(): Promise<CsvRow[]> {
    const rows: CsvRow[] = []
    if (!this.source) return rows
    for await (const row of this.source) rows.push(row)
    return rows
  }
}

function build(
  tableImports: TableImportMemoryRepository,
  csv: CsvExportDouble,
): WorkspaceTableImportErrorsCsvUseCase {
  return configureServiceTest({
    service: WorkspaceTableImportErrorsCsvUseCase,
    mocks: [
      provide(CsvExportService, csv),
      provide(TableImportRepository, tableImports),
    ],
  })
}

describe('file-import > errors-csv', () => {
  it('writes one line per failed row the worker recorded', async () => {
    const tableImports = new TableImportMemoryRepository()
    const session = await seedImport(tableImports)
    await tableImports.recordOutcome(session.id, {
      table: '00000000000000000000cc01',
      failures: [
        { row: 3, column: 'Tipo', value: null, reason: 'Campo obrigatório' },
      ],
      total: 2,
      failed: 1,
      committedAt: new Date('2026-10-16T12:00:00.000Z'),
    })
    const csv = new CsvExportDouble()

    const result = await build(tableImports, csv).execute({
      importId: session.id,
      actor: actorOf(OWNER),
    })

    expect(result.isRight()).toBe(true)
    expect(await csv.rows()).toEqual([
      { row: '3', column: 'Tipo', value: '', reason: 'Campo obrigatório' },
    ])
  })

  it("answers 404 for someone else's session", async () => {
    const tableImports = new TableImportMemoryRepository()
    const session = await seedImport(tableImports)

    const result = await build(tableImports, new CsvExportDouble()).execute({
      importId: session.id,
      actor: actorOf(STRANGER),
    })

    expect(result.isLeft() && result.value.code).toBe('FILE_IMPORT_NOT_FOUND')
  })
})
