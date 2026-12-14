import { TABLE_IMPORT_EXTENSION } from '@lowcodejs/shared'
import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'

import {
  FILE_IMPORT_ROW_LIMIT,
  RAW_ROWS_LIMIT,
} from '#services/spreadsheet-reader/spreadsheet-reader.service'
import SpreadsheetReaderService from '#services/spreadsheet-reader/spreadsheet-reader.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * F4b-08: the reader counted `totalRows` until the end of the file, even after the
 * cap. The read stops at the cap, `totalRows` counts "up to the cap" and `truncated`
 * says the file had more.
 */
const service = fromContainer<SpreadsheetReaderService>(
  SpreadsheetReaderService,
)

const OVER = FILE_IMPORT_ROW_LIMIT + 5

describe('spreadsheet reader > row cap', () => {
  it('csv: stops at the cap and marks truncated', async () => {
    const body = Array.from({ length: OVER }, (_, index) => `a${index},b`)
    const buffer = Buffer.from(`${body.join('\n')}\n`)

    const result = await service().read({
      buffer,
      extension: TABLE_IMPORT_EXTENSION.CSV,
      delimiter: ',',
      limit: RAW_ROWS_LIMIT,
    })

    expect(result.rows).toHaveLength(RAW_ROWS_LIMIT)
    expect(result.totalRows).toBe(FILE_IMPORT_ROW_LIMIT)
    expect(result.truncated).toBe(true)
  })

  it('csv: a file below the cap counts everything, without truncating', async () => {
    const buffer = Buffer.from('a,b\nc,d\ne,f\n')

    const result = await service().read({
      buffer,
      extension: TABLE_IMPORT_EXTENSION.CSV,
      delimiter: ',',
    })

    expect(result.totalRows).toBe(3)
    expect(result.truncated).toBe(false)
  })

  it('xlsx: stops at the cap, marks truncated and still lists the following sheets', async () => {
    const workbook = new ExcelJS.Workbook()
    const sheet = workbook.addWorksheet('dados')
    for (let index = 1; index <= OVER; index++) {
      sheet.getRow(index).getCell(1).value = `a${index}`
    }
    workbook.addWorksheet('outra').getRow(1).getCell(1).value = 'x'
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer())

    const result = await service().read({
      buffer,
      extension: TABLE_IMPORT_EXTENSION.XLSX,
      limit: RAW_ROWS_LIMIT,
    })

    expect(result.rows).toHaveLength(RAW_ROWS_LIMIT)
    expect(result.totalRows).toBe(FILE_IMPORT_ROW_LIMIT)
    expect(result.truncated).toBe(true)
    expect(result.sheets.map((item) => item.name)).toEqual(['dados', 'outra'])
    // Montar e ler 50 mil linhas de XLSX passa dos 5 s padrao com a suite
    // inteira em paralelo.
  }, 30_000)
})
