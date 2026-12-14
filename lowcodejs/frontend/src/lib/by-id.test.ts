import { describe, expect, it } from 'vitest'

import { mergeById, queryResultsById, replaceById } from './by-id'

const a = { _id: 'a', name: 'A' }
const b = { _id: 'b', name: 'B' }

describe('by-id helpers', () => {
  it('mergeById copies the cache and puts the new items on top', () => {
    const cache = new Map([['a', a]])
    const next = mergeById(cache, [{ _id: 'a', name: 'A2' }, b])
    expect([...next.values()]).toEqual([{ _id: 'a', name: 'A2' }, b])
    expect(cache.get('a')).toBe(a)
  })

  it('replaceById swaps only the item with the same _id', () => {
    expect(replaceById([a, b], { _id: 'b', name: 'B2' })).toEqual([
      a,
      { _id: 'b', name: 'B2' },
    ])
  })

  it('queryResultsById keeps the results that arrived and drops the failed ones', () => {
    expect([
      ...queryResultsById([{ data: a }, {}, { data: b }]).keys(),
    ]).toEqual(['a', 'b'])
  })
})
