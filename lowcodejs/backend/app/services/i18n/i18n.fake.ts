import type { Locale, Message } from '#core/i18n'

import I18nService from './i18n.service'

/**
 * The real i18n that returns the **key** instead of the sentence, so the unit spec
 * can check which message the use-case chose without depending on the text, which changes
 * with translation. The language resolution is still the real one.
 */
export class I18nFake extends I18nService {
  override t(_locale: Locale, message: Message): string {
    if (typeof message === 'string') return message
    return message.key
  }
}
