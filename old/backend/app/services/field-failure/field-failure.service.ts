import { VALIDATION_TEXTS, VALUE_OBJECT_MESSAGES } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Locale, Message } from '#core/i18n'
import I18nService from '#services/i18n/i18n.service'

/** The `shared/` document rule (CPF, CNPJ, e-mail, phone). */
export type ValueObjectRule = keyof typeof VALUE_OBJECT_MESSAGES

/**
 * The failure of a dynamic field value, still without a language: the backend catalog
 * key, or the `shared/` document rule, which already has the sentence in the
 * three languages (`VALIDATION_TEXTS`, the same as Zod) and is not repeated here.
 */
export type FieldFailure = Message | { readonly rule: ValueObjectRule }

/**
 * Translates the failure into the writer language (`i18n.md` §3). The row
 * structural validator and the configurable rules return `FieldFailure`; whoever
 * builds the per-field `errors` calls `text` with `actor.locale`.
 */
@Service()
export default class FieldFailureService {
  constructor(private readonly i18n: I18nService) {}

  text(locale: Locale, failure: FieldFailure): string {
    if (this.i18n.isMessage(failure)) return this.i18n.t(locale, failure)
    const rules: Readonly<Partial<Record<string, string>>> =
      VALIDATION_TEXTS[locale].rules
    return rules[failure.rule] ?? VALUE_OBJECT_MESSAGES[failure.rule]
  }
}
