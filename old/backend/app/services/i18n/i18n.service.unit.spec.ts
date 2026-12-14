import { describe, expect, it } from 'vitest'

import { I18nFake } from '#services/i18n/i18n.fake'
import I18nService from '#services/i18n/i18n.service'
import { fromContainer } from '#tests/di-fixtures'

const i18n = fromContainer<I18nService>(I18nService)

/**
 * The language of a request comes from `Accept-Language`, restricted to the
 * three of `i18n.md` §1, with pt-BR when nothing matches.
 */
describe('I18nService.resolve', () => {
  it.each([
    ['pt-BR', 'pt-BR'],
    ['es', 'es'],
    ['en', 'en'],
    ['EN', 'en'],
    ['en-US,en;q=0.9', 'en'],
    ['es-AR', 'es'],
    ['pt', 'pt-BR'],
    ['pt-PT', 'pt-BR'],
  ])('%s answers %s', (header, locale) => {
    expect(i18n().resolve(header)).toBe(locale)
  })

  it('an unknown language falls back to pt-BR', () => {
    expect(i18n().resolve('fr-FR')).toBe('pt-BR')
    expect(i18n().resolve('*')).toBe('pt-BR')
    expect(i18n().resolve('')).toBe('pt-BR')
    expect(i18n().resolve(undefined)).toBe('pt-BR')
  })

  it('follows the q weight, not the order of the header', () => {
    expect(i18n().resolve('fr;q=1, en;q=0.4, es;q=0.8')).toBe('es')
  })

  it('skips the unknown ones before picking', () => {
    expect(i18n().resolve('de-DE, fr;q=0.9, en;q=0.5')).toBe('en')
  })

  it('ignores a language refused with q=0', () => {
    expect(i18n().resolve('en;q=0, es;q=0.1')).toBe('es')
  })
})

describe('I18nService.t', () => {
  it('answers the sentence of the key in the language given', () => {
    expect(i18n().t('es', 'http.route_not_found')).toBe('Ruta no encontrada')
  })

  it('answers the sentence of the key in each language', () => {
    expect(i18n().t('pt-BR', 'http.route_not_found')).toBe(
      'Rota não encontrada',
    )
    expect(i18n().t('en', 'http.route_not_found')).toBe('Route not found')
  })

  it('fills the named placeholders, a number in the language of the reader', () => {
    expect(
      i18n().t('pt-BR', { key: 'http.invalid_id', params: { value: 'abc' } }),
    ).toBe('Identificador inválido: abc')
    expect(
      i18n().t('pt-BR', { key: 'http.invalid_id', params: { value: 1500000 } }),
    ).toBe('Identificador inválido: 1.500.000')
    expect(
      i18n().t('en', { key: 'http.invalid_id', params: { value: 1500000 } }),
    ).toBe('Invalid identifier: 1,500,000')
  })

  it('knows the keys of the catalog', () => {
    expect(i18n().isMessageKey('http.route_not_found')).toBe(true)
    expect(i18n().isMessageKey('http.nope')).toBe(false)
  })

  it('the translator of a language is the t of that language', () => {
    const t = i18n().translator('en')

    expect(t('http.route_not_found')).toBe(
      i18n().t('en', 'http.route_not_found'),
    )
  })

  it('the fake answers the key, for a spec that asserts the choice', () => {
    const fake = new I18nFake()

    expect(fake.t('es', 'http.route_not_found')).toBe('http.route_not_found')
    expect(
      fake.t('en', { key: 'http.invalid_id', params: { value: 'x' } }),
    ).toBe('http.invalid_id')
  })
})
