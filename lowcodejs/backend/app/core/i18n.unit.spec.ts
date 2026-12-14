import { describe, expect, it } from 'vitest'

import { BASE_LOCALE, LOCALES } from '#core/i18n'

/** The list of `i18n.md` §1; the catalog itself is read by the `I18nService`. */
describe('locales', () => {
  it('keeps pt-BR as the base of the three languages', () => {
    expect(BASE_LOCALE).toBe('pt-BR')
    expect(LOCALES).toEqual(['pt-BR', 'es', 'en'])
  })
})
