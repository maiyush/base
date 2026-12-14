import { TABLE_IMPORT_EXTENSION, TABLE_IMPORT_STATUS } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import WorkspaceTableImportUploadUseCase from '#features/workspace/table-imports/upload/upload.use-case'
import { TableImportMemoryRepository } from '#repositories/table-import/table-import.memory.repository'
import { TableImportRepository } from '#repositories/table-import/table-import.repository'
import SpreadsheetReaderService from '#services/spreadsheet-reader/spreadsheet-reader.service'
import { StorageContract } from '#services/storage/storage.contract'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  CSV_BUFFER,
  OWNER,
  STORAGE,
  StorageDouble,
} from '#tests/table-import-fixtures'

function build(
  tableImports: TableImportMemoryRepository,
): WorkspaceTableImportUploadUseCase {
  return configureServiceTest({
    service: WorkspaceTableImportUploadUseCase,
    mocks: [
      provide(SpreadsheetReaderService, new SpreadsheetReaderService()),
      provide(StorageContract, new StorageDouble(null)),
      provide(TableImportRepository, tableImports),
    ],
  })
}

describe('file-import > upload', () => {
  it('opens a PENDING session of the actor with the file it read', async () => {
    const tableImports = new TableImportMemoryRepository()

    const result = await build(tableImports).execute({
      buffer: CSV_BUFFER,
      originalName: 'criaturas.csv',
      mimetype: 'text/csv',
      actor: actorOf(OWNER),
    })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value).toMatchObject({
      file: { name: 'criaturas.csv', extension: TABLE_IMPORT_EXTENSION.CSV },
      delimiter: 'COMMA',
      totalRows: 3,
      truncated: false,
    })
    expect(await tableImports.detail(result.value.importId)).toMatchObject({
      owner: OWNER,
      storage: STORAGE,
      file: {
        name: 'criaturas.csv',
        size: CSV_BUFFER.byteLength,
        extension: TABLE_IMPORT_EXTENSION.CSV,
      },
      selectedSheetId: null,
      delimiter: ',',
      headerRowIndex: 0,
      totalRows: 3,
      status: TABLE_IMPORT_STATUS.PENDING,
      jobId: null,
    })
  })

  it('refuses the legacy .xls and opens nothing', async () => {
    const tableImports = new TableImportMemoryRepository()

    const result = await build(tableImports).execute({
      buffer: CSV_BUFFER,
      originalName: 'criaturas.xls',
      mimetype: 'application/vnd.ms-excel',
      actor: actorOf(OWNER),
    })

    expect(result.isLeft() && result.value.code).toBe(
      'LEGACY_XLS_NOT_SUPPORTED',
    )
    // No id was drawn: nothing was stored.
    expect(tableImports.nextId()).toBe('000000000000000000000001')
  })
})
