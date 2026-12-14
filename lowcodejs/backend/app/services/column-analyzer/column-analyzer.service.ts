import { FieldRules, INTEGER_REGEX, URL_REGEX } from '@lowcodejs/shared'
import {
  Cnpj,
  Cpf,
  Email,
  Phone,
  FIELD_FORMAT,
  FIELD_TYPE,
} from '@lowcodejs/shared'
import type { TableImportColumnAnalysis, ValueOf } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

/** Rows used to infer the type. The rest of the file only feeds counts. */
export const INFERENCE_SAMPLE_SIZE = 200

/** Internal separators tested to suggest Tags. */
export const VALUE_DELIMITERS = [',', ';', '|'] as const

/**
 * Above this the column stops suggesting Selection: it is free-text
 * cardinality, and becoming a dropdown would create one option per record.
 */
export const SELECT_MAX_DISTINCT = 20

/** It also needs to be small relative to the file size. */
export const SELECT_MAX_DISTINCT_RATIO = 0.3

/**
 * Cap of options returned to the client. The count (`distinctCount`) stays
 * exact; what is cut is the list, which the screen cannot show anyway.
 */
export const DISTINCT_VALUES_LIMIT = 200

export type CollectOptionsConfig = {
  /** Internal cell separator. `null` = the whole cell is a single value. */
  readonly delimiter: string | null
  readonly normalizeCase: boolean
}

export type ColumnAnalyzeInput = {
  /** Data rows, already without the header. */
  readonly rows: string[][]
  /** Names already resolved (no empty, no duplicate). */
  readonly names: string[]
}

/** Short text formats recognized by the value shape, in this order. */
const TEXT_FORMAT_CANDIDATES: ReadonlyArray<{
  readonly regex: RegExp
  readonly format: ValueOf<typeof FIELD_FORMAT>
}> = [
  { regex: Email.PATTERN, format: FIELD_FORMAT.EMAIL },
  { regex: URL_REGEX, format: FIELD_FORMAT.URL },
  { regex: Cpf.MASK, format: FIELD_FORMAT.CPF },
  { regex: Cnpj.MASK, format: FIELD_FORMAT.CNPJ },
  { regex: Phone.PATTERN, format: FIELD_FORMAT.PHONE },
]

/** Above this the column is long text, not short text. */
const TEXT_LONG_THRESHOLD = 255

/** How many distinct values the sample returns to the screen. */
const SAMPLE_VALUES = 3

/**
 * `dd/mm/yyyy` and `mm/dd/yyyy` are the same shape: which of the two can only be decided
 * by looking at a value with day > 12, and that is the user's `format` choice, not
 * inference. What inference distinguishes is the **separator**, because
 * `FIELD_FORMAT` has one entry for each.
 */
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?)?/
const SLASHED_DATE_REGEX = /^\d{1,2}\/\d{1,2}\/\d{4}$/
const DASHED_DATE_REGEX = /^\d{1,2}-\d{1,2}-\d{4}$/

/**
 * Boolean does not exist in `FIELD_TYPE`: the column becomes a two-option
 * DROPDOWN. The map is what decides whether the cell is "true" or "false".
 */
const BOOLEAN_TRUE: ReadonlySet<string> = new Set([
  'true',
  'sim',
  'yes',
  's',
  'y',
  '1',
  'verdadeiro',
])
const BOOLEAN_FALSE: ReadonlySet<string> = new Set([
  'false',
  'nao',
  'não',
  'no',
  'n',
  '0',
  'falso',
])

/**
 * Suggests type, format and options of each column from the values.
 *
 * It is **only a suggestion**: the user changes everything in step 3, and the worker reads their
 * config, never re-infers.
 */
@Service()
export default class ColumnAnalyzerService {
  analyze({ rows, names }: ColumnAnalyzeInput): TableImportColumnAnalysis[] {
    return names.map((name, index) => this.analyzeColumn(rows, index, name))
  }

  /** The analysis of a single column, for the recalculation when changing type/separator. */
  analyzeColumn(
    rows: string[][],
    index: number,
    name: string,
  ): TableImportColumnAnalysis {
    const values: string[] = []
    let emptyCount = 0

    for (const row of rows) {
      const cell = (row[index] ?? '').trim()
      if (!cell) {
        emptyCount++
        continue
      }
      values.push(cell)
    }

    const counts = new Map<string, number>()
    for (const value of values) {
      counts.set(value, (counts.get(value) ?? 0) + 1)
    }

    const sample = values.slice(0, SAMPLE_VALUES)
    const detectedDelimiter = this.detectValueDelimiter(values)

    const suggestion = this.suggest({
      values,
      distinctCount: counts.size,
      total: rows.length,
      detectedDelimiter,
    })

    // Suggested as Tags, the distinct values are the **tokens**, with the same
    // config the screen seeds (`normalizeCase: true`). The whole cell
    // (`"a, b"`) became an option, the worker sliced by the separator and no row
    // matched -- every Tags column imported empty.
    let distinctValues: Array<{ value: string; count: number }>
    // Exact for a whole cell; for Tags it is what `collectOptions` returns,
    // as in preview-column. Only the list is cut at DISTINCT_VALUES_LIMIT.
    let distinctCount = counts.size
    if (suggestion.multiple && detectedDelimiter) {
      distinctValues = this.collectOptions(rows, index, {
        delimiter: detectedDelimiter,
        normalizeCase: true,
      })
      distinctCount = distinctValues.length
    } else {
      distinctValues = [...counts]
        .map(([value, count]) => ({ value, count }))
        .sort((left, right) => right.count - left.count)
        .slice(0, DISTINCT_VALUES_LIMIT)
    }

    return {
      index,
      name,
      suggestedType: suggestion.type,
      suggestedFormat: suggestion.format,
      suggestedMultiple: suggestion.multiple,
      sample,
      distinctCount,
      emptyCount,
      detectedDelimiter,
      distinctValues,
    }
  }

  /**
   * The DROPDOWN options the column produces with the chosen config.
   *
   * It is what `analyzeColumn` does **not** do: the initial analysis does not know whether the
   * column became Tags nor which separator the user chose, and without that the
   * distinct values are the whole cell (`"a,b"`) instead of the tokens
   * (`"a"`, `"b"`).
   *
   * The returned label is the **most frequent** spelling of the group, not the
   * normalized one: grouping "SP" with "sp" is no reason to show "sp" to the
   * user.
   */
  collectOptions(
    rows: string[][],
    index: number,
    config: CollectOptionsConfig,
  ): Array<{ value: string; count: number }> {
    // Normalized key -> { labels by frequency, group total }. The total
    // counts occurrences, and the winning label comes from the most seen spelling.
    const groups = new Map<
      string,
      { labels: Map<string, number>; count: number }
    >()

    for (const row of rows) {
      const cell = row[index] ?? ''
      for (const token of this.tokens(cell, config.delimiter)) {
        const key = this.normalizeValue(token, config.normalizeCase)
        if (!key) continue

        const group = groups.get(key) ?? { labels: new Map(), count: 0 }
        group.count++
        group.labels.set(token, (group.labels.get(token) ?? 0) + 1)
        groups.set(key, group)
      }
    }

    return [...groups.values()]
      .map((group) => ({
        value: this.dominantLabel(group.labels),
        count: group.count,
      }))
      .sort((left, right) => right.count - left.count)
      .slice(0, DISTINCT_VALUES_LIMIT)
  }

  /**
   * The cell as values. Without a separator it is a single value; with a separator, the
   * tokens are trimmed, the empty ones drop and repetition **within the same
   * cell** is discarded -- `"a, a"` is one tag, not two.
   */
  tokens(cell: string, delimiter: string | null): string[] {
    const trimmed = cell.trim()
    if (!trimmed) return []
    if (!delimiter) return [trimmed]

    const seen = new Set<string>()
    const tokens: string[] = []

    for (const part of trimmed.split(delimiter)) {
      const token = part.trim()
      if (!token || seen.has(token)) continue
      seen.add(token)
      tokens.push(token)
    }

    return tokens
  }

  private dominantLabel(labels: Map<string, number>): string {
    let best = ''
    let bestCount = -1

    for (const [label, count] of labels) {
      if (count > bestCount) {
        best = label
        bestCount = count
      }
    }

    return best
  }

  /**
   * Normalizes a value for option grouping: always trim, and case
   * folded when `normalizeCase`. It is what makes "SP" and "sp " fall into the same
   * option.
   */
  normalizeValue(value: string, normalizeCase: boolean): string {
    const trimmed = value.trim()
    if (!normalizeCase) return trimmed
    return trimmed.toLocaleLowerCase('pt-BR')
  }

  /**
   * The internal separator that appears in almost every non-empty cell.
   *
   * The cut is high (80%) on purpose: a description with commas has commas in
   * **some** rows, a tag list has them in almost all. Without that floor, every
   * text column would become a Tags suggestion.
   */
  private detectValueDelimiter(values: string[]): string | null {
    if (values.length === 0) return null

    const sample = values.slice(0, INFERENCE_SAMPLE_SIZE)

    for (const delimiter of VALUE_DELIMITERS) {
      const withDelimiter = sample.filter((value) =>
        value.includes(delimiter),
      ).length
      if (withDelimiter / sample.length >= 0.8) return delimiter
    }

    return null
  }

  /**
   * The suggested type.
   *
   * Order matters: number and date are decisions about **all** values and
   * win; boolean is a closed case of two values; Tags depends on the
   * separator; Selection is the last before falling into text, because low
   * cardinality also describes a column of repeated numbers.
   */
  private suggest(input: {
    values: string[]
    distinctCount: number
    total: number
    detectedDelimiter: string | null
  }): {
    type: ValueOf<typeof FIELD_TYPE>
    format: ValueOf<typeof FIELD_FORMAT> | null
    multiple: boolean
  } {
    const sample = input.values.slice(0, INFERENCE_SAMPLE_SIZE)

    // An empty column has nothing to infer: text is the default that loses no data.
    if (sample.length === 0) {
      return {
        type: FIELD_TYPE.TEXT_SHORT,
        format: FIELD_FORMAT.ALPHA_NUMERIC,
        multiple: false,
      }
    }

    if (sample.every((value) => INTEGER_REGEX.test(value))) {
      return {
        type: FIELD_TYPE.TEXT_SHORT,
        format: FIELD_FORMAT.INTEGER,
        multiple: false,
      }
    }

    // Currency and pt-BR decimal (`$ 651,11`, `1.200,00`) are numbers, and need to
    // win **before** the separator: the decimal comma appears in every cell
    // and, without this step, the whole column became a Tags suggestion.
    if (
      sample.every((value) => FieldRules.parseLocalizedNumber(value) !== null)
    ) {
      return {
        type: FIELD_TYPE.TEXT_SHORT,
        format: FIELD_FORMAT.DECIMAL,
        multiple: false,
      }
    }

    if (sample.every((value) => ISO_DATE_REGEX.test(value))) {
      return {
        type: FIELD_TYPE.DATE,
        format: FIELD_FORMAT.YYYY_MM_DD_DASH,
        multiple: false,
      }
    }

    if (sample.every((value) => SLASHED_DATE_REGEX.test(value))) {
      return {
        type: FIELD_TYPE.DATE,
        format: FIELD_FORMAT.DD_MM_YYYY,
        multiple: false,
      }
    }

    if (sample.every((value) => DASHED_DATE_REGEX.test(value))) {
      return {
        type: FIELD_TYPE.DATE,
        format: FIELD_FORMAT.DD_MM_YYYY_DASH,
        multiple: false,
      }
    }

    // A text format the spreadsheet makes clear: without this step the
    // e-mail column arrived as free text (or Selection, with few values) and the
    // format had to be chosen by hand.
    for (const candidate of TEXT_FORMAT_CANDIDATES) {
      if (sample.every((value) => candidate.regex.test(value))) {
        return {
          type: FIELD_TYPE.TEXT_SHORT,
          format: candidate.format,
          multiple: false,
        }
      }
    }

    // `0`/`1` never gets here: number wins first, on purpose. A column of only
    // zeros and ones is far more often a quantity than a boolean, and switching
    // to Selection in step 3 is one click -- while the opposite loses the
    // numeric format without the user having asked.
    const isBoolean = sample.every((value) => {
      const lower = value.toLocaleLowerCase('pt-BR')
      return BOOLEAN_TRUE.has(lower) || BOOLEAN_FALSE.has(lower)
    })
    if (isBoolean) {
      return { type: FIELD_TYPE.DROPDOWN, format: null, multiple: false }
    }

    if (input.detectedDelimiter) {
      return { type: FIELD_TYPE.DROPDOWN, format: null, multiple: true }
    }

    const ratio = input.distinctCount / Math.max(input.total, 1)
    const fewDistinct =
      input.distinctCount <= SELECT_MAX_DISTINCT &&
      ratio <= SELECT_MAX_DISTINCT_RATIO
    if (fewDistinct) {
      return { type: FIELD_TYPE.DROPDOWN, format: null, multiple: false }
    }

    const longest = sample.reduce(
      (max, value) => Math.max(max, value.length),
      0,
    )
    if (longest > TEXT_LONG_THRESHOLD) {
      return {
        type: FIELD_TYPE.TEXT_LONG,
        format: FIELD_FORMAT.PLAIN_TEXT,
        multiple: false,
      }
    }

    return {
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.ALPHA_NUMERIC,
      multiple: false,
    }
  }
}
