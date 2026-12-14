import { describe, expect, it } from 'vitest'

import CsvExportService from '#services/csv-export/csv-export.service'
import { fromContainer } from '#tests/di-fixtures'

const subject = fromContainer<CsvExportService>(CsvExportService)
const LABELS = new Map([
  ['a', 'Alta'],
  ['b', 'Baixa'],
])

describe('CsvExportService.joinedText', () => {
  it('joins a list with "; " and swaps the ids for the labels', () => {
    expect(subject().joinedText(['a', 'b'], LABELS)).toBe('Alta; Baixa')
  })

  it('keeps what has no label as it is', () => {
    expect(subject().joinedText('texto livre', LABELS)).toBe('texto livre')
    expect(subject().joinedText(42, LABELS)).toBe('42')
  })

  it('writes nothing stored as an empty cell', () => {
    expect(subject().joinedText(undefined, LABELS)).toBe('')
    expect(subject().joinedText(null, LABELS)).toBe('')
    expect(subject().joinedText([], LABELS)).toBe('')
  })
})
