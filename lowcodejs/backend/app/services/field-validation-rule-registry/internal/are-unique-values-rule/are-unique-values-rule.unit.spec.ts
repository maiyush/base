import { FIELD_TYPE } from '@lowcodejs/shared'
import type { QueryValue, RowPayloadValue } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import type { ValidationContext } from '#services/field-validation/field-validation-rule.base'

import AreUniqueValuesRuleService, {
  ARE_UNIQUE_VALUES_MAX,
} from './are-unique-values-rule.service'

/**
 * The value of a multiple field arrives as the client sent it. An element that
 * is an object went whole into the count filter as `{ [slug]: element }`, so
 * `{ "$ne": null }` became a query operator chosen by the client (F4b-06).
 */
describe('ARE_UNIQUE_VALUES', () => {
  function context(seen: QueryValue[]): ValidationContext {
    return {
      field: FieldFactory.makeField({
        slug: 'tags',
        type: FIELD_TYPE.TEXT_SHORT,
        multiple: true,
      }),
      payload: {},
      currentRowId: null,
      deps: {
        countFieldValue: async (_slug, value): Promise<number> => {
          seen.push(value)
          return 0
        },
        userExistsByEmail: async (): Promise<boolean> => false,
        userExistsByIdOrEmail: async (): Promise<boolean> => false,
        groupExistsById: async (): Promise<boolean> => false,
      },
    }
  }

  const rule = (): AreUniqueValuesRuleService =>
    configureServiceTest({ service: AreUniqueValuesRuleService })

  it('counts each scalar element of the column', async () => {
    const seen: QueryValue[] = []

    const error = await rule().validate(['a', 'b'], {}, context(seen))

    expect(error).toBeNull()
    expect(seen).toEqual(['a', 'b'])
  })

  it('never sends an object element to the count filter', async () => {
    const seen: QueryValue[] = []
    const value: RowPayloadValue = JSON.parse('["a", { "$ne": null }]')

    await rule().validate(value, {}, context(seen))

    expect(seen).toEqual(['a'])
  })

  /**
   * F4b-07: one query per element the client sends; above the cap the rule
   * refuses before reaching the database.
   */
  it('refuses above the cap without querying the column', async () => {
    const seen: QueryValue[] = []
    const values = Array.from(
      { length: ARE_UNIQUE_VALUES_MAX + 1 },
      (_, index) => `v${index}`,
    )

    const error = await rule().validate(values, {}, context(seen))

    expect(error).not.toBeNull()
    expect(seen).toHaveLength(0)
  })

  it('checks every element up to the cap', async () => {
    const seen: QueryValue[] = []
    const values = Array.from(
      { length: ARE_UNIQUE_VALUES_MAX },
      (_, index) => `v${index}`,
    )

    expect(await rule().validate(values, {}, context(seen))).toBeNull()
    expect(seen).toHaveLength(ARE_UNIQUE_VALUES_MAX)
  })
})
