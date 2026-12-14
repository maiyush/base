import { describe, expect, it, vi } from 'vitest'

import { send } from '#/integrations/tanstack-query/http'

import { csvCell, downloadArchiveFromApi } from './csv-export'

vi.mock('#/integrations/tanstack-query/http', () => ({
  LONG_TIMEOUT: 300_000,
  send: vi.fn(),
}))

/**
 * The CSV of `/logs` and `/error-logs` is built on the client from the audit
 * log, which the attacker writes. Without the apostrophe, `=HYPERLINK(...)` becomes a
 * formula in the spreadsheet of whoever opens the file.
 */
describe('csvCell', () => {
  it('neutralizes the four formula triggers', () => {
    expect(csvCell('=1+1')).toBe("'=1+1")
    expect(csvCell('+SUM(A1:A9)')).toBe("'+SUM(A1:A9)")
    expect(csvCell("-2+3+cmd|' /C calc'!A0")).toBe("'-2+3+cmd|' /C calc'!A0")
    expect(csvCell('@SUM(1+1)')).toBe("'@SUM(1+1)")
  })

  // The spreadsheet eats the whitespace before deciding what the cell is.
  it('neutralizes a trigger hidden behind TAB and CR', () => {
    expect(csvCell('\t=1+1')).toBe("'\t=1+1")
    expect(csvCell('\r=1+1')).toBe("'\r=1+1")
  })

  // What must not happen: breaking the legitimate export.
  it('leaves signed numbers, dates and text intact', () => {
    expect(csvCell('-5')).toBe('-5')
    expect(csvCell('+42')).toBe('+42')
    // Quoted, not raw: `PLAIN_NUMBER` recognizes the decimal comma and so
    // does not prefix the apostrophe; the value is not a formula. But the comma is still
    // a field separator, so CSV quoting applies, as the `a,b` test right below
    // already asserts. Expecting a raw `-3,14` was expecting a CSV
    // split into two columns.
    expect(csvCell('-3,14')).toBe('"-3,14"')
    expect(csvCell('2026-08-28')).toBe('2026-08-28')
    expect(csvCell('joao@example.com')).toBe('joao@example.com')
    expect(csvCell('')).toBe('')
  })

  it('keeps the quoting that already existed', () => {
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('diz "oi"')).toBe('"diz ""oi"""')
    expect(csvCell('linha\nquebrada')).toBe('"linha\nquebrada"')
  })

  // A neutralized formula inside a cell that needs quotes: the
  // apostrophe goes in before the quoting, not after.
  it('quotes the already neutralized cell', () => {
    expect(csvCell('=HYPERLINK("http://x","y")')).toBe(
      '"\'=HYPERLINK(""http://x"",""y"")"',
    )
  })

  it('serializes a non-string before escaping', () => {
    expect(csvCell(42)).toBe('42')
    expect(csvCell(null)).toBe('null')
  })
})

/**
 * The export with files returns a zip and counts the attachments in the headers. The request
 * body is the same as the JSON export, and the deadline is the long one: the server reads each
 * binary from storage inside the request.
 */
describe('downloadArchiveFromApi', () => {
  it('sends the body in a POST with the long deadline and returns the attachment count', async () => {
    vi.mocked(send).mockResolvedValue(
      new Response('zip', {
        headers: {
          'content-disposition': 'attachment; filename="tarefas-data.zip"',
          'x-export-files-included': '7',
          'x-export-files-skipped': '2',
        },
      }),
    )
    const body = { slugs: ['tarefas'], exportType: 'data' }

    const result = await downloadArchiveFromApi(
      '/tools/export-table/archive',
      body,
    )

    expect(result).toEqual({ filesIncluded: 7, filesSkipped: 2 })
    expect(send).toHaveBeenCalledWith('/tools/export-table/archive', {
      method: 'POST',
      body: JSON.stringify(body),
      timeout: 300_000,
    })
  })
})
