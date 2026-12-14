import {
  DECIMAL_REGEX,
  FieldRules,
  INTEGER_REGEX,
  RowValues,
} from '@lowcodejs/shared'
import {
  left,
  right,
  FIELD_FORMAT,
  FIELD_TYPE,
  FIELD_VALIDATION,
} from '@lowcodejs/shared'
import type {
  Either,
  Field,
  Table,
  FieldValidationSetting,
  Merge,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { RowRepository } from '#repositories/row/row.repository'

/** What a field change touches in the shape the database imposes on the data. */
export type FieldShapeChange = Merge<
  Pick<Field, 'type' | 'format' | 'multiple'>,
  { readonly validations?: ReadonlyArray<FieldValidationSetting> }
>

/**
 * Why the existing records do not fit the change: a repeated value where
 * uniqueness starts to apply, a value the new type/format does not accept, or a password hash
 * stored in a field that would stop being PASSWORD (`SECRET_STORED`).
 * `slug` is the pointed field. A fact; the use-case translates it to the 409.
 */
export type FieldDataRefusal = {
  readonly code: 'UNIQUE_CONFLICT' | 'INCOMPATIBLE' | 'SECRET_STORED'
  readonly slug: string
}

type Verdict = Either<FieldDataRefusal, null>

/**
 * Before writing a field change, checks whether the **records that already
 * exist** fit it — uniqueness, numeric format, date. Where Mongo merely
 * stops matching the filter, Postgres refuses the `CREATE UNIQUE INDEX` or the
 * `ALTER COLUMN TYPE` on the next `open()`, and rethrew on every request:
 * the table stayed locked by an already persisted edit. The check comes
 * before persistence, on both databases, and refuses pointing to the field.
 */
@Service()
export default class FieldDataCheckService {
  constructor(private readonly rows: RowRepository) {}

  /**
   * `group` is the group slug when the field lives in a FIELD_GROUP: the
   * values come from the group items (the child table, on Postgres), and the
   * column the `ALTER COLUMN TYPE` would refuse is the child's.
   */
  async assertFits(
    table: Table,
    field: Field,
    next: FieldShapeChange,
    options: { readonly group?: string } = {},
  ): Promise<Verdict> {
    const uniqueAdded =
      !FieldRules.hasValidation(field, FIELD_VALIDATION.IS_UNIQUE) &&
      FieldRules.hasValidation(next, FIELD_VALIDATION.IS_UNIQUE) &&
      !next.multiple
    const formatChanged =
      next.format !== field.format &&
      (next.format === FIELD_FORMAT.INTEGER ||
        next.format === FIELD_FORMAT.DECIMAL)
    const becameDate =
      next.type === FIELD_TYPE.DATE && field.type !== FIELD_TYPE.DATE

    // The mask follows the field's current type/format: once a PASSWORD field
    // turns into anything else, every stored bcrypt hash goes out in clear on
    // row reads. Leaving PASSWORD is refused while any row (trash included,
    // since the trash listing reads it too) still holds a hash; an empty field
    // keeps changing freely.
    if (
      FieldRules.isPasswordField(field) &&
      !FieldRules.isPasswordField(next)
    ) {
      const stored = await this.rows.fieldValues(table, field.slug, {
        group: options.group,
        includeTrashed: true,
      })
      if (stored.some((value) => !this.isBlank(value)))
        return left({ code: 'SECRET_STORED', slug: field.slug })
    }

    if (!uniqueAdded && !formatChanged && !becameDate) return right(null)

    const values = await this.rows.fieldValues(table, field.slug, {
      group: options.group,
    })

    if (uniqueAdded) {
      const seen = new Set<string>()
      for (const value of values) {
        if (this.isBlank(value)) continue
        const key = String(value)
        if (seen.has(key)) {
          return left({ code: 'UNIQUE_CONFLICT', slug: field.slug })
        }
        seen.add(key)
      }
    }

    if (formatChanged) {
      let pattern = DECIMAL_REGEX
      if (next.format === FIELD_FORMAT.INTEGER) pattern = INTEGER_REGEX
      const offending = values.find(
        (value) => !this.isBlank(value) && !pattern.test(String(value).trim()),
      )
      if (offending !== undefined)
        return left({ code: 'INCOMPATIBLE', slug: field.slug })
    }

    if (becameDate) {
      const offending = values.find(
        (value) =>
          !this.isBlank(value) &&
          Number.isNaN(new Date(String(value)).getTime()),
      )
      if (offending !== undefined)
        return left({ code: 'INCOMPATIBLE', slug: field.slug })
    }

    return right(null)
  }

  private isBlank(value: unknown): boolean {
    if (value === null || value === undefined) return true
    const text = RowValues.textOrNull(value)
    if (text !== null) return text.trim() === ''
    const list = RowValues.listOrNull(value)
    if (list) return list.length === 0
    return false
  }
}
