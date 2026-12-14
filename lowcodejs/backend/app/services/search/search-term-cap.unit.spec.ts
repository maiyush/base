/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest'

import SearchService from '#services/search/search.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * `normalize` escapes the metacharacter (correct) and then swaps each vowel for
 * a class that matches the accented variants. The expansion is ~6x: a
 * 255-char term came out of here as kilobytes of NON-anchored regex, and Mongo runs it
 * against every document of the collection.
 *
 * The cut needs to come BEFORE the expansion; cutting afterwards does not avoid the cost.
 */

// The real graph, through the same production registry (`di-registry`).
const service = fromContainer<SearchService>(SearchService)

describe('search > term cap', () => {
  it('cuts the term at 100 characters before expanding', () => {
    const term = 'a'.repeat(255)

    // 100 `a` vowels become 100 `[aáàâãä]` classes (6 chars each).
    expect(service().normalize(term)).toBe('[aáàâãä]'.repeat(100))
  })

  it('does not let the long term exceed a few KB of regex', () => {
    const term = 'aeiou'.repeat(500)

    expect(service().normalize(term).length).toBeLessThan(1024)
  })

  it('continua escapando o metacaractere', () => {
    expect(service().normalize('.*+?')).toBe('\\.\\*\\+\\?')
  })

  it('does not touch a short term', () => {
    expect(service().normalize('joao')).toBe('j[oóòôõö][aáàâãä][oóòôõö]')
  })
})
