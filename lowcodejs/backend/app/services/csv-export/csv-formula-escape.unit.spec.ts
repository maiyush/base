import { describe, expect, it } from 'vitest'

import CsvExportService from '#services/csv-export/csv-export.service'
import { fromContainer } from '#tests/di-fixtures'

const subject = fromContainer<CsvExportService>(CsvExportService)

/**
 * The CSV content comes from the audit log and from table rows: the attacker
 * writes the cell. Without the apostrophe, `=HYPERLINK(...)` becomes a formula in the spreadsheet
 * of whoever opens the file.
 */
describe('escapeCsvFormula', () => {
  it('neutralizes the four formula triggers', () => {
    expect(
      subject().escapeCsvFormula('=HYPERLINK("http://ataca.nte","clique")'),
    ).toBe('\'=HYPERLINK("http://ataca.nte","clique")')
    expect(subject().escapeCsvFormula('+SUM(A1:A9)')).toBe("'+SUM(A1:A9)")
    expect(subject().escapeCsvFormula("-2+3+cmd|' /C calc'!A0")).toBe(
      "'-2+3+cmd|' /C calc'!A0",
    )
    expect(subject().escapeCsvFormula('@SUM(1+1)')).toBe("'@SUM(1+1)")
  })

  // The spreadsheet eats the whitespace before deciding what the cell is.
  it('neutralizes a trigger hidden behind TAB and CR', () => {
    expect(subject().escapeCsvFormula('\t=1+1')).toBe("'\t=1+1")
    expect(subject().escapeCsvFormula('\r=1+1')).toBe("'\r=1+1")
  })

  // What must not happen: breaking the legitimate export.
  it('leaves a signed number intact', () => {
    expect(subject().escapeCsvFormula('-5')).toBe('-5')
    expect(subject().escapeCsvFormula('+42')).toBe('+42')
    expect(subject().escapeCsvFormula('-3.14')).toBe('-3.14')
    expect(subject().escapeCsvFormula('-3,14')).toBe('-3,14')
  })

  it('leaves date, text and empty intact', () => {
    expect(subject().escapeCsvFormula('2026-08-28')).toBe('2026-08-28')
    expect(subject().escapeCsvFormula('28/08/2026')).toBe('28/08/2026')
    expect(subject().escapeCsvFormula('joao@example.com')).toBe(
      'joao@example.com',
    )
    expect(subject().escapeCsvFormula('Relatorio = final')).toBe(
      'Relatorio = final',
    )
    expect(subject().escapeCsvFormula('')).toBe('')
  })
})
