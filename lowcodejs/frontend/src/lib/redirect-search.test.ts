import { describe, expect, it } from 'vitest'

import { validateRedirectSearch } from './redirect-search'

describe('validateRedirectSearch', () => {
  it('accepts a same-origin path', () => {
    expect(validateRedirectSearch({ redirect: '/menus?page=2' })).toEqual({
      redirect: '/menus?page=2',
    })
  })

  it('rejects an external target and falls back to home', () => {
    for (const redirect of [
      '//evil.tld',
      '/\\evil.tld',
      'https://evil.tld',
      'javascript:alert(1)',
      '/\t/evil.tld',
    ]) {
      expect(validateRedirectSearch({ redirect })).toEqual({})
    }
    expect(validateRedirectSearch({})).toEqual({})
    expect(validateRedirectSearch({ redirect: 42 })).toEqual({})
  })
})
