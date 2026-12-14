import { TABLE_IMPORT_EXTENSION } from '@lowcodejs/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'

import SpreadsheetReaderService from '#services/spreadsheet-reader/spreadsheet-reader.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * The CSV was decoded whole into a string (twice for a latin1 file, once more
 * to drop the BOM) and handed to `csv-parser`, which turns a string chunk back
 * into a `Buffer`: four copies of a 25 MB upload per read (F4b-05). The
 * parser reads bytes, so the UTF-8 file goes as it is, and latin1 goes in
 * slices.
 */
const reader = fromContainer<SpreadsheetReaderService>(SpreadsheetReaderService)

describe('spreadsheet reader > csv decoding', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('never decodes the whole upload into one string', async () => {
    const buffer = Buffer.from('nome,tipo\nGrifo,Ave\nHidra,Serpente\n')
    const toString = vi.spyOn(Buffer.prototype, 'toString')

    const result = await reader().read({
      buffer,
      extension: TABLE_IMPORT_EXTENSION.CSV,
    })

    expect(result.rows).toEqual([
      ['nome', 'tipo'],
      ['Grifo', 'Ave'],
      ['Hidra', 'Serpente'],
    ])
    // The parser decodes each cell by range (`toString(enc, start, end)`) on
    // the bytes it was given; a call on the upload without a range is the
    // whole-file copy.
    const wholeFile = toString.mock.calls.filter(
      (args, index) =>
        toString.mock.contexts[index] === buffer && args.length < 2,
    )
    expect(wholeFile).toEqual([])
  })

  it('drops the UTF-8 BOM and keeps accents', async () => {
    const result = await reader().read({
      buffer: Buffer.from('﻿nome;cidade\nJoão;São Paulo\n'),
      extension: TABLE_IMPORT_EXTENSION.CSV,
    })

    expect(result.encoding).toBe('utf-8')
    expect(result.delimiter).toBe(';')
    expect(result.rows).toEqual([
      ['nome', 'cidade'],
      ['João', 'São Paulo'],
    ])
  })

  it('reads a latin1 file larger than one decoding slice', async () => {
    const lines = ['nome;cidade']
    for (let index = 0; index < 20_000; index++)
      lines.push(`Conceição ${index};São José`)
    const buffer = Buffer.from(lines.join('\n'), 'latin1')
    expect(buffer.byteLength).toBeGreaterThan(256 * 1024)

    const result = await reader().read({
      buffer,
      extension: TABLE_IMPORT_EXTENSION.CSV,
    })

    expect(result.encoding).toBe('latin1')
    expect(result.delimiter).toBe(';')
    expect(result.totalRows).toBe(20_001)
    expect(result.rows[0]).toEqual(['nome', 'cidade'])
    expect(result.rows[20_000]).toEqual(['Conceição 19999', 'São José'])
  })
})
