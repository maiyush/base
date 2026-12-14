import { describe, expect, it } from 'vitest'

import {
  WorkspaceTableImportValidator,
  columnValuesFromAnalysis,
} from '#/routes/_private/tables/-components/file-import/file-import-values'
import type {
  Infer,
  WorkspaceTableImportColumnResponse,
} from '@lowcodejs/shared'

import { FILE_IMPORT_DELIMITER, TABLE_STYLE } from './entity'

/**
 * The contract between what `POST /analyze` returns and what the wizard form
 * accepts.
 *
 * It exists because of a real regression: when the separator started traveling
 * as a token, the wizard schema was left behind with `maxLength(4)`. The analysis
 * started seeding `delimiter: "COMMA"` (five characters), the
 * `form.trigger(['columns'])` failed, and step 3 froze **showing
 * nothing**, because only the name and type of the open column are in an `AppField`.
 *
 * Neither `tsc` nor `lint` catch it: both sides compiled. Only a test
 * that walks the path catches it.
 */

function analise(
  overrides: Partial<WorkspaceTableImportColumnResponse> = {},
): WorkspaceTableImportColumnResponse {
  return {
    index: 0,
    name: 'Coluna',
    suggestedType: 'TEXT_SHORT',
    suggestedFormat: 'ALPHA_NUMERIC',
    suggestedMultiple: false,
    sample: ['valor'],
    distinctCount: 3,
    emptyCount: 0,
    detectedDelimiter: null,
    distinctValues: [],
    ...overrides,
  }
}

type FormValues = Infer<typeof WorkspaceTableImportValidator>

function form(
  columns: Array<ReturnType<typeof columnValuesFromAnalysis>>,
): FormValues {
  return {
    listName: 'Exemplo importacao',
    sheetId: null,
    headerRowIndex: 0,
    style: TABLE_STYLE.LIST,
    columns,
  }
}

describe('contract analysis → wizard form', () => {
  it('accepts the Tags column with the separator the analysis detected', () => {
    const columns = [
      columnValuesFromAnalysis(
        analise({
          name: 'Etiquetas',
          suggestedType: 'DROPDOWN',
          suggestedFormat: null,
          suggestedMultiple: true,
          detectedDelimiter: FILE_IMPORT_DELIMITER.COMMA,
          distinctValues: [
            { value: 'usb', count: 8 },
            { value: 'gamer', count: 8 },
          ],
        }),
      ),
    ]

    expect(columns[0]?.delimiter).toBe(FILE_IMPORT_DELIMITER.COMMA)

    const validated = WorkspaceTableImportValidator.parse(form(columns))

    expect(validated.columns[0]?.delimiter).toBe(FILE_IMPORT_DELIMITER.COMMA)
  })

  it('accepts every separator token, including the whitespace ones', () => {
    const columns = Object.values(FILE_IMPORT_DELIMITER).map((token, index) =>
      columnValuesFromAnalysis(
        analise({
          index,
          name: `Coluna ${index}`,
          suggestedType: 'DROPDOWN',
          suggestedFormat: null,
          suggestedMultiple: true,
          detectedDelimiter: token,
        }),
      ),
    )

    const validatedValue = WorkspaceTableImportValidator.parse(form(columns))

    expect(validatedValue.columns.map((column) => column.delimiter)).toEqual(
      Object.values(FILE_IMPORT_DELIMITER),
    )
  })

  it('accepts each type the analysis suggests for the sample file', () => {
    const columns = [
      analise({ index: 0, name: 'Produto' }),
      analise({
        index: 1,
        name: 'Descricao',
        suggestedType: 'TEXT_LONG',
        suggestedFormat: 'PLAIN_TEXT',
      }),
      analise({
        index: 2,
        name: 'Categoria',
        suggestedType: 'DROPDOWN',
        suggestedFormat: null,
        distinctValues: [{ value: 'Periferico', count: 10 }],
      }),
      analise({
        index: 3,
        name: 'Preco',
        suggestedFormat: 'DECIMAL',
      }),
      analise({
        index: 4,
        name: 'Lancamento',
        suggestedType: 'DATE',
        suggestedFormat: 'yyyy-MM-dd',
      }),
    ].map(columnValuesFromAnalysis)

    const validatedItem = WorkspaceTableImportValidator.parse(form(columns))

    expect(validatedItem.columns).toHaveLength(5)
    // An empty `format` becomes `null` when converting to the payload; here what
    // matters is that the analysis produces nothing the schema rejects.
    expect(validatedItem.columns[4]?.format).toBe('yyyy-MM-dd')
  })
})
