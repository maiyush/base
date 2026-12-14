import { FIELD_VALIDATION } from '@lowcodejs/shared'
import type { FieldValidationConfig, RowPayloadValue } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { FieldFailure } from '#services/field-failure/field-failure.service'
import type {
  ValidationContext,
  ValidationFieldShape,
} from '#services/field-validation/field-validation-rule.base'
import { FieldValidationRuleBase } from '#services/field-validation/field-validation-rule.base'

/**
 * Cap of elements the rule checks.
 *
 * Each element is a query on the column; without a cap, the size of the array the
 * client sends decided how many. 500 comfortably exceeds what a multiple field
 * holds in a row.
 */
export const ARE_UNIQUE_VALUES_MAX = 500

// "Valores únicos": a multiple field whose elements must be unique among themselves AND
// not collide with values already present in the column (in other rows).
@Service()
export default class AreUniqueValuesRuleService extends FieldValidationRuleBase {
  readonly key = FIELD_VALIDATION.ARE_UNIQUE_VALUES
  readonly label = 'Valores únicos'
  readonly requiresConfig = false

  appliesTo(field: ValidationFieldShape): boolean {
    return field.multiple
  }

  async validate(
    value: RowPayloadValue | undefined,
    _config: FieldValidationConfig,
    context: ValidationContext,
  ): Promise<FieldFailure | null> {
    if (this.isEmpty(value)) return null
    if (!Array.isArray(value)) return null
    if (value.length > ARE_UNIQUE_VALUES_MAX) {
      return {
        key: 'row.field_error_filter_too_many_values',
        params: { max: String(ARE_UNIQUE_VALUES_MAX) },
      }
    }

    const seen = new Set<string>()
    for (const item of value) {
      // An object compares by JSON, not by the `[object Object]` common to all.
      let key = JSON.stringify(item)
      if (this.isScalar(item)) key = String(item)
      if (seen.has(key)) return 'row.value_unique_values'
      seen.add(key)
    }

    for (const item of value) {
      // Only a scalar becomes a filter: the element arrives as the client sent it, and an
      // object (`{ "$ne": null }`) would be a Mongo operator in `countDocuments`.
      // Same narrowing as the sibling rule `IS_UNIQUE`.
      if (!this.isScalar(item)) continue
      const count = await context.deps.countFieldValue(
        context.field.slug,
        item,
        context.currentRowId,
      )
      if (count > 0) return 'row.value_values_taken'
    }
    return null
  }

  private isScalar(item: unknown): item is string | number | boolean {
    return (
      typeof item === 'string' ||
      typeof item === 'number' ||
      typeof item === 'boolean'
    )
  }
}
