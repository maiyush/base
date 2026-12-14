import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { BASE_LOCALE, LOCALES } from '#core/i18n'

const LANG_DIR = join(process.cwd(), 'resources', 'lang')

function filesOf(locale: string): string[] {
  return readdirSync(join(LANG_DIR, locale))
    .filter((file) => file.endsWith('.json'))
    .sort()
}

function messagesOf(locale: string, file: string): Record<string, string> {
  const parsed: unknown = JSON.parse(
    readFileSync(join(LANG_DIR, locale, file), 'utf8'),
  )
  const messages: Record<string, string> = {}
  if (typeof parsed !== 'object' || parsed === null) return messages
  for (const [key, text] of Object.entries(parsed)) {
    if (typeof text === 'string') messages[key] = text
  }
  return messages
}

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? '').sort()
}

/**
 * The meta-spec of `resources/lang/` (`i18n.md` §4): every key in the three
 * languages, with the same variables, and the house rules of §5 on the text.
 */
describe('resources/lang', () => {
  const base = filesOf(BASE_LOCALE)

  it.each(LOCALES)('%s has the same module files as pt-BR', (locale) => {
    expect(filesOf(locale)).toEqual(base)
  })

  for (const file of base) {
    const reference = messagesOf(BASE_LOCALE, file)

    it.each(LOCALES)(`${file}: %s has the keys of pt-BR, no more`, (locale) => {
      expect(Object.keys(messagesOf(locale, file)).sort()).toEqual(
        Object.keys(reference).sort(),
      )
    })

    it.each(LOCALES)(`${file}: %s keeps the variables of pt-BR`, (locale) => {
      const messages = messagesOf(locale, file)
      for (const [key, text] of Object.entries(reference)) {
        expect(placeholders(messages[key] ?? ''), key).toEqual(
          placeholders(text),
        )
      }
    })

    it.each(LOCALES)(
      `${file}: %s has no empty text, dash or three dots`,
      (locale) => {
        for (const [key, text] of Object.entries(messagesOf(locale, file))) {
          expect(text.trim(), key).not.toBe('')
          expect(text, key).not.toMatch(/[—–]|\.\.\./)
        }
      },
    )

    it(`${file}: keys are snake_case`, () => {
      for (const key of Object.keys(reference)) {
        expect(key).toMatch(/^[a-z][a-z0-9_]*$/)
      }
    })
  }
})
