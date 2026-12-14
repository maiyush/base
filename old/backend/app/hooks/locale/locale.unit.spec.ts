import type { FastifyInstance } from 'fastify'
import { describe, expect, it } from 'vitest'

import { BASE_LOCALE, type Locale } from '#core/i18n'
import LocaleHookService from '#hooks/locale/locale.service'
import { fromContainer } from '#tests/di-fixtures'
import { inRequest } from '#tests/fastify-fixtures'

const hook = fromContainer<LocaleHookService>(LocaleHookService)

/** The request is shaped like the kernel's: `locale` declared before any hook. */
async function decorate(app: FastifyInstance): Promise<void> {
  app.decorateRequest('locale', BASE_LOCALE)
}

async function localeOf(header?: string): Promise<Locale | null> {
  let locale: Locale | null = null
  const headers: Record<string, string> = {}
  if (header !== undefined) headers['accept-language'] = header

  await inRequest(
    { headers },
    (request) => {
      hook().handle(request)
      locale = request.locale
    },
    decorate,
  )
  return locale
}

/**
 * The `onRequest` hook picks the language of the request from
 * `Accept-Language`, with pt-BR as the fallback (`i18n.md` §3), so the error
 * envelope and the use-case read it from `request.locale`.
 */
describe('locale hook', () => {
  it.each([
    ['pt-BR', 'pt-BR'],
    ['es', 'es'],
    ['en-US,en;q=0.9', 'en'],
    ['fr-FR', 'pt-BR'],
  ])('Accept-Language %s sets %s', async (header, locale) => {
    expect(await localeOf(header)).toBe(locale)
  })

  it('no header keeps pt-BR', async () => {
    expect(await localeOf()).toBe('pt-BR')
  })
})
