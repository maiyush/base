import { describe, expect, it } from 'vitest'

import { settleInPool } from './bulk'

/**
 * Bulk table deletion fired one DELETE per table all at once;
 * each one drops a whole collection on the server.
 */

describe('settleInPool', () => {
  it('never exceeds the concurrency cap', async () => {
    let emVoo = 0
    let pico = 0

    await settleInPool([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      emVoo += 1
      pico = Math.max(pico, emVoo)
      await new Promise((resolve) => setTimeout(resolve, 5))
      emVoo -= 1
      return n
    })

    expect(pico).toBe(3)
  })

  it('one item failure does not interrupt the others, and the order is the items order', async () => {
    const results = await settleInPool(['a', 'b', 'c'], 2, (item) => {
      if (item === 'b') return Promise.reject(new Error('b falhou'))
      return Promise.resolve(item.toUpperCase())
    })

    expect(results.map((r) => r.status)).toEqual([
      'fulfilled',
      'rejected',
      'fulfilled',
    ])
    expect(results[2]).toEqual({ status: 'fulfilled', value: 'C' })
  })

  it('an empty list resolves empty', async () => {
    expect(await settleInPool([], 3, () => Promise.resolve(1))).toEqual([])
  })
})
