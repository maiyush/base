import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import WorkspaceTableImportAnalyzeUseCase from '#features/workspace/table-imports/analyze/analyze.use-case'
import { TableImportMemoryRepository } from '#repositories/table-import/table-import.memory.repository'
import { TableImportRepository } from '#repositories/table-import/table-import.repository'
import ColumnAnalyzerService from '#services/column-analyzer/column-analyzer.service'
import ImportSessionService from '#services/import-session/import-session.service'
import SpreadsheetReaderService from '#services/spreadsheet-reader/spreadsheet-reader.service'
import { StorageContract } from '#services/storage/storage.contract'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  OWNER,
  seedImport,
  StorageDouble,
  STRANGER,
} from '#tests/table-import-fixtures'

function build(
  tableImports: TableImportMemoryRepository,
  storage: StorageDouble = new StorageDouble(),
): WorkspaceTableImportAnalyzeUseCase {
  const reader = provide(
    SpreadsheetReaderService,
    new SpreadsheetReaderService(),
  )
  const session = configureServiceTest({
    service: ImportSessionService,
    mocks: [reader, provide(StorageContract, storage)],
  })
  return configureServiceTest({
    service: WorkspaceTableImportAnalyzeUseCase,
    mocks: [
      reader,
      provide(ColumnAnalyzerService, new ColumnAnalyzerService()),
      provide(ImportSessionService, session),
      provide(TableImportRepository, tableImports),
    ],
  })
}

describe('file-import > analyze', () => {
  it('records the header chosen and the data rows below it', async () => {
    const tableImports = new TableImportMemoryRepository()
    const session = await seedImport(tableImports)

    const result = await build(tableImports).execute({
      importId: session.id,
      actor: actorOf(OWNER),
      headerRowIndex: 0,
    })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value).toMatchObject({
      suggestedName: 'Criaturas',
      columnCount: 2,
      dataRowCount: 2,
    })
    expect(await tableImports.detail(session.id)).toMatchObject({
      delimiter: ',',
      headerRowIndex: 0,
      totalRows: 2,
    })
  })

  it("answers 404 for someone else's session", async () => {
    const tableImports = new TableImportMemoryRepository()
    const session = await seedImport(tableImports)

    const result = await build(tableImports).execute({
      importId: session.id,
      actor: actorOf(STRANGER),
      headerRowIndex: 0,
    })

    expect(result.isLeft() && result.value.code).toBe('FILE_IMPORT_NOT_FOUND')
  })

  it('answers 410 when the file was discarded, and writes nothing', async () => {
    const tableImports = new TableImportMemoryRepository()
    const session = await seedImport(tableImports)

    const result = await build(tableImports, new StorageDouble(null)).execute({
      importId: session.id,
      actor: actorOf(OWNER),
      headerRowIndex: 1,
    })

    expect(result.isLeft() && result.value.code).toBe(
      'FILE_IMPORT_FILE_EXPIRED',
    )
    expect(await tableImports.detail(session.id)).toMatchObject({
      headerRowIndex: 0,
      totalRows: 3,
    })
  })
})
