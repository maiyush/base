import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { MongoRowStore } from '#repositories/shared/row-store-mongo'

/**
 * Value semantics of rows: what the 2026-10-05 audit found sorting
 * numbers stored as text (10, 12, 3, 7). The pt-BR decimal and the CPF are in
 * `row-payload-validator/row-value-semantics.unit.spec.ts`; the numeric filter
 * in field-filter-number.
 */

const INTEIRO = FieldFactory.makeField({
  slug: 'quantidade',
  type: FIELD_TYPE.TEXT_SHORT,
  format: FIELD_FORMAT.INTEGER,
})
const DECIMAL = FieldFactory.makeField({
  slug: 'valor',
  type: FIELD_TYPE.TEXT_SHORT,
  format: FIELD_FORMAT.DECIMAL,
})
const NAME = FieldFactory.makeField({
  slug: 'nome',
  type: FIELD_TYPE.TEXT_SHORT,
})

describe('numeric sort in the Mongo driver', () => {
  const numeric = MongoRowStore.numericFieldPaths([INTEIRO, DECIMAL, NAME])

  it('only short-text INTEGER/DECIMAL count as numeric', () => {
    expect([...numeric].sort()).toEqual(['quantidade', 'valor'])
  })

  it('sort without a numeric field stays in the plain find', () => {
    expect(
      MongoRowStore.numericSortPipeline(
        {},
        { sort: { nome: 1, _id: 1 } },
        numeric,
      ),
    ).toBeNull()
    expect(MongoRowStore.numericSortPipeline({}, undefined, numeric)).toBeNull()
  })

  it('numeric field sorts by the converted value, and the temporary field leaves', () => {
    const pipeline = MongoRowStore.numericSortPipeline(
      { trashedAt: null },
      {
        sort: { valor: -1, _id: -1 },
        skip: 20,
        limit: 10,
        projection: { valor: 1 },
      },
      numeric,
    )

    expect(pipeline).toEqual([
      { $match: { trashedAt: null } },
      {
        $addFields: {
          __sortNumeric0: {
            $convert: {
              input: '$valor',
              to: 'double',
              onError: null,
              onNull: null,
            },
          },
        },
      },
      { $sort: { __sortNumeric0: -1, _id: -1 } },
      { $skip: 20 },
      { $limit: 10 },
      { $unset: ['__sortNumeric0'] },
      { $project: { valor: 1 } },
    ])
  })
})
