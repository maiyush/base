import { describe, expect, it } from 'vitest'

import { normalizeFieldSlug, normalizeTypedSlug } from './field-slug'

/**
 * The table URL is derived from the name on screen with this rule (#6); it must
 * match the backend `SlugService.normalize` so that what the person sees is
 * what the server stores.
 */
describe('normalizeFieldSlug', () => {
  it('derives the URL from the name like the backend', () => {
    expect(normalizeFieldSlug('Pedidos de Compra')).toBe('pedidos-de-compra')
    expect(normalizeFieldSlug('  Ação  Única!! ')).toBe('acao-unica')
    expect(normalizeFieldSlug('a--b__c')).toBe('a-b-c')
  })

  it('cuts at 80 without a leftover hyphen', () => {
    const slug = normalizeFieldSlug('x'.repeat(79) + ' y')
    expect(slug.length).toBeLessThanOrEqual(80)
    expect(slug.endsWith('-')).toBe(false)
  })
})

describe('normalizeTypedSlug', () => {
  // Typing "meu-slug" key by key passed through "meu-", and stripping the
  // trailing hyphen there turned it into "meuslug" (table URL field).
  it('keeps one trailing hyphen while typing', () => {
    expect(normalizeTypedSlug('meu-')).toBe('meu-')
    expect(normalizeTypedSlug('meu -')).toBe('meu-')
    expect(normalizeTypedSlug('meu--')).toBe('meu-')
    expect(normalizeTypedSlug('meu-s')).toBe('meu-s')
  })

  it('normalizes the rest like normalizeFieldSlug', () => {
    expect(normalizeTypedSlug('-Ação Rápida')).toBe('acao-rapida')
    expect(normalizeTypedSlug('-')).toBe('')
  })
})
