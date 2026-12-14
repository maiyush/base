import {
  BASE_MESSAGE_LOCALE,
  MESSAGE_LOCALES,
  type MessageLocale,
} from '@lowcodejs/shared'

import type ai_access from '../../resources/lang/pt-BR/ai_access.json'
import type chat from '../../resources/lang/pt-BR/chat.json'
import type common from '../../resources/lang/pt-BR/common.json'
import type ext_apps from '../../resources/lang/pt-BR/ext_apps.json'
import type ext_core from '../../resources/lang/pt-BR/ext_core.json'
import type ext_forms from '../../resources/lang/pt-BR/ext_forms.json'
import type extension from '../../resources/lang/pt-BR/extension.json'
import type field from '../../resources/lang/pt-BR/field.json'
import type http from '../../resources/lang/pt-BR/http.json'
import type logger from '../../resources/lang/pt-BR/logger.json'
import type mail from '../../resources/lang/pt-BR/mail.json'
import type menu from '../../resources/lang/pt-BR/menu.json'
import type notification from '../../resources/lang/pt-BR/notification.json'
import type relationship from '../../resources/lang/pt-BR/relationship.json'
import type row from '../../resources/lang/pt-BR/row.json'
import type setting from '../../resources/lang/pt-BR/setting.json'
import type storage from '../../resources/lang/pt-BR/storage.json'
import type table from '../../resources/lang/pt-BR/table.json'
import type user from '../../resources/lang/pt-BR/user.json'
import type user_group from '../../resources/lang/pt-BR/user_group.json'
import type user_metadata from '../../resources/lang/pt-BR/user_metadata.json'
import type workspace from '../../resources/lang/pt-BR/workspace.json'

/**
 * The API languages (`i18n.md` §1): `pt-BR` is the base, the fallback of every
 * detection. The list is the one from `@lowcodejs/shared`, the same as the Zod
 * rule messages; a new language goes into it and into the `resources/lang/`
 * folder, never into an `if`.
 */
export const LOCALES = MESSAGE_LOCALES

export type Locale = MessageLocale

export const BASE_LOCALE: Locale = BASE_MESSAGE_LOCALE

/**
 * The message files per module (`resources/lang/pt-BR/<module>.json`).
 * Only the type is imported: `MessageKey` comes from it, and a key that does not
 * exist in pt-BR does not compile. The text is read at boot by `I18nService`
 * (`backend-fastify.md` §12), and the meta-spec
 * (`i18n-messages.unit.spec.ts`) requires the same keys in the three languages.
 */
type Catalog = {
  ext_core: typeof ext_core
  ext_forms: typeof ext_forms
  ext_apps: typeof ext_apps
  notification: typeof notification
  logger: typeof logger
  mail: typeof mail
  chat: typeof chat
  extension: typeof extension
  relationship: typeof relationship
  user_group: typeof user_group
  user_metadata: typeof user_metadata
  menu: typeof menu
  storage: typeof storage
  setting: typeof setting
  ai_access: typeof ai_access
  workspace: typeof workspace
  user: typeof user
  table: typeof table
  field: typeof field
  row: typeof row
  common: typeof common
  http: typeof http
}

/** `<module>.<key>`, like `t('posts.not_found')` (`backend-fastify.md` §12). */
export type MessageKey = {
  [
    Module in keyof Catalog
  ]: `${Module}.${Extract<keyof Catalog[Module], string>}`
}[keyof Catalog]

/**
 * Value of `{name}` in the sentence. A number comes out formatted in the reader's
 * language (`1.500` in pt-BR, `1,500` in en); whoever needs the raw number, as the
 * old sentence wrote it, passes `String(n)`.
 */
export type MessageParams = Readonly<Record<string, string | number>>

/** The sentence with a variable: the key and the value of each `{name}`. */
export type ParamMessage = Readonly<{ key: MessageKey; params: MessageParams }>

/** The business message by key, with the sentence variables when there are any. */
export type Message = MessageKey | ParamMessage

/**
 * The translation of one language, as the use-case receives it from `I18nService`
 * and builds the `HTTPException` message: `t('posts.not_found')` (`backend-fastify.md`
 * §12).
 */
export type Translate = (message: Message) => string

/** Text that does not go through the catalog: a sentence already built elsewhere, passed on as it is. */
export class I18nText {
  /**
   * Text that is not born in the catalog and therefore has no translation: the
   * sentence a table script or a model's `validate` wrote. It comes out the same in
   * the three languages, through the `common.passthrough` key (`{text}`).
   */
  static readonly untranslated = (text: string): ParamMessage => {
    return { key: 'common.passthrough', params: { text } }
  }
}
