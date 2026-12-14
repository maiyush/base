import { FIELD_TYPE } from '@lowcodejs/shared'
import type { Field } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TextCollation } from '#repositories/shared/text-collation'
import RowQueryService from '#services/row-query/row-query.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * Rows with the same value in the sorted field (or no order requested) came out
 * in whatever order the database wanted, and pagination repeated or skipped a row between
 * one page and the next.
 */

const builder = fromContainer<RowQueryService>(RowQueryService)

function field(slug: string): Field {
  return FieldFactory.makeField({ slug, type: FIELD_TYPE.TEXT_SHORT })
}

describe('row > order with a tie-breaker', () => {
  it('without a requested order, ascending `_id` applies (insertion order)', () => {
    expect(builder().order({}, [field('nome')])).toEqual({ _id: 1 })
  })

  it('the `_id` goes last, in the direction of the last field', () => {
    const order = builder().order({ 'order-nome': 'desc' }, [field('nome')])
    expect(Object.entries(order)).toEqual([
      ['nome', -1],
      ['_id', -1],
    ])
  })

  it('an explicit request by `_id` is not duplicated', () => {
    const order = builder().order({}, [field('nome')], {
      field: '_id',
      direction: 'desc',
    })
    expect(order).toEqual({ _id: -1 })
  })
})

describe('row > sort collation', () => {
  it('order by a user field compares numbers by value and case-insensitively', () => {
    expect(TextCollation.textSortCollation({ preco: 1, _id: 1 })).toEqual({
      locale: 'pt',
      numericOrdering: true,
      strength: 2,
    })
  })

  it('order only by date/id stays without collation, to use the index', () => {
    expect(
      TextCollation.textSortCollation({ createdAt: -1, _id: -1 }),
    ).toBeUndefined()
    expect(TextCollation.textSortCollation({ _id: 1 })).toBeUndefined()
  })
})
