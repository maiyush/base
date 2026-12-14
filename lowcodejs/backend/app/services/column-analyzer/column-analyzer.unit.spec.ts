import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import ColumnAnalyzerService from '#services/column-analyzer/column-analyzer.service'
import { fromContainer } from '#tests/di-fixtures'

/** The wizard columns step already arrives with the right format suggested. */
describe('ColumnAnalyzer format inference', () => {
  // The real graph, through the same production registry (`di-registry`).
  const analyzer = fromContainer<ColumnAnalyzerService>(ColumnAnalyzerService)

  function suggest(values: string[]): {
    type: string
    format: string | null
  } {
    const column = analyzer().analyzeColumn(
      values.map((value) => [value]),
      0,
      'coluna',
    )
    return { type: column.suggestedType, format: column.suggestedFormat }
  }

  it('e-mail column becomes short text with E-mail format', () => {
    expect(suggest(['ana@x.com', 'bia@y.com.br', 'ana@x.com'])).toEqual({
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.EMAIL,
    })
  })

  it('decimal column becomes short text with Decimal format', () => {
    expect(suggest(['21.00', '31.50', '1234.56', '42'])).toEqual({
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.DECIMAL,
    })
    expect(suggest(['1.234,56', '651,11'])).toEqual({
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.DECIMAL,
    })
  })
})
