import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

/**
 * What is house-only about the message text (_standards/i18n.md §4 and
 * §5): no value with an em dash or with `...`. A missing, empty or
 * unused key is left to `inlang check`.
 */
const LOCALES = ['pt-BR', 'es', 'en'] as const

/** All strings of a message, including those of each variant. */
function textsOf(value: unknown): Array<string> {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(textsOf)
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).flatMap(textsOf)
  }
  return []
}

describe.each(LOCALES)('messages/%s.json', (locale) => {
  const file = new URL(`../../messages/${locale}.json`, import.meta.url)
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
  const texts = textsOf(parsed)

  it('does not use em dashes', () => {
    expect(texts.filter((text) => /[—–]/.test(text))).toEqual([])
  })

  it('uses the typographic ellipsis, never three dots', () => {
    expect(texts.filter((text) => text.includes('...'))).toEqual([])
  })
})
