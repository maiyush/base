import { describe, expect, it } from 'vitest'

import { isSafeHref } from './validator.js'

/**
 * The `url` of an EXTERNAL menu becomes an `<a href>` in everyone's sidebar. Whoever has
 * `MANAGE_MENU` reaches the API without going through the form, so the client
 * rule is not a defense -- this one is.
 */
describe('isSafeHref', () => {
  it('accepts the legitimate navigation schemes', () => {
    expect(isSafeHref('https://exemplo.com/pagina')).toBe(true)
    expect(isSafeHref('http://exemplo.com')).toBe(true)
    expect(isSafeHref('mailto:alguem@exemplo.com')).toBe(true)
    // `tel:` is outside the house rule (`frontend.md` §8): only http, https and mailto.
    expect(isSafeHref('tel:+5511999999999')).toBe(false)
  })

  it('accepts a relative address, which has no scheme', () => {
    expect(isSafeHref('/tabelas')).toBe(true)
    expect(isSafeHref('./detalhe')).toBe(true)
    expect(isSafeHref('#secao')).toBe(true)
  })

  it('refuses a scheme that executes on click', () => {
    expect(isSafeHref('javascript:alert(1)')).toBe(false)
    expect(isSafeHref('JavaScript:alert(1)')).toBe(false)
    expect(isSafeHref('data:text/html,<script>alert(1)</script>')).toBe(false)
    expect(isSafeHref('vbscript:msgbox(1)')).toBe(false)
  })

  it('refuses the scheme hidden behind a control character', () => {
    // The browser ignores \t, \n and \r when resolving the URL: without the normalization
    // these three would click as `javascript:`.
    expect(isSafeHref('java\tscript:alert(1)')).toBe(false)
    expect(isSafeHref('java\nscript:alert(1)')).toBe(false)
    expect(isSafeHref(' javascript:alert(1)')).toBe(false)
  })
})
