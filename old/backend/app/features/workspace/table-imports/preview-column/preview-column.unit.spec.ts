import { FIELD_TYPE } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import WorkspaceTableImportPreviewColumnUseCase from '#features/workspace/table-imports/preview-column/preview-column.use-case'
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
): WorkspaceTableImportPreviewColumnUseCase {
  const reader = provide(
    SpreadsheetReaderService,
    new SpreadsheetReaderService(),
  )
  const session = configureServiceTest({
    service: ImportSessionService,
    mocks: [reader, provide(StorageContract, new StorageDouble())],
  })
  return configureServiceTest({
    service: WorkspaceTableImportPreviewColumnUseCase,
    mocks: [
      reader,
      provide(ColumnAnalyzerService, new ColumnAnalyzerService()),
      provide(ImportSessionService, session),
      provide(TableImportRepository, tableImports),
    ],
  })
}

describe('file-import > preview-column', () => {
  it('analyzes one column of the session as it reads the file', async () => {
    const tableImports = new TableImportMemoryRepository()
    const session = await seedImport(tableImports)

    const result = await build(tableImports).execute({
      importId: session.id,
      columnIndex: 1,
      type: FIELD_TYPE.TEXT_SHORT,
      normalizeCase: true,
      actor: actorOf(OWNER),
    })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.column).toMatchObject({ index: 1, name: 'Tipo' })
  })

  it("answers 404 for someone else's session", async () => {
    const tableImports = new TableImportMemoryRepository()
    const session = await seedImport(tableImports)

    const result = await build(tableImports).execute({
      importId: session.id,
      columnIndex: 0,
      type: FIELD_TYPE.TEXT_SHORT,
      normalizeCase: true,
      actor: actorOf(STRANGER),
    })

    expect(result.isLeft() && result.value.code).toBe('FILE_IMPORT_NOT_FOUND')
  })
})
