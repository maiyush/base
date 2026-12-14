import { TABLE_IMPORT_EXTENSION } from '@lowcodejs/shared'
import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'

import { FILE_IMPORT_COLUMN_LIMIT } from '#services/spreadsheet-reader/spreadsheet-reader.service'
import SpreadsheetReaderService from '#services/spreadsheet-reader/spreadsheet-reader.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * F4b-04: only the rows had a cap. A cell in column 16384 makes the
 * row `cellCount` equal 16384, and the reader materialized every column of
 * each of the 50 thousand rows.
 */
const service = fromContainer<SpreadsheetReaderService>(
  SpreadsheetReaderService,
)

describe('spreadsheet reader > column cap', () => {
  it('xlsx: cuts the row at the column cap', async () => {
    const workbook = new ExcelJS.Workbook()
    const sheet = workbook.addWorksheet('dados')
    sheet.getRow(1).getCell(1).value = 'nome'
    sheet.getRow(1).getCell(16_384).value = 'longe'
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer())

    const result = await service().read({
      buffer,
      extension: TABLE_IMPORT_EXTENSION.XLSX,
    })

    expect(result.rows[0]).toHaveLength(FILE_IMPORT_COLUMN_LIMIT)
    expect(result.rows[0]?.[0]).toBe('nome')
  })

  it('csv: cuts the row at the column cap', async () => {
    const line = Array.from(
      { length: FILE_IMPORT_COLUMN_LIMIT + 10 },
      (_, index) => `c${index}`,
    ).join(',')
    const buffer = Buffer.from(`${line}\n${line}\n`)

    const result = await service().read({
      buffer,
      extension: TABLE_IMPORT_EXTENSION.CSV,
      delimiter: ',',
    })

    expect(result.rows[0]).toHaveLength(FILE_IMPORT_COLUMN_LIMIT)
  })
})
