import { readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'

import { Service } from 'fastify-decorators'

import {
  BASE_LOCALE,
  LOCALES,
  type Locale,
  type Message,
  type MessageKey,
  type MessageParams,
  type Translate,
} from '#core/i18n'

const LANG_DIR = join(process.cwd(), 'resources', 'lang')

const PLACEHOLDER = /\{(\w+)\}/g

/** `pt` alone, or `pt-PT`, reads pt-BR: it is the only Portuguese of the API. */
const LOCALE_BY_LANGUAGE: Readonly<Record<string, Locale>> = {
  pt: 'pt-BR',
  es: 'es',
  en: 'en',
}

type Preference = { readonly locale: Locale; readonly weight: number }

/**
 * The backend i18n (`i18n.md` §3): a concrete `@Service()`, no contract,
 * because it does no I/O at runtime (`backend-fastify.md` §12). The sentences live
 * in `resources/lang/{pt-BR,es,en}/<modulo>.json` and are read here, at boot;
 * the key type is in `#core/i18n`. Whoever builds the message is the
 * use-case, with this service `t`; the error envelope only passes it on.
 */
@Service()
export default class I18nService {
  /**
   * The sentences of each language, `<modulo>.<chave>` -> text. Read once, on
   * construction: they are a few KB, and a missing sentence brings down the boot instead of becoming
   * an empty response in production.
   */
  private readonly catalogs = new Map<Locale, ReadonlyMap<string, string>>(
    LOCALES.map((locale) => [locale, I18nService.readCatalog(locale)]),
  )

  private static readCatalog(locale: Locale): ReadonlyMap<string, string> {
    const dir = join(LANG_DIR, locale)
    const messages = new Map<string, string>()

    for (const file of readdirSync(dir).filter((name) =>
      name.endsWith('.json'),
    )) {
      const module = basename(file, '.json')
      const parsed: unknown = JSON.parse(readFileSync(join(dir, file), 'utf8'))
      if (typeof parsed !== 'object' || parsed === null) {
        throw new Error(`[i18n] ${locale}/${file} nao e um objeto JSON`)
      }

      for (const [key, text] of Object.entries(parsed)) {
        if (typeof text !== 'string') {
          throw new Error(`[i18n] ${locale}/${file}#${key} nao e texto`)
        }
        messages.set(`${module}.${key}`, text)
      }
    }

    return messages
  }

  /**
   * The string is a catalog key: for whoever reads the key outside the type, like the
   * OpenAPI generator, which finds the literal written in the call.
   */
  isMessageKey(value: string): value is MessageKey {
    return this.catalogs.get(BASE_LOCALE)?.has(value) === true
  }

  /**
   * The `Accept-Language` language (list with `q` weight), restricted to the three of the
   * API, with pt-BR when none matches.
   */
  resolve(acceptLanguage: string | undefined): Locale {
    if (!acceptLanguage) return BASE_LOCALE

    const preferences = acceptLanguage
      .split(',')
      .flatMap((range) => this.preference(range))
      .filter((preference) => preference.weight > 0)

    // `sort` is stable: between equal weights the header order wins.
    const [best] = preferences.sort((a, b) => b.weight - a.weight)
    if (!best) return BASE_LOCALE
    return best.locale
  }

  /** The catalog message (key or key with variables), and not another failure. */
  isMessage<T extends object>(value: Message | T): value is Message {
    return typeof value === 'string' || 'key' in value
  }

  /** The message sentence in the given language, with the variables filled in. */
  t(locale: Locale, message: Message): string {
    let key = ''
    let params: MessageParams = {}
    if (typeof message === 'string') key = message
    if (typeof message !== 'string') {
      key = message.key
      params = message.params
    }

    // The typed key always exists in pt-BR; the meta-spec enforces es and en.
    const text = this.textOf(locale, key)
    if (text === undefined) return key
    return this.render(locale, text, params)
  }

  /** The sentence of the language, or the pt-BR one when the language does not have it yet. */
  private textOf(locale: Locale, key: string): string | undefined {
    const text = this.catalogs.get(locale)?.get(key)
    if (text !== undefined) return text
    return this.catalogs.get(BASE_LOCALE)?.get(key)
  }

  /**
   * A number comes out formatted in the reader language (`1.500` in pt-BR, `1,500` in
   * en); whoever needs the raw number passes `String(n)`.
   */
  private render(locale: Locale, text: string, params: MessageParams): string {
    return text.replace(PLACEHOLDER, (placeholder, name: string) => {
      if (!(name in params)) return placeholder
      const value = params[name]
      if (typeof value === 'number') {
        return new Intl.NumberFormat(locale).format(value)
      }
      return String(value)
    })
  }

  /**
   * The translation of a language, for the use-case to build the message by key:
   * `const t = this.i18n.translator(payload.actor.locale)` and
   * `HTTPException.NotFound(t('menu.not_found'), 'MENU_NOT_FOUND')`. The
   * `code` never goes through here.
   */
  translator(locale: Locale): Translate {
    return (message) => this.t(locale, message)
  }

  /** `en-US;q=0.8` -> `{ en, 0.8 }`; a language range outside the list, nothing. */
  private preference(range: string): Preference[] {
    const [tag = '', ...parameters] = range.trim().split(';')
    const normalized = tag.trim().toLowerCase()

    const exact = LOCALES.find((locale) => locale.toLowerCase() === normalized)
    const [language = ''] = normalized.split('-')
    const locale = exact ?? LOCALE_BY_LANGUAGE[language]
    if (!locale) return []

    let weight = 1
    for (const parameter of parameters) {
      const [name, value] = parameter.trim().split('=')
      if (name === 'q' && value !== undefined) weight = Number(value)
    }
    if (Number.isNaN(weight)) return []

    return [{ locale, weight }]
  }
}
