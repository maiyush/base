import { DECIMAL_REGEX, INTEGER_REGEX } from '@lowcodejs/shared'
import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import type { QueryValue } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { DateTime } from 'luxon'

import type { Message } from '#core/i18n'
import { DateContract } from '#services/date/date.contract'

import { isOptionFieldType } from './_shared.source'
import type { CompatStatus, Transform } from './plan.types'

/** The TARGET field that will receive the value. */
export type TransformTarget = {
  type: string
  format: string | null
  multiple: boolean
  required: boolean
}

export type TransformInput = {
  /** Value as the source installation kept it. */
  raw: QueryValue
  sourceType: string
  target: TransformTarget
  /** `option id at the source` mapped to the `id at the target`. `null` as the value = do not import. */
  valueMap?: Record<string, string | null> | null
  transform?: Transform
}

export type TransformOutcome = {
  /** Value already in the shape the target field stores. */
  value: QueryValue
  status: CompatStatus
  /** The reason key, translated by whoever shows it. `null` when `ok`. */
  reason: Message | null
}

/**
 * `03/04/2021`: day/month or month/day? Only the operator knows. It refuses, and does not guess:
 * guessing silently stores the wrong date every day up to the 12th of each month.
 */
const AMBIGUOUS_DATE_REGEX = /^(\d{2})[/-](\d{2})[/-](\d{4})$/
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}/

const NUMERIC_FORMATS: ReadonlyArray<string> = [
  FIELD_FORMAT.INTEGER,
  FIELD_FORMAT.DECIMAL,
]

/**
 * Converts a source value to the shape the target field stores.
 *
 * **Never throws.** A dirty record is the normal case, not the exception: the answer
 * to an impossible value is `status: 'error'` with the reason, and whoever decides what
 * to do with it is the job's `errorThreshold`.
 *
 * It does not reuse the core's `FieldValueContract` on purpose. That
 * service answers "what is the value" and returns `undefined` for everything that cannot
 * be converted; here the product **is** the pair (value, reason), and the dry-run exists
 * to show why a row does not pass. Wrapping the core service to
 * invent the reasons on the outside would take more code than this conversion.
 */
@Service()
export default class ImportValueTransformService {
  constructor(private readonly date: DateContract) {}

  private ok(value: QueryValue): TransformOutcome {
    return { value, status: 'ok', reason: null }
  }

  private warn(value: QueryValue, reason: Message): TransformOutcome {
    return { value, status: 'warning', reason }
  }

  private fail(reason: Message): TransformOutcome {
    return { value: null, status: 'error', reason }
  }

  private isEmpty(raw: unknown): boolean {
    if (raw === null) return true
    if (raw === undefined) return true
    if (typeof raw === 'string' && raw.trim() === '') return true
    if (Array.isArray(raw) && raw.length === 0) return true
    return false
  }

  /** Always returns a list: DROPDOWN and CATEGORY store an array even with one value. */
  private toList(raw: unknown): unknown[] {
    if (Array.isArray(raw)) return raw
    return [raw]
  }

  private toText(raw: unknown, trim: boolean): TransformOutcome {
    const unexpected = (): TransformOutcome =>
      this.fail('ext_core.ii_value_text_unexpected')

    // Dispatch by the raw value's `typeof`. Total over the operator's eight possible
    // results; `object` still separates Date, array and plain object,
    // which `typeof` does not distinguish.
    const TEXT_BY_TYPEOF = {
      string: (): TransformOutcome => {
        if (typeof raw !== 'string') return unexpected()
        if (trim) return this.ok(raw.trim())
        return this.ok(raw)
      },

      number: (): TransformOutcome => this.ok(String(raw)),
      boolean: (): TransformOutcome => this.ok(String(raw)),

      object: (): TransformOutcome => {
        if (raw instanceof Date) return this.ok(raw.toISOString())

        if (Array.isArray(raw)) {
          return this.warn(
            raw.map((entry) => String(entry)).join(', '),
            'ext_core.ii_value_flattened',
          )
        }

        // `typeof null === 'object'`, and null does not become text.
        if (raw === null) return unexpected()

        // It really happens: an old version keeping an object in a text field.
        return this.warn(JSON.stringify(raw), 'ext_core.ii_value_object_json')
      },

      bigint: unexpected,
      symbol: unexpected,
      undefined: unexpected,
      function: unexpected,
    } as const

    return TEXT_BY_TYPEOF[typeof raw]()
  }

  private toNumericText(raw: unknown, format: string): TransformOutcome {
    if (typeof raw === 'number') return this.ok(String(raw))

    if (typeof raw !== 'string') {
      return this.fail({
        key: 'ext_core.ii_value_not_numeric',
        params: { format },
      })
    }

    const candidate = raw.trim().replace(',', '.')

    if (format === FIELD_FORMAT.INTEGER && INTEGER_REGEX.test(candidate)) {
      return this.ok(candidate)
    }

    if (format === FIELD_FORMAT.DECIMAL && DECIMAL_REGEX.test(candidate)) {
      return this.ok(candidate)
    }

    return this.fail({
      key: 'ext_core.ii_value_bad_number',
      params: { raw, format },
    })
  }

  private toDate(raw: unknown, format: string | undefined): TransformOutcome {
    if (raw instanceof Date) return this.ok(raw)

    if (typeof raw === 'number')
      return this.ok(DateTime.fromMillis(raw).toJSDate())

    if (typeof raw !== 'string') {
      return this.fail('ext_core.ii_value_date_unexpected')
    }

    const text = raw.trim()

    if (ISO_DATE_REGEX.test(text)) {
      const parsed = this.date.parse(text)
      if (!parsed)
        return this.fail({ key: 'ext_core.ii_value_bad_date', params: { raw } })
      return this.ok(parsed)
    }

    const ambiguous = AMBIGUOUS_DATE_REGEX.exec(text)

    if (!ambiguous) {
      const parsed = this.date.parse(text)
      if (!parsed)
        return this.fail({
          key: 'ext_core.ii_value_unknown_date',
          params: { raw },
        })
      return this.warn(parsed, 'ext_core.ii_value_date_default_format')
    }

    // Two possible readings and no clue in the data. Guessing here would be
    // silently storing the wrong date on the 3rd of every month.
    if (!format) {
      return this.fail({
        key: 'ext_core.ii_value_ambiguous_date',
        params: { raw },
      })
    }

    const [, first = '', second = '', year = ''] = ambiguous

    let day = first
    let month = second
    if (format === 'MM/DD/YYYY') {
      day = second
      month = first
    }

    const parsed = DateTime.utc(Number(year), Number(month), Number(day))
    if (!parsed.isValid) {
      return this.fail({
        key: 'ext_core.ii_value_date_not_in_format',
        params: { raw, format },
      })
    }

    return this.ok(parsed.toJSDate())
  }

  /**
   * Selection field: the record keeps option ids, and the ids differ
   * between installations. The `valueMap` is what translates, and it is built by label.
   */
  private toOptions(
    raw: unknown,
    valueMap: Record<string, string | null> | null | undefined,
  ): TransformOutcome {
    const incoming = this.toList(raw).map((entry) => String(entry))

    if (!valueMap) {
      // A field created by this same plan: the options were born with the source's
      // ids, so the value is already the right value.
      return this.ok(incoming)
    }

    const mapped: string[] = []
    const dropped: string[] = []
    const unknown: string[] = []

    for (const value of incoming) {
      if (!(value in valueMap)) {
        unknown.push(value)
        continue
      }

      const target = valueMap[value]
      if (target === null || target === undefined) {
        dropped.push(value)
        continue
      }

      mapped.push(target)
    }

    if (unknown.length > 0) {
      return this.warn(mapped, {
        key: 'ext_core.ii_value_outside_catalog',
        params: { values: unknown.join(', ') },
      })
    }

    if (dropped.length > 0) {
      return this.warn(mapped, {
        key: 'ext_core.ii_value_dropped',
        params: { values: dropped.join(', ') },
      })
    }

    return this.ok(mapped)
  }

  /** Conversion by TARGET type, in a table, and not in an `if` chain. */
  private convert(input: TransformInput): TransformOutcome {
    const { target, raw } = input
    const trim = input.transform?.trim ?? false

    if (isOptionFieldType(target.type)) {
      return this.toOptions(raw, input.valueMap)
    }

    if (target.type === FIELD_TYPE.DATE) {
      return this.toDate(raw, input.transform?.dateFormat)
    }

    if (target.format && NUMERIC_FORMATS.includes(target.format)) {
      return this.toNumericText(raw, target.format)
    }

    if (
      target.type === FIELD_TYPE.TEXT_SHORT ||
      target.type === FIELD_TYPE.TEXT_LONG
    ) {
      return this.toText(raw, trim)
    }

    return this.fail({
      key: 'ext_core.ii_value_type_not_received',
      params: { type: target.type },
    })
  }

  private emptyOutcome(target: TransformTarget): TransformOutcome {
    if (isOptionFieldType(target.type)) {
      if (target.required) {
        return this.warn([], 'ext_core.ii_value_required_empty')
      }
      return this.ok([])
    }

    if (target.required) {
      return this.warn(null, 'ext_core.ii_value_required_empty')
    }

    return this.ok(null)
  }

  apply(input: TransformInput): TransformOutcome {
    if (this.isEmpty(input.raw)) return this.emptyOutcome(input.target)

    return this.convert(input)
  }
}
