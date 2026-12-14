/// <reference types="vite/client" />
import { readFileSync } from 'node:fs'

import {
  FIELD_FORMAT,
  FIELD_TYPE,
  ImportDelimiters,
  TABLE_IMPORT_DELIMITER,
  TABLE_IMPORT_EXTENSION,
  TABLE_IMPORT_ON_MISSING,
  TABLE_IMPORT_RELATION_MODE,
} from '@lowcodejs/shared'
import type { FieldConfigurationRelationship } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { blankToNull, z } from '#core/validator'
import { FieldFactory } from '#database/factories/field.factory'
import ColumnAnalyzerService from '#services/column-analyzer/column-analyzer.service'
import type { ColumnMapping } from '#services/column-mapper/column-mapper.service'
import ColumnMapperService from '#services/column-mapper/column-mapper.service'
import SpreadsheetReaderService from '#services/spreadsheet-reader/spreadsheet-reader.service'
import { fromContainer } from '#tests/di-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { columnConfig } from '#tests/unit-fixtures'

/**
 * The pure logic of the spreadsheet import: reading, inference and the
 * cell -> payload mapping.
 *
 * It starts nothing. The three services are synchronous or purely buffer-based, and the
 * only dependencies are among them -- the mapper receives the analyzer through the
 * container, with the same production registry (`di-registry`).
 *
 * It exists because every regression here is **silent**: a wrongly detected delimiter
 * returns a single column, a label that does not become an option id imports the
 * row with the field empty, and neither raises an error anywhere.
 */

const FIXTURE = new URL(
  '../../../tests/fixtures/fictional-creature.csv',
  import.meta.url,
)

const reader = fromContainer<SpreadsheetReaderService>(SpreadsheetReaderService)

const analyzer = fromContainer<ColumnAnalyzerService>(ColumnAnalyzerService)

const mapper = fromContainer<ColumnMapperService>(ColumnMapperService)

/** The target of the relationship field. The mapper reads nothing from it: only the type. */
const RELATION_CONFIG: FieldConfigurationRelationship = {
  table: { _id: 'tbl-1', slug: 'obra' },
  field: { _id: 'fld-1', slug: 'nome' },
  order: 'asc',
}

function mapping(overrides: Partial<ColumnMapping> = {}): ColumnMapping {
  return {
    config: columnConfig(),
    field: FieldFactory.makeTextShortField({ slug: 'coluna' }),
    valueToId: new Map(),
    ...overrides,
  }
}

describe('spreadsheet-reader', () => {
  describe('detectDelimiter', () => {
    it('detects comma, semicolon, tab and vertical bar', () => {
      const sut = reader()

      expect(sut.detectDelimiter('a,b,c\n1,2,3')).toBe(',')
      expect(sut.detectDelimiter('a;b;c\n1;2;3')).toBe(';')
      expect(sut.detectDelimiter('a\tb\tc\n1\t2\t3')).toBe('\t')
      expect(sut.detectDelimiter('a|b|c\n1|2|3')).toBe('|')
    })

    it('returns null when no candidate produces more than one column', () => {
      expect(reader().detectDelimiter('linha unica\noutra linha')).toBeNull()
    })

    it('prefers the delimiter with a consistent column count', () => {
      // The comma appears more times, but in a different amount per row; the
      // semicolon gives two columns in all of them.
      const sample = 'a,b;c\nd,e,f;g\nh;i'

      expect(reader().detectDelimiter(sample)).toBe(';')
    })
  })

  describe('resolveColumnNames', () => {
    it('trims, removes the BOM and names the empty column', () => {
      const names = reader().resolveColumnNames(['\uFEFFlabel', '  tipo ', ''])

      expect(names).toEqual(['label', 'tipo', 'Coluna 3'])
    })

    it('disambiguates a repeated name with a numeric suffix', () => {
      const names = reader().resolveColumnNames(['nome', 'nome', 'nome'])

      expect(names).toEqual(['nome', 'nome (2)', 'nome (3)'])
    })
  })

  describe('read', () => {
    it('reads the whole fixture CSV, header included', async () => {
      const result = await reader().read({
        buffer: readFileSync(FIXTURE),
        extension: TABLE_IMPORT_EXTENSION.CSV,
      })

      expect(result.delimiter).toBe(',')
      expect(result.sheets).toEqual([])
      // 66 data rows + the header.
      expect(result.rows).toHaveLength(67)
      expect(result.rows[0]).toEqual([
        'label',
        'description',
        'instance of',
        'present in work',
      ])
    })

    it('respects the row limit without lying about the total', async () => {
      const result = await reader().read({
        buffer: readFileSync(FIXTURE),
        extension: TABLE_IMPORT_EXTENSION.CSV,
        limit: 5,
      })

      expect(result.rows).toHaveLength(5)
      expect(result.totalRows).toBeGreaterThan(5)
    })
  })
})

describe('column-analyzer', () => {
  it('suggests Selection for a low cardinality column', () => {
    const rows = Array.from({ length: 30 }, (_, index) => [
      itemAt(['ativo', 'inativo', 'pendente'], index % 3),
    ])

    const column = itemAt(analyzer().analyze({ rows, names: ['status'] }), 0)

    expect(column.suggestedType).toBe(FIELD_TYPE.DROPDOWN)
    expect(column.suggestedMultiple).toBe(false)
    expect(column.distinctCount).toBe(3)
  })

  it('suggests Tags when the cell has an internal separator', () => {
    // All cells need the separator: the detection cut is 80%, so
    // that a description with commas in some rows does not become a Tags suggestion.
    const rows = [['a, b'], ['b, c'], ['a, c'], ['b, c']]

    const column = itemAt(analyzer().analyze({ rows, names: ['tags'] }), 0)

    expect(column.suggestedType).toBe(FIELD_TYPE.DROPDOWN)
    expect(column.suggestedMultiple).toBe(true)
    expect(column.detectedDelimiter).toBe(',')
    // The distinct values are the tokens: the screen seeds the options from here, and the
    // worker slices the cell by the separator. With the whole cell as an option
    // (`"a, b"`), no row matched and the column imported empty.
    expect(column.distinctValues.map((entry) => entry.value).sort()).toEqual([
      'a',
      'b',
      'c',
    ])
    expect(column.distinctCount).toBe(3)
  })

  it('recognizes currency and pt-BR decimal as DECIMAL, not as Tags', () => {
    // The decimal comma appears in every cell: without the localized number
    // step, the column fell into separator detection and became Tags.
    const rows = [['$ 651,11'], ['$ 1.200,00'], ['$ 16.442,50'], ['R$ 0,00']]

    const column = itemAt(analyzer().analyze({ rows, names: ['valor'] }), 0)

    expect(column.suggestedType).toBe(FIELD_TYPE.TEXT_SHORT)
    expect(column.suggestedFormat).toBe(FIELD_FORMAT.DECIMAL)
    expect(column.suggestedMultiple).toBe(false)
  })

  it('separates integer from decimal', () => {
    const inteiro = itemAt(
      analyzer().analyze({
        rows: [['1'], ['2'], ['30']],
        names: ['n'],
      }),
      0,
    )
    const decimal = itemAt(
      analyzer().analyze({
        rows: [['1.5'], ['2.25'], ['30']],
        names: ['n'],
      }),
      0,
    )

    expect(inteiro.suggestedFormat).toBe(FIELD_FORMAT.INTEGER)
    expect(decimal.suggestedFormat).toBe(FIELD_FORMAT.DECIMAL)
  })

  it('recognizes e-mail, URL and document by the value format', () => {
    const email = itemAt(
      analyzer().analyze({
        rows: [['ana@exemplo.com'], ['bia@exemplo.com'], ['ana@exemplo.com']],
        names: ['email'],
      }),
      0,
    )
    const cpf = itemAt(
      analyzer().analyze({
        rows: [['529.982.247-25'], ['111.444.777-35']],
        names: ['cpf'],
      }),
      0,
    )
    const url = itemAt(
      analyzer().analyze({
        rows: [['https://a.com'], ['http://b.org/x']],
        names: ['site'],
      }),
      0,
    )

    expect(email.suggestedType).toBe(FIELD_TYPE.TEXT_SHORT)
    expect(email.suggestedFormat).toBe(FIELD_FORMAT.EMAIL)
    expect(cpf.suggestedFormat).toBe(FIELD_FORMAT.CPF)
    expect(url.suggestedFormat).toBe(FIELD_FORMAT.URL)
  })

  it('recognizes an ISO date with the dash format, not the slash one', () => {
    const column = itemAt(
      analyzer().analyze({
        rows: [['2024-01-31'], ['2024-02-01']],
        names: ['quando'],
      }),
      0,
    )

    expect(column.suggestedType).toBe(FIELD_TYPE.DATE)
    expect(column.suggestedFormat).toBe(FIELD_FORMAT.YYYY_MM_DD_DASH)
  })

  it('does not suggest Selection for high cardinality free text', () => {
    const rows = Array.from({ length: 50 }, (_, index) => [
      `descricao unica numero ${index}`,
    ])

    const column = itemAt(analyzer().analyze({ rows, names: ['descricao'] }), 0)

    expect(column.suggestedType).not.toBe(FIELD_TYPE.DROPDOWN)
  })

  describe('collectOptions', () => {
    const rows = [['SP'], ['sp '], ['São Paulo'], ['SP'], ['']]

    it('groups ignoring case and space, and returns the dominant spelling', () => {
      const options = analyzer().collectOptions(rows, 0, {
        delimiter: null,
        normalizeCase: true,
      })

      const sp = options.find((option) => option.count === 3)
      expect(sp?.value).toBe('SP')
      expect(options).toHaveLength(2)
    })

    it('keeps the spellings separate with normalizeCase off', () => {
      const options = analyzer().collectOptions(rows, 0, {
        delimiter: null,
        normalizeCase: false,
      })

      expect(options).toHaveLength(3)
    })

    it('slices the cell by the separator and dedupes within it', () => {
      const options = analyzer().collectOptions([['a, b, a'], ['b']], 0, {
        delimiter: ',',
        normalizeCase: true,
      })

      const b = options.find((option) => option.value === 'b')
      const a = options.find((option) => option.value === 'a')
      // "a" appears twice in the same cell and counts **once**.
      expect(a?.count).toBe(1)
      expect(b?.count).toBe(2)
    })
  })
})

describe('column-mapper', () => {
  it('translates the DROPDOWN label into the option id', () => {
    const cell = mapper().mapCell(
      'São Paulo',
      mapping({
        config: columnConfig({ type: FIELD_TYPE.DROPDOWN }),
        field: FieldFactory.makeDropdownField([]),
        valueToId: new Map([['são paulo', 'opt-1']]),
      }),
    )

    expect(cell).toEqual(['opt-1'])
  })

  it('returns undefined when the value matches no option', () => {
    const cell = mapper().mapCell(
      'Rio',
      mapping({
        config: columnConfig({ type: FIELD_TYPE.DROPDOWN }),
        field: FieldFactory.makeDropdownField([]),
        valueToId: new Map([['são paulo', 'opt-1']]),
      }),
    )

    expect(cell).toBeUndefined()
  })

  it('slices Tags by the separator and returns the ids in order', () => {
    const cell = mapper().mapCell(
      'a, b',
      mapping({
        config: columnConfig({
          type: FIELD_TYPE.DROPDOWN,
          multiple: true,
          delimiter: ',',
        }),
        field: FieldFactory.makeDropdownField([], { multiple: true }),
        valueToId: new Map([
          ['a', 'opt-a'],
          ['b', 'opt-b'],
        ]),
      }),
    )

    expect(cell).toEqual(['opt-a', 'opt-b'])
  })

  it('keeps only the first id when the field is not multiple', () => {
    const cell = mapper().mapCell(
      'a, b',
      mapping({
        config: columnConfig({ type: FIELD_TYPE.DROPDOWN, delimiter: ',' }),
        field: FieldFactory.makeDropdownField([]),
        valueToId: new Map([
          ['a', 'opt-a'],
          ['b', 'opt-b'],
        ]),
      }),
    )

    expect(cell).toEqual(['opt-a'])
  })

  it('resolves RELATIONSHIP by the same value-to-id map', () => {
    const cell = mapper().mapCell(
      'Kirby',
      mapping({
        config: columnConfig({
          type: FIELD_TYPE.RELATIONSHIP,
          relation: {
            mode: TABLE_IMPORT_RELATION_MODE.CREATE_NEW,
            targetTableId: null,
            targetTableName: 'Obra',
            matchFieldId: null,
            onMissing: TABLE_IMPORT_ON_MISSING.CREATE,
          },
        }),
        field: FieldFactory.makeRelationshipField(RELATION_CONFIG),
        valueToId: new Map([['kirby', 'row-1']]),
      }),
    )

    expect(cell).toEqual(['row-1'])
  })

  it('does not truncate a decimal in a column marked as integer', () => {
    const cell = mapper().mapCell(
      '1.9',
      mapping({
        field: FieldFactory.makeTextShortWithFormat(FIELD_FORMAT.INTEGER),
      }),
    )

    // Passes raw for the validation to refuse the row; normalizing with `parseInt`
    // would store `1` and the loss would be silent.
    expect(cell).toBe('1.9')
  })

  it('normalizes currency and pt-BR decimal into the format the validation accepts', () => {
    const decimal = FieldFactory.makeTextShortWithFormat(FIELD_FORMAT.DECIMAL)

    expect(mapper().mapCell('$ 651,11', mapping({ field: decimal }))).toBe(
      '651.11',
    )
    expect(mapper().mapCell('$ 1.200,00', mapping({ field: decimal }))).toBe(
      '1200',
    )
    expect(mapper().mapCell('1,234.56', mapping({ field: decimal }))).toBe(
      '1234.56',
    )
    // What is not a number stays raw for the validation to refuse the row.
    expect(mapper().mapCell('abc', mapping({ field: decimal }))).toBe('abc')
  })

  it('normalizes the integer when the whole cell is an integer', () => {
    const cell = mapper().mapCell(
      ' 42 ',
      mapping({
        field: FieldFactory.makeTextShortWithFormat(FIELD_FORMAT.INTEGER),
      }),
    )

    expect(cell).toBe('42')
  })

  it('treats an empty cell as "do not touch this field"', () => {
    expect(mapper().mapCell('   ', mapping())).toBeUndefined()
  })

  it('builds the row payload only with what resolved', () => {
    const payload = mapper().mapRow(
      ['Kirby', ''],
      [
        mapping({
          config: columnConfig({ index: 0, name: 'label' }),
          field: FieldFactory.makeTextShortField({ slug: 'label' }),
        }),
        mapping({
          config: columnConfig({ index: 1, name: 'vazio' }),
          field: FieldFactory.makeTextShortField({ slug: 'vazio' }),
        }),
      ],
    )

    expect(payload).toEqual({ label: 'Kirby' })
  })
})

describe('delimiter on the wire', () => {
  it('translates token to character and back', () => {
    expect(ImportDelimiters.char(TABLE_IMPORT_DELIMITER.COMMA)).toBe(',')
    expect(ImportDelimiters.char(TABLE_IMPORT_DELIMITER.TAB)).toBe('\t')
    expect(ImportDelimiters.char(TABLE_IMPORT_DELIMITER.NEWLINE)).toBe('\n')

    expect(ImportDelimiters.token(';')).toBe(TABLE_IMPORT_DELIMITER.SEMICOLON)
    expect(ImportDelimiters.token('\t')).toBe(TABLE_IMPORT_DELIMITER.TAB)
    expect(ImportDelimiters.token('\n')).toBe(TABLE_IMPORT_DELIMITER.NEWLINE)
  })

  it('returns null for absent and for unknown', () => {
    expect(ImportDelimiters.char(null)).toBeNull()
    expect(ImportDelimiters.char('')).toBeNull()
    expect(ImportDelimiters.char('QUALQUER')).toBeNull()

    expect(ImportDelimiters.token(null)).toBeNull()
    expect(ImportDelimiters.token('#')).toBeNull()
  })

  /**
   * The reason the token exists. A form that treats the blank text as empty
   * (trim, `''` as `null`) lost a tab or line break separator without any
   * error, and the column was imported without a separator: the token never
   * is blank.
   */
  it('survives what the raw character would not survive', () => {
    const raw = z.object({
      d: blankToNull(z.string().trim().max(4).nullable()).optional(),
    })
    const token = z.object({
      d: z.enum(TABLE_IMPORT_DELIMITER).nullable().optional(),
    })

    // The raw character vanishes.
    expect(raw.parse({ d: '\t' }).d).toBeNull()
    expect(raw.parse({ d: '\n' }).d).toBeNull()

    // The token arrives whole, and becomes the character at the edge.
    const tab = token.parse({ d: TABLE_IMPORT_DELIMITER.TAB })
    expect(ImportDelimiters.char(tab.d)).toBe('\t')
  })
})
