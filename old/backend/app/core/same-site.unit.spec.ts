import { describe, expect, it } from 'vitest'

import { SameSite } from '#core/same-site'

/**
 * The `SameSite` policy of the session cookie (`backend.md` §4.10).
 *
 * Before this phase the rule was a fixed `sameSite: 'none'` in production: the cookie
 * travelled on every cross-site request, and the only CSRF barrier was the
 * kernel `Origin` check — which only reaches simple content-types and lets through
 * whoever does not send the header.
 */
describe('SameSite.resolve', () => {
  it('same host is `lax`', () => {
    expect(
      SameSite.resolve('https://app.exemplo.org', 'https://app.exemplo.org'),
    ).toBe('lax')
  })

  it('sibling subdomains are the same site', () => {
    // The normal deploy case: app and API under the same domain.
    expect(
      SameSite.resolve('https://app.exemplo.org', 'https://api.exemplo.org'),
    ).toBe('lax')
  })

  it('dominios diferentes exigem `none`', () => {
    expect(
      SameSite.resolve('https://app.exemplo.org', 'https://api.outra.com'),
    ).toBe('none')
  })

  it('a two-label host only matches itself', () => {
    // `exemplo.org` x `outro.org` cannot become "same site" just because they
    // share the TLD.
    expect(SameSite.resolve('https://exemplo.org', 'https://outro.org')).toBe(
      'none',
    )
  })

  it('an unreadable URL falls to the side that does not break the deploy', () => {
    expect(SameSite.resolve('nao-e-url', 'https://api.exemplo.org')).toBe(
      'none',
    )
  })
})
