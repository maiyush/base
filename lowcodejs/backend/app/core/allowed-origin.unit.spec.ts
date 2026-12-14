import { describe, expect, it } from 'vitest'

import { Origins } from '#core/origin'

/**
 * The wildcard compared only the `hostname`. With `Access-Control-Allow-Credentials`
 * on, letting `http://` through hands the session cookie to whoever sits on the
 * connection path.
 */
describe('matchOrigin', () => {
  it('matches the subdomain over https', () => {
    expect(
      Origins.matchOrigin('https://app.exemplo.org', '*.exemplo.org'),
    ).toBe(true)
  })

  it('rejects the same subdomain over http', () => {
    expect(Origins.matchOrigin('http://app.exemplo.org', '*.exemplo.org')).toBe(
      false,
    )
  })

  it('accepts http when the pattern declares it', () => {
    expect(
      Origins.matchOrigin('http://app.interno.lan', 'http://*.interno.lan'),
    ).toBe(true)
  })

  it('rejects the neighbouring domain that ends the same', () => {
    expect(
      Origins.matchOrigin('https://evil-exemplo.org', '*.exemplo.org'),
    ).toBe(false)
  })

  it('rejects the bare domain, which is not a subdomain', () => {
    expect(Origins.matchOrigin('https://exemplo.org', '*.exemplo.org')).toBe(
      false,
    )
  })

  it('compares a literal by exact equality, with protocol and port', () => {
    expect(
      Origins.matchOrigin('https://exemplo.org', 'https://exemplo.org'),
    ).toBe(true)
    expect(
      Origins.matchOrigin('http://exemplo.org', 'https://exemplo.org'),
    ).toBe(false)
    expect(
      Origins.matchOrigin('https://exemplo.org:8443', 'https://exemplo.org'),
    ).toBe(false)
  })

  it('rejects a subdomain with an explicit port in the wildcard', () => {
    expect(
      Origins.matchOrigin('https://app.exemplo.org:8443', '*.exemplo.org'),
    ).toBe(false)
    expect(
      Origins.matchOrigin('http://app.localhost:5173', 'http://*.localhost'),
    ).toBe(false)
  })

  it('accepts the scheme default port, which the URL normalizes', () => {
    expect(
      Origins.matchOrigin('https://app.exemplo.org:443', '*.exemplo.org'),
    ).toBe(true)
  })

  it('accepts the origin with a port listed in full', () => {
    expect(
      Origins.matchOrigin(
        'http://app.localhost:5173',
        'http://app.localhost:5173',
      ),
    ).toBe(true)
  })

  it('rejects an origin that is not a URL', () => {
    expect(Origins.matchOrigin('null', '*.exemplo.org')).toBe(false)
  })
})
