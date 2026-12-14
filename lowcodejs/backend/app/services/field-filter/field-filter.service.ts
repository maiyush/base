import {
  CATEGORY_FILTER,
  CategoryTree,
  FieldRules,
  ROW_FILTER,
  RowValues,
} from '@lowcodejs/shared'
import { MaskedText, left, right, FIELD_TYPE } from '@lowcodejs/shared'
import type { Category, Either, ValueOf } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { DateContract } from '#services/date/date.contract'
import SearchService from '#services/search/search.service'

export type DateRangeFilter = { $gte?: Date; $lte?: Date }

export type TextFilter = { $regex: string; $options: string }

/** `null` and `[]` in the `$in` match the row without a value ("Vazio"). */
export type RefInFilter = { $in: Array<string | null | never[]> }

/** `null` and `[]` in the `$in` match the row without a value ("Sem classificação"). */
export type CategoryInFilter = { $in: Array<string | null | never[]> }

/**
 * The "without a value" fragment. `''` only on a text path: on Postgres an
 * `''` inside the `$in` of a typed column becomes a cast of the column type.
 */
export type EmptyFilter = { $in: Array<null | '' | never[]> }

/** Where the empty value lives: a text, a list of refs, or a scalar (date). */
export type EmptyFilterKind = 'text' | 'list' | 'scalar'

/**
 * Cap of values in an `$in` built from the query string.
 *
 * `?dropdown=<id>,<id>,...` became an `$in` of whatever size the client wanted:
 * 100 thousand ids in a GET are an `$in` of 100 thousand elements, and Mongo scans the
 * whole index for each one. The excess is an error, not silent truncation:
 * a filter cut in half returns a wrong result without warning.
 */
export const FILTER_MAX_IN_VALUES = 200

/**
 * A filter with more values than `FILTER_MAX_IN_VALUES`. `slug` only when the
 * message cites the field (top-level relationship); the ref `$in` and the group field
 * one refuse without a name. The error literal belongs to the use-case.
 */
export type FilterOverflow = {
  readonly max: number
  readonly slug?: string
}

/**
 * How a field value becomes a filter, regardless of where the field lives.
 *
 * `text` -> `$regex` · `ref` -> `$in` of ids · `date` -> UTC day range ·
 * `relationship` -> subquery by link (top-level only; inside a group it falls into
 * `$in`, see `FieldGroupFilter`) · `none` -> the type does not filter.
 */
export type FieldFilterKind = 'text' | 'ref' | 'date' | 'relationship' | 'none'

/**
 * TOTAL map over `FIELD_TYPE`. It was the same `||` chain written twice
 * -- `RowQueryService.build` for a top-level field and
 * `FieldGroupFilter.buildFilter` for a field inside `FIELD_GROUP` --, line
 * by line, with nothing pairing the two. A new type now breaks compilation
 * here instead of silently ceasing to filter in both places.
 */
export const FIELD_FILTER_KIND = {
  [FIELD_TYPE.TEXT_SHORT]: 'text',
  [FIELD_TYPE.TEXT_LONG]: 'text',

  [FIELD_TYPE.DROPDOWN]: 'ref',
  [FIELD_TYPE.CATEGORY]: 'ref',
  [FIELD_TYPE.USER]: 'ref',
  [FIELD_TYPE.USER_GROUP]: 'ref',

  [FIELD_TYPE.DATE]: 'date',

  [FIELD_TYPE.RELATIONSHIP]: 'relationship',

  // No filter by value: binary, embedded subtree or render only.
  [FIELD_TYPE.FILE]: 'none',
  [FIELD_TYPE.FIELD_GROUP]: 'none',
  [FIELD_TYPE.REACTION]: 'none',
  [FIELD_TYPE.EVALUATION]: 'none',
  [FIELD_TYPE.HTML_CONTENT]: 'none',

  // NATIVE
  [FIELD_TYPE.CREATOR]: 'ref',
  [FIELD_TYPE.UPDATER]: 'ref',
  [FIELD_TYPE.CREATED_AT]: 'date',
  [FIELD_TYPE.UPDATED_AT]: 'date',
  [FIELD_TYPE.IDENTIFIER]: 'none',
  [FIELD_TYPE.TRASHED_AT]: 'none',
  [FIELD_TYPE.STATUS]: 'none',
} as const satisfies Record<ValueOf<typeof FIELD_TYPE>, FieldFilterKind>

/**
 * Mongo filter fragment by field value, regardless of where the field
 * lives. Single source: the same three branches (text by `$regex`, ref by `$in`,
 * date by UTC day range) were written twice: once in
 * `RowQueryService` for a top-level field, again in `FieldGroupFilter` for a field
 * inside `FIELD_GROUP`. Only the path changed, and the date branch was byte-for-byte
 * equal in both.
 *
 * It lives outside both builders because `RowQueryService` already injects
 * `FieldGroupFilter`; the reverse path would close a DI cycle.
 */
@Service()
export default class FieldFilterService {
  constructor(
    private readonly search: SearchService,
    private readonly date: DateContract,
  ) {}

  /** Partial search, case-insensitive and with the term escaped. */
  text(value: unknown): TextFilter {
    return {
      $regex: this.search.normalize(String(value)),
      $options: 'i',
    }
  }

  /**
   * Partial search in CPF, CNPJ or phone, stored with digits only: compares
   * the digits of the term, so `529.982` finds `52998224725`.
   */
  masked(value: unknown): TextFilter {
    return this.text(MaskedText.searchTerm(String(value)))
  }

  /**
   * Partial search over a rich TEXT_LONG value: the term inside a text node of
   * a stored Tiptap document, or anywhere in a legacy Markdown value. One
   * regex, so it also works on an array of group items.
   */
  richText(value: unknown): TextFilter {
    const term = this.search.normalize(String(value))
    // A document is `JSON.stringify(editor.getJSON())`, so it starts with
    // `{"type":"doc"` and keeps every word inside `"text":"..."` (with `\"`
    // escapes). A legacy value is any other string. No lookbehind and no `s`
    // flag: the Postgres translator only accepts `i`, and `(?:.|\n)` crosses
    // lines in both engines.
    const insideTextNode = `"text":"(?:[^"\\\\]|\\\\.)*?${term}`
    const legacy = `^(?!\\{"type":"doc")(?:.|\\n)*?${term}`
    return { $regex: `${insideTextNode}|${legacy}`, $options: 'i' }
  }

  /**
   * INTEGER/DECIMAL field filter: the typed number ("31,50", "31.5") matches
   * the stored spellings of the same value ("31.5", "31.50"), and only those. The text
   * search made "31" match 31.5 and "31,50" find nothing. A value that is not a
   * number falls into the text filter.
   */
  number(value: unknown): TextFilter {
    const parsed = FieldRules.parseLocalizedNumber(String(value))
    if (parsed === null) return this.text(value)

    const [integer = '', fraction = ''] = parsed.split('.')
    const digits = fraction.replace(/0+$/, '')
    const escapedInteger = integer.replace('-', '\\-')

    let pattern = `^${escapedInteger}(?:[.,]0*)?$`
    if (digits) pattern = `^${escapedInteger}[.,]${digits}0*$`
    return { $regex: pattern, $options: '' }
  }

  /**
   * A comma-separated list becomes `$in`; above the cap, the excess.
   * `ROW_FILTER.EMPTY` among the parts also matches the row without a value.
   */
  refIn(value: unknown): Either<FilterOverflow, RefInFilter> {
    const parts = String(value).split(',')

    if (parts.length > FILTER_MAX_IN_VALUES) {
      return left({ max: FILTER_MAX_IN_VALUES })
    }

    // No format test here: `refIn` is blind to the field type, and DROPDOWN and
    // CATEGORY are STRING paths — requiring ObjectId would break their filter.
    const values: Array<string | null | never[]> = []
    for (const part of parts) {
      if (part === ROW_FILTER.EMPTY) values.push(null, [])
      else values.push(part)
    }
    return right({ $in: values })
  }

  /** The "Vazio" fragment of a value of `kind`. */
  empty(kind: EmptyFilterKind): EmptyFilter {
    if (kind === 'text') return { $in: [null, '', []] }
    if (kind === 'list') return { $in: [null, []] }
    return { $in: [null] }
  }

  /**
   * The `refIn` of a CATEGORY: `CATEGORY_FILTER.NONE` matches the row without
   * a value and, with `withDescendants`, each node comes with its descendants
   * in `tree` (the folder shows what is in its subfolders). The cap holds for
   * the final list.
   */
  categoryIn(
    value: unknown,
    tree: readonly Category[],
    withDescendants: boolean,
  ): Either<FilterOverflow, CategoryInFilter> {
    const empty: Array<null | never[]> = []
    const ids = new Set<string>()

    for (const part of String(value).split(',')) {
      if (part === CATEGORY_FILTER.NONE || part === ROW_FILTER.EMPTY) {
        empty.push(null, [])
        continue
      }
      const node = CategoryTree.find(tree, (entry) => entry.id === part)
      let expanded = [part]
      if (withDescendants && node) expanded = CategoryTree.ids([node])
      for (const id of expanded) ids.add(id)
    }

    if (ids.size > FILTER_MAX_IN_VALUES) {
      return left({ max: FILTER_MAX_IN_VALUES })
    }

    return right({ $in: [...ids, ...empty] })
  }

  /**
   * UTC day range (start of `initial`, end of `final`). `null` when
   * neither side was given.
   */
  dateRange(initial: unknown, final: unknown): DateRangeFilter | null {
    const range: DateRangeFilter = {}

    // The filter arrives from the query string: date text, or nothing.
    const from = RowValues.nonEmptyText(initial)
    if (from) range.$gte = this.date.startOfDay(from)
    const to = RowValues.nonEmptyText(final)
    if (to) range.$lte = this.date.endOfDay(to)

    if (!range.$gte && !range.$lte) return null
    return range
  }
}
