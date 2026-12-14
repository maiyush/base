import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'

import SpreadsheetReaderService from '#services/spreadsheet-reader/spreadsheet-reader.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * Only the compressed upload was capped (25 MB). An `.xlsx` is a
 * zip, and a deflate bomb under the cap inflated to gigabytes of shared
 * strings inside ExcelJS, taking the process down.
 */
const service = fromContainer<SpreadsheetReaderService>(
  SpreadsheetReaderService,
)
const CEILING = 1024 * 1024

async function zipOf(entries: Record<string, string>): Promise<Buffer> {
  const zip = new JSZip()
  for (const [name, content] of Object.entries(entries)) zip.file(name, content)
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
}

describe('spreadsheet reader > inflated size of an xlsx', () => {
  it('flags an archive that inflates past the ceiling', async () => {
    const bomb = await zipOf({
      'xl/sharedStrings.xml': 'A'.repeat(2 * CEILING),
    })

    expect(bomb.byteLength).toBeLessThan(CEILING / 10)
    expect(await service().xlsxInflatesTooMuch(bomb, CEILING)).toBe(true)
  })

  it('counts the entries together', async () => {
    const spread = await zipOf({
      'xl/worksheets/sheet1.xml': 'A'.repeat(CEILING / 2 + 1),
      'xl/sharedStrings.xml': 'B'.repeat(CEILING / 2 + 1),
    })

    expect(await service().xlsxInflatesTooMuch(spread, CEILING)).toBe(true)
  })

  it('lets a workbook below the ceiling through', async () => {
    const workbook = await zipOf({
      'xl/workbook.xml': '<workbook/>',
      'xl/sharedStrings.xml': '<sst><si><t>nome</t></si></sst>',
    })

    expect(await service().xlsxInflatesTooMuch(workbook, CEILING)).toBe(false)
  })

  it('leaves a buffer that is not a zip to the reader', async () => {
    expect(
      await service().xlsxInflatesTooMuch(Buffer.from('nao e zip'), CEILING),
    ).toBe(false)
  })
})
