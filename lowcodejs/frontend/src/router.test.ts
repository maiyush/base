import { describe, expect, it } from 'vitest'

import {
  deLocalizeUrl,
  extractLocaleFromRequest,
  localizeUrl,
} from '#/paraglide/runtime.js'

/**
 * The contract the router `rewrite` relies on: pt-BR has no prefix, so every
 * address that existed before the other languages keeps its meaning and its
 * shape, and only `/es/` and `/en/` name another language.
 *
 * The locale is read the way `paraglideMiddleware` reads it in `server.ts`
 * (`extractLocaleFromRequest`): with `isServer` compiled in, the `url`
 * strategy of `getLocaleForUrl` only runs in the browser, and the unit test
 * runs as the server.
 */
describe('locale in the URL', () => {
  const existing = 'https://app.example.com/tables/tasks/row?_id=r1'

  it('reads an unprefixed address as pt-BR and leaves it untouched', () => {
    expect(extractLocaleFromRequest(new Request(existing))).toBe('pt-BR')
    expect(deLocalizeUrl(existing).href).toBe(existing)
    expect(localizeUrl(existing, { locale: 'pt-BR' }).href).toBe(existing)
  })

  it('reads the prefix of the other locales and strips it for the router', () => {
    const spanish = 'https://app.example.com/es/tables/tasks/row?_id=r1'
    expect(extractLocaleFromRequest(new Request(spanish))).toBe('es')
    expect(deLocalizeUrl(spanish).href).toBe(existing)
    expect(localizeUrl(existing, { locale: 'en' }).href).toBe(
      'https://app.example.com/en/tables/tasks/row?_id=r1',
    )
  })
})
