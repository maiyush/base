/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest'

import { parseSourceFilter } from '#extensions/core/tools/installation-import/_shared.source'

/**
 * The plan filter is JSON written by the operator and goes straight to the SOURCE
 * driver. `$where` runs JavaScript on the source server; `$expr` and `$function`
 * reach the same place. None of that is "filter by field".
 */

describe('installation-import > parseSourceFilter', () => {
  it.each(['$where', '$expr', '$function', '$accumulator'])(
    'removes the top-level key %s',
    (operator) => {
      const filter = JSON.stringify({
        [operator]: 'return true',
        status: 'ativo',
      })

      expect(parseSourceFilter(filter)).toEqual({ status: 'ativo' })
    },
  )

  it('preserves the nested operator, which is a per-field predicate', () => {
    const filter = JSON.stringify({ status: { $ne: null } })

    expect(parseSourceFilter(filter)).toEqual({ status: { $ne: null } })
  })

  it('returns no filter for invalid, array or empty JSON', () => {
    expect(parseSourceFilter('{nao e json')).toEqual({})
    expect(parseSourceFilter('[1,2,3]')).toEqual({})
    expect(parseSourceFilter('42')).toEqual({})
    expect(parseSourceFilter(null)).toEqual({})
  })
})
