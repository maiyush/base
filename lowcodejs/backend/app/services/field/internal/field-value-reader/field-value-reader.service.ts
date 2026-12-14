import { FIELD_TYPE, RowValues } from '@lowcodejs/shared'
import type {
  Field,
  RowFormattableValue,
  RowInferredValue,
  RowReadableDocument,
  ValueOf,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { DateContract } from '#services/date/date.contract'

export type FieldType = ValueOf<typeof FIELD_TYPE>

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2})?/

/** A leading zero of an integer ("007", "-0012"), but not "0" nor "0.5". */
const LEADING_ZERO_REGEX = /^-?0\d/

/**
 * The value of a field read from the document: by slug, the text, the ids and the
 * heuristic without a declared type. `internal/` of the `FieldService` facade.
 */
@Service()
export default class FieldValueReaderService {
  constructor(private readonly date: DateContract) {}

  /** Type of the field with this slug, or `undefined`. */
  typeOf(fields: Field[], slug: string): FieldType | undefined {
    return fields.find((field) => field.slug === slug)?.type
  }

  /**
   * Reads the value from the document tolerating both spellings of the slug; Mongo stores
   * the key with underscore, the field is defined with hyphen.
   */
  read(doc: RowReadableDocument, slug: string): RowInferredValue {
    if (slug in doc) return doc[slug]

    const underscored = slug.replace(/-/g, '_')
    if (underscored in doc) return doc[underscored]

    const hyphenated = slug.replace(/_/g, '-')
    if (hyphenated in doc) return doc[hyphenated]

    return undefined
  }

  /**
   * Heuristic without a declared type: `"true"`/`"false"` become boolean, numeric
   * becomes number, ISO date becomes Date. Used where there is no `Field` at hand.
   */
  infer(value: RowInferredValue): RowInferredValue {
    const text = RowValues.textOrNull(value ?? null)
    if (text === null) return value

    const trimmed = text.trim()

    if (trimmed.toLowerCase() === 'true') return true
    if (trimmed.toLowerCase() === 'false') return false

    // A number only when the conversion loses nothing. "0012" (ZIP code, code,
    // registration) became 12, and a 17-digit document lost the last ones
    // to the double rounding: both stay text.
    if (
      trimmed !== '' &&
      !Number.isNaN(Number(trimmed)) &&
      !LEADING_ZERO_REGEX.test(trimmed)
    ) {
      const numeric = Number(trimmed)
      if (Number.isInteger(numeric)) {
        if (Number.isSafeInteger(numeric)) return numeric
        return text
      }
      return parseFloat(trimmed)
    }

    if (ISO_DATE_REGEX.test(trimmed)) {
      const date = this.date.parse(trimmed)
      if (date) return date
    }

    return text
  }

  /**
   * Text of a loose value: a string comes out as is, the rest becomes `''`. Not
   * to be confused with `format`; this one does not know the field type.
   */
  readString(value: RowFormattableValue): string {
    return RowValues.text(value)
  }

  /**
   * A list of ids from what a USER/RELATIONSHIP field stores: an array or
   * a single value, each item already as a string or as a populated document (`{ _id }`).
   */
  toIdList(input: RowFormattableValue): string[] {
    const ids: string[] = []
    for (const value of RowValues.listOf(input)) {
      const id = RowValues.refIdOf(value)
      if (id) ids.push(id)
    }
    return ids
  }
}
