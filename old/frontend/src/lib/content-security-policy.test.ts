import { describe, expect, it } from 'vitest'

import {
  contentSecurityHeadersFor,
  createCspNonce,
  cspNonceOf,
  withContentSecurityHeaders,
} from './content-security-policy'

const API = 'https://api.example.org'

describe('content security policy', () => {
  describe('with the Google Drive integration on', () => {
    const headers = contentSecurityHeadersFor({
      pathname: '/settings',
      nonce: 'abc',
      enforce: true,
      apiBaseUrl: API,
      storageOrigins: [],
      googleDrive: true,
    })

    it('lets the Google scripts into the enforced script-src and sign-in into connect-src', () => {
      const enforced = headers['Content-Security-Policy']

      expect(enforced).toContain(
        "script-src 'self' 'nonce-abc' 'unsafe-eval' https://accounts.google.com https://apis.google.com https://www.gstatic.com;",
      )
      expect(enforced).toMatch(
        /connect-src 'self' https:\/\/api\.example\.org wss:\/\/api\.example\.org https:\/\/accounts\.google\.com$/,
      )
    })

    it('reports the same hosts, plus the Picker frame', () => {
      const report = headers['Content-Security-Policy-Report-Only']

      expect(report).toContain(
        "script-src 'self' 'nonce-abc' https://accounts.google.com https://apis.google.com https://www.gstatic.com",
      )
      expect(report).toContain(
        "frame-src 'self' https://accounts.google.com https://docs.google.com https://content.googleapis.com",
      )
    })
  })

  it('creates a fresh 128-bit base64 nonce per call', () => {
    const first = createCspNonce()
    const second = createCspNonce()

    expect(first).toMatch(/^[A-Za-z0-9+/]{22}==$/)
    expect(second).not.toBe(first)
  })

  it('enforces script-src, object-src, base-uri, img-src and connect-src after frame-ancestors, without storage', () => {
    const headers = contentSecurityHeadersFor({
      pathname: '/settings',
      nonce: 'abc',
      enforce: true,
      apiBaseUrl: API,
      storageOrigins: [],
      googleDrive: false,
    })

    expect(headers['Content-Security-Policy']).toBe(
      [
        "frame-ancestors 'none'",
        "object-src 'none'",
        "base-uri 'self'",
        "script-src 'self' 'nonce-abc' 'unsafe-eval'",
        `img-src 'self' data: blob: ${API}`,
        `connect-src 'self' ${API} wss://api.example.org`,
      ].join('; '),
    )
    expect(headers['X-Frame-Options']).toBe('DENY')
  })

  it('lets the configured storage origins into img-src and connect-src, nothing else', () => {
    const headers = contentSecurityHeadersFor({
      pathname: '/settings',
      nonce: 'abc',
      enforce: true,
      apiBaseUrl: API,
      storageOrigins: ['https://bucket.r2.example', 'https://s3.example'],
      googleDrive: false,
    })

    const enforced = headers['Content-Security-Policy']
    expect(enforced).toContain(
      `img-src 'self' data: blob: ${API} https://bucket.r2.example https://s3.example;`,
    )
    expect(enforced).toMatch(
      new RegExp(
        `connect-src 'self' ${API} wss://api\\.example\\.org https://bucket\\.r2\\.example https://s3\\.example$`,
      ),
    )
  })

  it('keeps the embeddable table page framable by any site, with the script policy enforced', () => {
    const headers = contentSecurityHeadersFor({
      pathname: '/w/acme/tables/clientes',
      nonce: 'abc',
      enforce: true,
      apiBaseUrl: API,
      storageOrigins: [],
      googleDrive: false,
    })

    expect(headers['Content-Security-Policy']).toMatch(/^frame-ancestors \*; /)
    expect(headers['Content-Security-Policy']).toContain("'nonce-abc'")
    expect(headers['X-Frame-Options']).toBeUndefined()
  })

  it('reports the rest of the policy, without img-src and connect-src (enforced now)', () => {
    const headers = contentSecurityHeadersFor({
      pathname: '/settings',
      nonce: 'abc',
      enforce: true,
      apiBaseUrl: API,
      storageOrigins: ['https://bucket.r2.example'],
      googleDrive: false,
    })

    expect(headers['Content-Security-Policy-Report-Only']).toBe(
      [
        "default-src 'self'",
        "base-uri 'self'",
        "object-src 'none'",
        "form-action 'self'",
        "script-src 'self' 'nonce-abc'",
        `style-src 'self' 'unsafe-inline' ${API}`,
        `font-src 'self' data: ${API}`,
      ].join('; '),
    )
  })

  it('enforces only frame-ancestors outside production', () => {
    const headers = contentSecurityHeadersFor({
      pathname: '/settings',
      nonce: 'abc',
      enforce: false,
      apiBaseUrl: API,
      storageOrigins: ['https://bucket.r2.example'],
      googleDrive: false,
    })

    expect(headers['Content-Security-Policy']).toBe("frame-ancestors 'none'")
  })

  it('sets the headers on a copy, even of a response with immutable headers', () => {
    const redirect = Response.redirect('https://app.example.org/login', 307)

    const secured = withContentSecurityHeaders(redirect, {
      pathname: '/settings',
      nonce: 'abc',
      enforce: true,
      apiBaseUrl: API,
      storageOrigins: [],
      googleDrive: false,
    })

    expect(secured.status).toBe(307)
    expect(secured.headers.get('Location')).toBe(
      'https://app.example.org/login',
    )
    expect(secured.headers.get('Content-Security-Policy')).toContain(
      "'nonce-abc'",
    )
  })

  it('does not mention Google at all while the integration is off', () => {
    const headers = contentSecurityHeadersFor({
      pathname: '/settings',
      nonce: 'abc',
      enforce: true,
      apiBaseUrl: API,
      storageOrigins: [],
      googleDrive: false,
    })

    expect(JSON.stringify(headers)).not.toContain('google')
  })

  it('reads the nonce from the Start context, and nothing from anything else', () => {
    expect(cspNonceOf({ cspNonce: 'abc', other: 1 })).toBe('abc')
    expect(cspNonceOf(undefined)).toBeUndefined()
    expect(cspNonceOf({ cspNonce: 1 })).toBeUndefined()
    expect(cspNonceOf({})).toBeUndefined()
  })
})
