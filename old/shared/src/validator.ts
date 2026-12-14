import { z } from 'zod'

import { PERMISSION_TARGET } from './enums/auth.js'
import { LOCALES } from './enums/locale.js'
import { SORT_DIRECTION } from './enums/sort-direction.js'
import { STORAGE_LOCATIONS } from './enums/storage-location.js'
import type { RowPayload, RowPayloadValue } from './records/row.js'
import { FIELD_LABELS_EN, RULE_MESSAGES_EN } from './validator.en.js'
import { FIELD_LABELS_ES, RULE_MESSAGES_ES } from './validator.es.js'
import { FIELD_LABELS } from './validator.pt-br.js'
import { Cnpj } from './value-objects/cnpj.js'
import { Cpf } from './value-objects/cpf.js'
import { Email } from './value-objects/email.js'
import { Phone } from './value-objects/phone.js'
import { Slug } from './value-objects/slug.js'

/**
 * The configured Zod, the rule messages and the rules backend and frontend use
 * the same way (_standards/architecture.md §9, DECISIONS.md #241). Both apps
 * import `z` from here, and never from `zod`.
 *
 * The messages in pt-BR, in a single place. Zod takes an `error` per `parse`
 * (_doc-lib/zod.md#error-customization): `validationError(locale)` builds it
 * from the two maps below, so the language is the requester's and not a
 * process-wide setting (`z.config` is global). The lookup goes from the most
 * specific to the most generic -- `field.rule`, then `*.field.rule`, then
 * `rule` -- so the generic rule covers the common case and only what stands
 * out gets its own line.
 *
 * The two maps are exported because the introspection tests of both apps walk
 * them: a new field without a label, or a label left over from a renamed field,
 * is born red instead of becoming a QA report. The frontend overrides only the
 * labels the screen says differently (`frontend/src/lib/validator-messages.ts`).
 */

/**
 * A message per rule, and per `field.rule` when the generic text does not fit.
 *
 * `{{ field }}` only shows up where the sentence starts with a verb, because the labels
 * carry an article ("o preco"). A rule whose text would start with the field omits
 * `{{ field }}`: the error shows up under the already labeled input anyway.
 */
export const RULE_MESSAGES = {
  // ── Genericas ────────────────────────────────────────────────────────
  required: 'Informe {{ field }}',
  string: 'Informe {{ field }}',
  number: 'Informe um número válido',
  boolean: 'Informe verdadeiro ou falso',
  array: 'Informe uma lista',
  object: 'Informe um objeto',
  enum: 'Selecione {{ field }}',
  literal: 'Valor inválido',
  // The union branch is chosen by predicate: none matched.
  union: 'Formato não reconhecido para {{ field }}',
  unionOfTypes: 'Formato não reconhecido para {{ field }}',
  record: 'Informe um objeto',
  accepted: 'É preciso aceitar {{ field }}',

  // ── Text format ──────────────────────────────────────────────────────
  email: 'Digite um email válido',
  url: 'Informe uma URL válida',
  uuid: 'Selecione uma opção válida',
  regex: 'Formato inválido',
  alpha: 'Use apenas letras',
  alphaNumeric: 'Use apenas letras e números',
  in: 'Selecione uma opção válida',
  notIn: 'Valor não permitido',

  // ── Tamanho ──────────────────────────────────────────────────────────
  minLength: 'Informe ao menos {{ min }} caracteres',
  maxLength: 'Informe no máximo {{ max }} caracteres',
  fixedLength: 'Informe {{ size }} caracteres',
  notEmpty: 'Informe {{ field }}',
  distinct: 'Há itens repetidos',

  // ── Numero ───────────────────────────────────────────────────────────
  min: 'Informe um valor maior ou igual a {{ min }}',
  max: 'Informe um valor menor ou igual a {{ max }}',
  range: 'Informe um valor entre {{ min }} e {{ max }}',
  positive: 'Informe um valor maior que zero',
  negative: 'Informe um valor menor que zero',
  withoutDecimals: 'Informe um número inteiro',
  decimal: 'Informe um número válido',

  // ── Data ─────────────────────────────────────────────────────────────
  date: 'Informe uma data válida',
  after: 'Informe uma data posterior a {{ expectedAt }}',
  before: 'Informe uma data anterior a {{ expectedAt }}',
  afterField: 'Informe uma data posterior a {{ otherField }}',
  beforeField: 'Informe uma data anterior a {{ otherField }}',

  // ── Arquivo ──────────────────────────────────────────────────────────
  'file.size': 'O arquivo deve ter no máximo {{ size }}',
  'file.extname': 'Formato não aceito. Use {{ extnames }}',

  // ── Identifiers ──────────────────────────────────────────────────────
  // `objectId()` and `slug()` check the format through a regex; the generic rule
  // would only say "Formato inválido", which does not help whoever is looking at the screen.
  'slug.regex': 'Use apenas letras minúsculas, números e hífens',
  'slugs.regex': 'Use apenas letras minúsculas, números e hífens',
  '_id.regex': 'ID inválido',
  'id.regex': 'ID inválido',
  'key.regex': 'A chave deve ser um slug: letras minúsculas, números e hífens',
  'responseFields.array.minLength': 'Informe ao menos um campo de resposta',

  // ── Password ─────────────────────────────────────────────────────────
  // The four strength requirements live in a single regex (`PASSWORD_REGEX`), so
  // the message lists the four character classes.
  'password.regex':
    'A senha deve conter ao menos: 1 maiúscula, 1 minúscula, 1 número e 1 especial',
  'password.minLength': 'A senha deve ter no mínimo {{ min }} caracteres',
  'newPassword.regex':
    'A nova senha deve conter ao menos: 1 maiúscula, 1 minúscula, 1 número e 1 especial',
  'newPassword.minLength':
    'A nova senha deve ter no mínimo {{ min }} caracteres',
  'confirm.confirmed': 'As senhas não são iguais',
  'confirmPassword.confirmed': 'As senhas não conferem',
  'passwordConfirmation.confirmed': 'As senhas não são iguais',

  // ── Conditionally required fields ────────────────────────────────────
  // `requiredWhen` reports the `required` rule on the missing field, so the
  // generic message would only say "Informe a URL". Here it says why.
  requiredWith: 'Informe {{ field }}',
  // The update's optional field came as `null` (or `''`, which
  // `convertEmptyStringsToNull` turns into `null`): clearing is not omitting.
  notNull: 'Informe {{ field }}',
  'url.required': 'Informe a URL do link externo',
  'html.required': 'Informe o conteúdo HTML da página',
  'extension.required': 'Selecione um módulo de extensão',

  // ── Listagem ─────────────────────────────────────────────────────────
  'page.min': 'A página deve ser maior que zero',
  'page.withoutDecimals': 'A página deve ser um número inteiro',
  'perPage.min': 'O limite por página deve ser maior que zero',
  'perPage.max': 'O limite por página deve ser no máximo {{ max }}',
  'perPage.withoutDecimals': 'O limite por página deve ser um número inteiro',

  // ── Lists ────────────────────────────────────────────────────────────
  // Zod uses its own key for the array rules (`array.minLength`), and
  // that is why the list size message does not talk about characters.
  // No noun after the number: "ao menos 2 item" is what comes out of a
  // text that only works for the singular, and the plural of what gets selected changes
  // from field to field.
  'array.minLength': 'Selecione ao menos {{ min }}',
  'array.maxLength': 'Selecione no máximo {{ max }}',
  'array.notEmpty': 'Selecione ao menos um item',
  'array.distinct': 'Há itens repetidos',

  'ids.array.minLength': 'Selecione pelo menos um item',
  'groups.array.minLength': 'Selecione ao menos um grupo',
  'permissions.array.minLength': 'Pelo menos uma permissão é obrigatória',
  'parts.array.minLength': 'Informe ao menos uma parte',
  'items.array.minLength': 'Informe ao menos um item',
} as const

/**
 * What only the form validates: a field that never travels as a field to the API
 * (the editor's image dialog, the logo file before the upload) or a
 * rule message only the screen has. Separate from the API maps so each app's
 * introspection test enforces only the labels of its own
 * validators; the provider reads both.
 */
export const FORM_RULE_MESSAGES = {
  'src.regex':
    'Informe uma URL (https://...), um caminho do sistema (/...) ou uma data URL',
  'url.requiredForMenuType': 'Informe a URL do link externo',
  'html.requiredForMenuType': 'Informe o conteúdo HTML da página',
} as const

export const FORM_FIELD_LABELS = {
  groupMatrix: 'a matriz de grupos',
  fieldVisibility: 'a visibilidade por campo',
  creatorBypass: 'o acesso do criador',
  dateWindow: 'a janela temporal',
  slidingDays: 'o número de dias',
  fixedFrom: 'o início do intervalo',
  fixedTo: 'o fim do intervalo',
  validFromSlug: 'o campo de início',
  validUntilSlug: 'o campo de fim',
  'columns.options': 'as opções da coluna',
  'columns.options.values': 'os valores da opção',
  'columns.relation.mode': 'o modo do relacionamento',
  'columns.relation.targetTableId': 'a lista de destino',
  logoFile: 'a imagem do logo',
  logoSmallFile: 'a imagem do logo pequeno',
  logoLargeFile: 'a imagem do logo grande',
  logoSmallDarkFile: 'a imagem do logo pequeno escuro',
  logoLargeDarkFile: 'a imagem do logo grande escuro',
  loginBackgroundFile: 'a imagem de fundo do login',
  iconFile: 'a imagem do ícone',
  privacy: 'a privacidade',
  'relationship.tableSlug': 'a tabela do relacionamento',
  'relationship.sourceVisible': 'a visibilidade deste lado',
  'relationship.mirrorVisible': 'a visibilidade do lado espelho',
  'relationship.mirrorMultiple': 'a múltipla escolha do lado espelho',
  'relationship.mirrorLabel': 'o rótulo do lado espelho',
  src: 'o endereço da imagem',
  alt: 'o texto alternativo',
  width: 'a largura',
  height: 'a altura',
  border: 'a borda',
  hspace: 'o espaçamento horizontal',
  vspace: 'o espaçamento vertical',
  align: 'o alinhamento',
  href: 'o endereço do link',
  class: 'as classes CSS',
} as const
/**
 * The custom rules (a `refine` with `params.rule` in this file and in the validators) that
 * report a fixed sentence in pt-BR: another language's provider finds them by name.
 */
type CustomRule =
  | 'cpfMask'
  | 'cpfCheckDigit'
  | 'cnpjMask'
  | 'cnpjCheckDigit'
  | 'emailFormat'
  | 'phoneFormat'
  | 'slugFormat'
  | 'safeHref'
  | 'categoryTree'
  | 'passwordChangeFlag'
  | 'storageAddress'
  | 'isoDate'
  | 'richTextLink'
  // Regras dos validators do backend, que usam este mesmo `z`.
  | 'atLeastOneField'
  | 'someBaseTable'
  | 'someSlug'
  | 'packageFormat'
  | 'record.keys.objectId'
  | 'defaultValueInValues'
  | 'groupMatrixCoversValues'
  | 'groupMatrixKeyInValues'
  | 'slugWhenEnabled'

export type RuleKey =
  keyof typeof RULE_MESSAGES | keyof typeof FORM_RULE_MESSAGES | CustomRule

export type LabelKey =
  keyof typeof FIELD_LABELS | keyof typeof FORM_FIELD_LABELS

/**
 * The pt-BR sentence of each custom rule (a `refine` with `params.rule`). The
 * other languages carry them in their own maps above.
 */
export const CUSTOM_RULE_MESSAGES = {
  cpfMask:
    'Formato de CPF inválido. Use os 11 dígitos, com ou sem a máscara XXX.XXX.XXX-XX',
  cpfCheckDigit: 'CPF inválido: dígito verificador não confere',
  cnpjMask:
    'Formato de CNPJ inválido. Use os 14 dígitos, com ou sem a máscara XX.XXX.XXX/XXXX-XX',
  cnpjCheckDigit: 'CNPJ inválido: dígito verificador não confere',
  emailFormat: 'Formato de e-mail inválido',
  phoneFormat:
    'Formato de telefone inválido. Use o DDD e o número (10 ou 11 dígitos), com ou sem a máscara (XX) XXXXX-XXXX',
  slugFormat:
    'Use apenas letras minúsculas, números e hífens, sem acentos ou caracteres especiais',
  safeHref: 'Informe um endereço http, https ou mailto',
  storageAddress: 'Use uma imagem enviada para o storage desta instalação',
  isoDate: 'Data inválida. Use DD/MM/AAAA (ou AAAA-MM-DD)',
  richTextLink: 'Link com endereço não permitido. Use http, https ou mailto',
  categoryTree: 'Cada categoria precisa de id, label e uma lista de filhos',
  passwordChangeFlag: 'Envie allowPasswordChange: true para trocar a senha',
  atLeastOneField: 'Informe ao menos um campo para atualizar',
  defaultValueInValues: "'{{ value }}' não está em values",
  groupMatrixCoversValues:
    "Valor '{{ value }}' não tem grupos configurados no groupMatrix",
  groupMatrixKeyInValues: "Chave '{{ key }}' não está em values",
  slugWhenEnabled: 'Slug do campo de grupos inválido',
  someSlug: 'Informe slug ou slugs',
  someBaseTable: 'Selecione ao menos uma tabela base',
  packageFormat: 'Formato invalido em {{ field }} ({{ format }})',
  'record.keys.objectId':
    'Cada chave de tableSettings deve ser o id de uma tabela',
} as const

/**
 * The message languages (`_standards/i18n.md` §1): pt-BR is the base. The list
 * lives here because the rule messages apply equally in both apps; the backend
 * reads the request language from it.
 */
export const MESSAGE_LOCALES = ['pt-BR', 'es', 'en'] as const

export type MessageLocale = (typeof MESSAGE_LOCALES)[number]

/** The base language: the fallback of every detection and of a job without one. */
export const BASE_MESSAGE_LOCALE: MessageLocale = 'pt-BR'

/** The rule messages and labels of one language. */
export type ValidationTexts = {
  readonly rules: Readonly<Partial<Record<RuleKey, string>>>
  readonly labels: Readonly<Record<LabelKey, string>>
  /** The word of the array item suffix: "(item 2)", "(elemento 2)". */
  readonly item: string
}

/**
 * The messages in the three languages (`_standards/i18n.md` §3). pt-BR carries
 * the custom rules' sentence from `CUSTOM_RULE_MESSAGES`.
 */
export const VALIDATION_TEXTS = {
  'pt-BR': {
    rules: { ...RULE_MESSAGES, ...FORM_RULE_MESSAGES, ...CUSTOM_RULE_MESSAGES },
    labels: { ...FIELD_LABELS, ...FORM_FIELD_LABELS },
    item: 'item',
  },
  es: { rules: RULE_MESSAGES_ES, labels: FIELD_LABELS_ES, item: 'elemento' },
  en: { rules: RULE_MESSAGES_EN, labels: FIELD_LABELS_EN, item: 'item' },
} as const satisfies Record<MessageLocale, ValidationTexts>

/** Zod's own texts (for what the maps do not cover) stay in pt-BR (`z.config`). */
z.config(z.locales.ptBR())

export { z, FIELD_LABELS }

type RawIssue = z.core.$ZodRawIssue

/** The rule a Zod issue stands for, with the values the message interpolates. */
export type IssueRule = {
  readonly rule: string
  readonly args: Readonly<Record<string, string | number | bigint>>
}

const SOURCE_PREFIX = /^(params|query|body)$/

/** The empty input of a form is a missing value, whatever rule it also breaks. */
function ruleOf(issue: RawIssue): IssueRule | undefined {
  const blank = issue.input === '' || issue.input === undefined
  if (blank && issue.code !== 'custom' && issue.code !== 'invalid_value') {
    return { rule: 'required', args: {} }
  }

  return issueRule(issue)
}

/**
 * The rule name a Zod issue stands for (the `RULE_MESSAGES` keys: `required`,
 * `minLength`, `regex`, a custom `params.rule`...), with the values the message
 * interpolates. Pure over the issue's code, so it also reads the final issues of a
 * `ZodError` (the row payload validator maps them to its own failures).
 */
export function issueRule(
  issue: RawIssue | z.core.$ZodIssue,
): IssueRule | undefined {
  switch (issue.code) {
    case 'invalid_type': {
      if (issue.input === undefined || issue.input === null) {
        return { rule: 'required', args: {} }
      }
      if (issue.expected === 'int') {
        return { rule: 'withoutDecimals', args: {} }
      }
      return { rule: issue.expected, args: {} }
    }
    case 'too_small': {
      const min = Number(issue.minimum)
      if (issue.origin === 'string') {
        if (min === 1) return { rule: 'required', args: {} }
        return { rule: 'minLength', args: { min } }
      }
      if (issue.origin === 'array') {
        return { rule: 'array.minLength', args: { min } }
      }
      return { rule: 'min', args: { min } }
    }
    case 'too_big': {
      const max = Number(issue.maximum)
      if (issue.origin === 'string') {
        return { rule: 'maxLength', args: { max } }
      }
      if (issue.origin === 'array') {
        return { rule: 'array.maxLength', args: { max } }
      }
      return { rule: 'max', args: { max } }
    }
    case 'invalid_format': {
      if (issue.format === 'email') return { rule: 'email', args: {} }
      if (issue.format === 'url') return { rule: 'url', args: {} }
      if (issue.format === 'uuid') return { rule: 'uuid', args: {} }
      if (issue.format === 'safeint') {
        return { rule: 'withoutDecimals', args: {} }
      }
      return { rule: 'regex', args: {} }
    }
    case 'invalid_value': {
      if (issue.values.length === 1) return { rule: 'literal', args: {} }
      return { rule: 'enum', args: {} }
    }
    case 'invalid_union':
      return { rule: 'union', args: {} }
    case 'custom': {
      const rule: unknown = issue.params?.rule
      if (typeof rule !== 'string') return undefined
      return { rule, args: issue.params ?? {} }
    }
    default:
      return undefined
  }
}

/** A list index of an issue path becomes `*`, the key of the per-item rules. */
function wildcardOf(segment: string): string {
  if (/^\d+$/.test(segment)) return '*'
  return segment
}

function interpolate(
  template: string,
  values: Readonly<Record<string, string | number | bigint>>,
): string {
  return template.replace(/{{\s*([\w.]+)\s*}}/g, (_match, key: string) => {
    const value = values[key]
    if (value === undefined) return ''
    return String(value)
  })
}

/**
 * The `error` of `schema.parse(data, { error })` for one language: finds the rule
 * of the issue, the label of the field and writes the sentence of the map. An
 * array item's label is the array's, followed by "(item N)". Returns `undefined`
 * (yielding to the locale of `z.config`) for what the maps do not cover.
 *
 * The key of the error stays the field path (`relationship.tableId`), without
 * the `params`/`query`/`body` source, because the client uses it to mark the input.
 */
export function validationError(locale: MessageLocale) {
  return validationErrorFor(VALIDATION_TEXTS[locale])
}

/** The rule messages, the labels and the item word of one language, as free keys. */
export type ValidationTextMaps = {
  readonly rules: Readonly<Record<string, string | undefined>>
  readonly labels: Readonly<Record<string, string | undefined>>
  readonly item: string
}

/**
 * `validationError` over any texts: the frontend lays the messages a screen
 * says differently over the language ones (`frontend/src/lib/validator-messages.ts`).
 */
export function validationErrorFor(texts: ValidationTextMaps) {
  const { rules, labels } = texts

  return (issue: RawIssue): string | undefined => {
    const found = ruleOf(issue)
    if (!found) return undefined

    const segments = issue.path?.map(String) ?? []
    if (segments[0] !== undefined && SOURCE_PREFIX.test(segments[0])) {
      segments.shift()
    }

    const path = segments.join('.')
    const wildcard = segments.map((segment) => wildcardOf(segment)).join('.')
    const last = segments.at(-1) ?? ''
    const isItem = /^\d+$/.test(last)
    const named = wildcard.split('.').filter((segment) => segment !== '*')
    let name = last
    if (isItem) name = named.at(-1) ?? last
    let itemRule: string | undefined
    if (isItem) itemRule = rules[`${name}.${found.rule}`]

    const template =
      rules[`${path}.${found.rule}`] ??
      rules[`${wildcard}.${found.rule}`] ??
      itemRule ??
      rules[found.rule]
    if (template === undefined) return undefined

    const label = labels[path] ?? labels[name] ?? name
    const message = interpolate(template, { field: label, ...found.args })
    if (!isItem) return message

    return `${message} (${texts.item} ${Number(last) + 1})`
  }
}

/** `parse(data, validationOptions(locale))`: the language of the request on the call. */
export function validationOptions(locale: MessageLocale) {
  return { error: validationError(locale) }
}

/** The first message of each field, keyed by the field path (`root` when none). */
export function validationFieldErrors(
  error: z.ZodError,
): Record<string, string> {
  const errors: Record<string, string> = {}

  for (const issue of error.issues) {
    const segments = issue.path.map(String)
    if (segments[0] !== undefined && SOURCE_PREFIX.test(segments[0])) {
      segments.shift()
    }

    const field = segments.join('.') || 'root'
    if (errors[field]) continue

    errors[field] = issue.message
  }

  return errors
}

export type Infer<Schema extends z.ZodType> = z.infer<Schema>

// ── Rules used by more than one resource ──────────────────────────────

/** Required text: trimmed, non-empty, with a ceiling (255 by default). */
export function requiredText(max = 255) {
  return z.string().trim().min(1).max(max)
}

/**
 * Input e-mail, always lower case: the unique index of `users.email` is
 * case sensitive, and without this `LOCAL@x` and `local@x` became two accounts.
 */
export function email() {
  return z.string().trim().max(254).toLowerCase().pipe(z.email())
}

/** The shape of a Mongo document id (ObjectId in hex). */
export const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/

/** The four character classes of a strong password, in a single regex. */
export const PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*(),.?":{}|<>])/

/**
 * A Mongo document id, checked against `OBJECT_ID_REGEX`. Use it where the
 * value really is an `_id`, never where the route accepts a slug.
 */
export function objectId() {
  return z.string().trim().regex(OBJECT_ID_REGEX)
}

/**
 * `:_id` of the per-resource routes: always a Mongo `_id`, so a malformed id
 * becomes a 422 pointing to the field, instead of a cast error further down.
 */
export function identifier() {
  return { _id: objectId() }
}

/** The table's `:slug`. */
export function slugParams() {
  return { slug: requiredText() }
}

/** `:slug` + `:_id` of the row and field routes. */
export function slugIdParams() {
  return { ...slugParams(), _id: objectId() }
}

/**
 * A new password: at least 8 characters, with the strength of `PASSWORD_REGEX`
 * (upper case, lower case, number and special). The four requirements live in a
 * single regex: the `password.regex` message lists the four classes.
 *
 * It does not serve to check an existing password (login): there the strength is verified
 * against the hash, and the schema only needs to require presence.
 */
export function strongPassword() {
  return z.string().trim().min(8).max(255).regex(PASSWORD_REGEX)
}

/**
 * Target of a protected action (`{ kind, group }`), used in the table
 * permissions, in the field visibility and in the menu item's.
 */
export function permissionBinding() {
  return z.object({
    kind: z.enum(PERMISSION_TARGET),
    group: objectId().nullable().default(null),
  })
}

/** The schemes a user-written navigation destination may use. */
const SAFE_HREF_SCHEMES = ['http', 'https', 'mailto'] as const

const HREF_SCHEME_PATTERN = /^([a-z][a-z0-9+.-]*):/

/**
 * Is the navigation destination safe?
 *
 * Everything outside `SAFE_HREF_SCHEMES` is refused, and not only `javascript:` --
 * `data:`, `vbscript:` and an unknown scheme too. A relative address (`/x`,
 * `./x`, `#x`) has no scheme and passes. `new URL()` **accepts**
 * `javascript:alert(1)`, so it does not serve as a defense: the scheme is read by hand.
 */
export function isSafeHref(value: string): boolean {
  // The control character is the target, not an accident: the browser ignores
  // \t, \n and \r when resolving the URL, so `java\tscript:` clicks as
  // `javascript:`. Removing them before reading the scheme is the point of this function.
  const normalized = Array.from(value)
    .filter((char) => char.charCodeAt(0) > 0x20)
    .join('')
    .toLowerCase()

  // "No scheme" is not a synonym for "relative": `//evil.tld` inherits the page's
  // scheme, and the backslash counts as a slash in the resolution, so the
  // four combinations go to the same host.
  if (/^[/\\]{2}/.test(normalized)) return false

  const match = HREF_SCHEME_PATTERN.exec(normalized)
  if (!match) return true
  return SAFE_HREF_SCHEMES.some((scheme) => scheme === match[1])
}

/**
 * A text field that carries a navigation destination with an acceptable scheme
 * (trimmed, with a ceiling of 2048 by default).
 */
export function safeHref(max = 2048) {
  return z
    .string()
    .trim()
    .max(max)
    .refine((value) => value === '' || isSafeHref(value), {
      params: { rule: 'safeHref' },
    })
}

/**
 * A visual identity URL (logo, login background): it becomes an `<img>` `src` and a
 * screen background. A storage path (`/storage/...`) or an absolute URL; the
 * scheme goes through the same rule as the navigation destination, which refuses
 * `javascript:`, `data:` and the protocol-relative one.
 */
export function brandingUrl() {
  return safeHref().nullable()
}

/** Optional text that accepts an explicit `null` (clearing the value). */
export function optionalText(max = 255) {
  return blankToNull(z.string().trim().max(max).nullable()).optional()
}

/**
 * The account `metadata`, by group slug and field slug. The value of each field
 * only has a type once the group says which one: whoever checks it is the
 * `UserMetadataValidatorService`, with the definition. The key ceiling holds
 * the absurd body before it.
 */
export function userMetadataValues() {
  return z
    .record(
      z.string(),
      objectOf<Record<string, RowPayloadValue>>().refine(
        (value) => Object.keys(value).length <= 200,
        { params: { rule: 'maxLength', max: 200 } },
      ),
    )
    .refine((value) => Object.keys(value).length <= 100, {
      params: { rule: 'maxLength', max: 100 },
    })
    .optional()
}

/**
 * A JSON object whose shape is checked later, by whoever has the definition
 * (the row body against the table fields, the extension settings against the
 * extension): here it only has to be an object, and `Value` is the type the
 * consumer reads it as.
 */
export function objectOf<Value extends object>() {
  return z
    .custom<Value>(
      (value) =>
        typeof value === 'object' && value !== null && !Array.isArray(value),
      { params: { rule: 'object' } },
    )
    .meta({ type: 'object' })
}

/** The installation language. */
export function locale() {
  return enumOf(LOCALES)
}

/**
 * Storage driver: local filesystem or S3-compatible. The values are those
 * of `STORAGE_LOCATION`, the same each file writes as its origin.
 */
export function storageDriver() {
  return enumOf(STORAGE_LOCATIONS)
}

/**
 * Required when another field of the same object came filled: `trigger` filled
 * (neither missing, `null` nor `''`) makes each of `dependents` required. The
 * error points at the dependent that is missing, not at the trigger.
 *
 * A per-field `.refine` sees only its own value, and neither covers "the SMTP
 * host was filled, so port, user and password are required too", the case
 * where the trigger field may arrive as `null`.
 */
export function requiredWith<Shape extends z.ZodRawShape>(
  schema: z.ZodObject<Shape>,
  trigger: keyof Shape & string,
  dependents: ReadonlyArray<keyof Shape & string>,
) {
  return requiredWhen(
    schema,
    trigger,
    (value) => isFilled(value),
    dependents,
    'requiredWith',
  )
}

function isFilled(value: unknown): boolean {
  return value !== undefined && value !== null && value !== ''
}

/**
 * Each of `dependents` is required when `matches(trigger value)`: the Zod form of
 * Zod's `requiredWhen("type", "=", X)`. The error is `rule` (`required` by
 * default) on the dependent that is missing, and not on the trigger.
 */
export function requiredWhen<Shape extends z.ZodRawShape>(
  schema: z.ZodObject<Shape>,
  trigger: keyof Shape & string,
  matches: (value: unknown) => boolean,
  dependents: ReadonlyArray<keyof Shape & string>,
  rule: 'required' | 'requiredWith' = 'required',
) {
  return schema.superRefine((value, context) => {
    const record: Record<string, unknown> = { ...value }
    if (!matches(record[trigger])) return

    for (const dependent of dependents) {
      if (isFilled(record[dependent])) continue

      context.addIssue({
        code: 'custom',
        input: value,
        path: [dependent],
        params: { rule, other: trigger },
      })
    }
  })
}

/**
 * The confirmation field repeats the password: the error (`confirmed`) marks the
 * confirmation input, not the password one. An absent password (the optional new
 * password of the profile) asks for nothing.
 */
export function confirmed<Shape extends z.ZodRawShape>(
  schema: z.ZodObject<Shape>,
  password: keyof Shape & string,
  confirmation: keyof Shape & string,
) {
  return schema.superRefine((value, context) => {
    const record: Record<string, unknown> = { ...value }
    const typed = record[password]
    if (typeof typed !== 'string' || typed === record[confirmation]) return

    context.addIssue({
      code: 'custom',
      input: record[confirmation],
      path: [confirmation],
      params: { rule: 'confirmed' },
    })
  })
}

/** The document rule messages, per rule key. */
export const VALUE_OBJECT_MESSAGES = {
  cpfMask: CUSTOM_RULE_MESSAGES.cpfMask,
  cpfCheckDigit: CUSTOM_RULE_MESSAGES.cpfCheckDigit,
  cnpjMask: CUSTOM_RULE_MESSAGES.cnpjMask,
  cnpjCheckDigit: CUSTOM_RULE_MESSAGES.cnpjCheckDigit,
  emailFormat: CUSTOM_RULE_MESSAGES.emailFormat,
  phoneFormat: CUSTOM_RULE_MESSAGES.phoneFormat,
  slugFormat: CUSTOM_RULE_MESSAGES.slugFormat,
} as const

/**
 * A stored CPF (only the 11 digits) and its check digit (`Cpf.isStored` and
 * `Cpf.isValid`). The masked value reaches here through `Cpf.parse` first.
 */
export function cpf() {
  return z
    .string()
    .refine((value) => Cpf.isStored(value), { params: { rule: 'cpfMask' } })
    .refine((value) => !Cpf.isStored(value) || Cpf.isValid(value), {
      params: { rule: 'cpfCheckDigit' },
    })
}

/**
 * A stored CNPJ (only the 14 digits) and its check digit (`Cnpj.isStored` and
 * `Cnpj.isValid`). The masked value reaches here through `Cnpj.parse` first.
 */
export function cnpj() {
  return z
    .string()
    .refine((value) => Cnpj.isStored(value), { params: { rule: 'cnpjMask' } })
    .refine((value) => !Cnpj.isStored(value) || Cnpj.isValid(value), {
      params: { rule: 'cnpjCheckDigit' },
    })
}

/**
 * E-mail through `Email.isValid`, the same as the EMAIL format field. It does not replace
 * `email()` in the account validators: that one is stricter, and replacing it would
 * change what the API accepts.
 */
export function emailFormat() {
  return z.string().refine((value) => Email.isValid(value), {
    params: { rule: 'emailFormat' },
  })
}

/**
 * A stored phone, area code and number in digits only (`Phone.isValid`). The
 * masked value reaches here through `Phone.parse` first.
 */
export function phone() {
  return z.string().refine((value) => Phone.isValid(value), {
    params: { rule: 'phoneFormat' },
  })
}

/** A slug in the format and within the limits of `Slug.isValid`. */
export function slug() {
  return z.string().refine((value) => Slug.isValid(value), {
    params: { rule: 'slugFormat' },
  })
}

/**
 * The fields of an `Update` body, born from the `Create` ones without repeating
 * a field (`_standards/backend.md` §4.4): every field optional, none accepting
 * `null` as "clear" -- Zod's `.optional()` refuses `null`, which is what the
 * old `notNull()` rule enforced.
 */
export function partialFields<Fields extends z.ZodRawShape>(fields: Fields) {
  return z.object(fields).partial().shape
}

/**
 * `z.enum` from a list that is not a literal tuple (`FIELD_TYPES`, `LOCALES`):
 * the closed vocabularies of `enums/` are `ReadonlyArray<Value>`, which `z.enum`
 * does not take. The list is never empty (it comes from an `as const` object).
 */
export function enumOf<const Value extends string>(
  values: ReadonlyArray<Value>,
) {
  const [first, ...rest] = values
  if (first === undefined) throw new Error('enumOf: empty list')

  return z.enum([first, ...rest])
}

/**
 * `null` or missing become the fallback: the clients that resend the raw field
 * from a GET send `null` where the schema wants the default. The `null` of the
 * input is accepted and does not reach the output type.
 */
export function withDefault<Schema extends z.ZodType, Fallback>(
  schema: Schema,
  fallback: Fallback,
) {
  return schema.nullish().transform((value) => {
    if (value === undefined || value === null) return fallback
    if (typeof value === 'string' && value === '') return fallback
    return value
  })
}

/**
 * An optional field whose empty input is absence: `''` becomes `undefined` before
 * the schema, as the old global `convertEmptyStringsToNull` made an empty
 * `<input>` of an optional field vanish instead of failing its `min(1)`.
 */
export function optionalField<Output>(
  schema: z.ZodType<Output, string>,
): z.ZodOptional<z.ZodType<Output, string>>
export function optionalField<Output>(
  schema: z.ZodType<Output, string | null>,
): z.ZodOptional<z.ZodType<Output, string | null>>
export function optionalField(schema: z.ZodType): z.ZodType {
  // Declared as the optional of the schema so the object key stays optional.
  // The typed overloads keep the input the form values, which `zodResolver` needs.
  return z.preprocess((value) => {
    if (value === '') return undefined
    return value
  }, schema.optional())
}

/**
 * The empty string of a form input is `null` (the old global
 * `convertEmptyStringsToNull`): used by the nullable text the form clears.
 * A `transform` after the schema keeps the JSON Schema of the input intact.
 */
export function blankToNull<Schema extends z.ZodType>(schema: Schema) {
  return schema.transform((value) => {
    if (value === '') return null
    return value
  })
}

/** An ISO 8601 date or date-time (as the screens send it), turned into `Date`. */
export function isoDateTime() {
  return z
    .string()
    .max(64)
    .refine((value) => !Number.isNaN(Date.parse(value)), {
      params: { rule: 'date' },
    })
    .transform((value) => new Date(value))
}

/**
 * Default ceiling of `ids` in a bulk operation.
 *
 * Each `id` becomes at least one query, so a list without a ceiling is the cost the
 * client chooses. 500 comfortably covers the screen selection (the listing pages
 * at most 100, `perPage()`) and is the ceiling the user bulk-update already
 * used.
 */
export const BULK_IDS_MAX = 500

type SortDirectionSchema = ReturnType<typeof ValidatorRules.sortDirection>

/** The `order-<column>` keys of a closed tuple of sortable columns. */
type SortFields<T extends ReadonlyArray<string>> = Record<
  `order-${T[number]}`,
  SortDirectionSchema
>

/** The boolean words a query string carries (`?flag=true`). */
const BOOLEAN_TRUE = ['true', '1', 'on'] as const
const BOOLEAN_FALSE = ['false', '0', 'off'] as const

/** The validator rules (pagination, sort, job payload, row body): Zod schema pieces 2+ resources share. */
export class ValidatorRules {
  // ---------------------------------------------------------------------------
  // Rules shared by more than one resource
  // ---------------------------------------------------------------------------
  //
  // Each block is a FUNCTION that returns a new schema on each call. Zod schemas
  // are immutable and do not leak between validators, but the house keeps the
  // function so the Adonis pairs stay equal (`backend.md` §4.4). The block returns
  // the **field map**, which the consumer spreads
  // (`z.object({ ...paginationFields() })`). The messages come by `field.rule`
  // from `shared/src/validator.ts`, the same map on both sides of the stack.

  /** `?page=`, with 1 when missing. */
  static readonly page = () => {
    return z.coerce.number().int().min(1).default(1)
  }

  /** No default value: each listing picks its own (`perPage().default(...)`). */
  static readonly perPage = () => {
    return z.coerce.number().int().min(1).max(100)
  }

  /** `page` + `perPage` of the listings. Spread it together with the rest of the query. */
  static readonly paginationFields = () => {
    return {
      page: ValidatorRules.page(),
      perPage: ValidatorRules.perPage().default(50),
    }
  }

  /** Browser IANA time zone (`?timeZone=`); absent, the instance one applies. */
  static readonly timeZone = () => {
    return z.string().trim().max(64).optional()
  }

  /**
   * The job owner's language: the `actor.locale` of whoever enqueued, which comes from
   * the token claim, stored from `users.locale`. A job uses the language saved on the
   * account, not `Accept-Language` (`i18n.md` §3). A job enqueued before the field,
   * still in the queue at deploy time, falls back to the base language.
   */
  static readonly jobLocale = () => {
    return enumOf(MESSAGE_LOCALES).default(BASE_MESSAGE_LOCALE)
  }

  /**
   * The plane that travels in a queue job payload; `null` is the installation. An
   * empty or missing `storagePrefix` is the same to the scope (`''`).
   */
  static readonly jobWorkspace = () => {
    return z
      .object({
        _id: z.string(),
        dataDatabase: z.string(),
        storagePrefix: z.string().optional(),
      })
      .nullable()
  }

  /** `?date-from=` / `?date-to=`: date range (ISO) of the history screens. */
  static readonly dateRangeFields = () => {
    return {
      'date-from': z.string().trim().max(64).optional(),
      'date-to': z.string().trim().max(64).optional(),
    }
  }

  /**
   * A body the route accepts absent: without a body Fastify hands the validator
   * `null` (not `undefined`), so it is read as `{}` before the schema runs, with
   * its defaults and its required fields (_doc-lib/zod.md#preprocess).
   */
  static readonly optionalBody = <Schema extends z.ZodType>(schema: Schema) => {
    return z.preprocess((body) => body ?? {}, schema)
  }

  /** `ids` of the bulk operations; the narrower caller passes its own `max`. */
  static readonly bulkIds = (max = BULK_IDS_MAX) => {
    return z.array(objectId()).min(1).max(max)
  }

  /**
   * Boolean query `?flag=true|false`: the query string sends text, so the words
   * `true`, `false`, `1`, `0`, `on` and `off` become the boolean. The documented
   * type is `boolean`, not the text that carries it.
   */
  static readonly boolFlag = () => {
    return z
      .string()
      .refine(
        (value) =>
          [...BOOLEAN_TRUE, ...BOOLEAN_FALSE].some((word) => word === value),
        { params: { rule: 'boolean' } },
      )
      .transform((value) => BOOLEAN_TRUE.some((word) => word === value))
      .meta({
        type: 'boolean',
        description:
          'Aceita tambem as representacoes de formulario HTML: `"1"`, `"true"`, `"on"`, `"0"` e `"false"`.',
      })
      .optional()
  }

  /** Auto-save `?_id=`: missing on the first save, present on the following ones. */
  static readonly autoSaveQuery = () => {
    return { _id: objectId().optional() }
  }

  /**
   * `?search=` of the listings.
   *
   * Text without a ceiling crosses validation and only stops at Mongo, and what
   * should be a 422 pointing at the field becomes a 500.
   */
  static readonly search = () => {
    return z.string().trim().max(255).optional()
  }

  /** `?order-<field>=asc|desc`. */
  static readonly sortDirection = () => {
    return z.enum(SORT_DIRECTION).optional()
  }

  /**
   * `?order-<column>=asc|desc` for each column of the resource's closed tuple
   * (`<RECURSO>_SORT_COLUMNS`): the column is never a free string from the
   * client (`backend.md` §4.5).
   */
  static readonly sortFields = <const T extends ReadonlyArray<string>>(
    columns: T,
  ): SortFields<T> => {
    const fields: Record<string, SortDirectionSchema> = {}
    for (const column of columns)
      fields[`order-${column}`] = ValidatorRules.sortDirection()
    if (ValidatorRules.hasSortKeys(fields, columns)) return fields
    throw new Error('sortFields: a column did not become its order key')
  }

  /** Every column of the tuple became its `order-<column>` key. */
  private static readonly hasSortKeys = <T extends ReadonlyArray<string>>(
    fields: Record<string, SortDirectionSchema>,
    columns: T,
  ): fields is SortFields<T> => {
    return columns.every((column) => `order-${column}` in fields)
  }

  /**
   * A non-empty list OR the sibling field filled: the route accepts one item
   * (`slug`, `baseTableId`) or several (`slugs`, `baseTableIds`), and at least one
   * of the two forms must arrive. The error points at the list. The rule name
   * is the key of the message in the map (`field.rule`).
   */
  static readonly listOrSibling = <Shape extends z.ZodRawShape>(
    schema: z.ZodObject<Shape>,
    list: keyof Shape & string,
    sibling: keyof Shape & string,
    rule: string,
  ) => {
    return schema.superRefine((value, context) => {
      const record: Record<string, unknown> = { ...value }
      const items = record[list]
      if (Array.isArray(items) && items.length > 0) return
      if (record[sibling]) return

      context.addIssue({
        code: 'custom',
        input: value,
        path: [list],
        params: { rule },
      })
    })
  }

  /**
   * The object must carry at least one key.
   *
   * A PATCH with an empty body updates nothing, and answering 200 to that hides a
   * broken client. The rule is applied to the object, and not to a field: there is no
   * guilty field. It reports with the empty path, and the error handler translates it
   * to `root`.
   */
  static readonly atLeastOneField = <Schema extends z.ZodType<object>>(
    schema: Schema,
  ) => {
    return schema.refine((value) => Object.keys(value).length > 0, {
      params: { rule: 'atLeastOneField' },
    })
  }

  // ── Dynamic row body (rows and group of `row`) ──────────────────────

  /**
   * Dynamic body of the row (or of the group item): the keys are the slugs of the
   * fields configured in the low-code, so the format can only be described by
   * value type. Per-field validation runs in the use-case, against the table
   * definition -- and it is the only one that knows whether that slug expects text,
   * number or reference.
   *
   * The body is an object whose values the use-case checks (`null` is exactly how
   * the low-code **clears** a field's value), and not a union of the eight shapes
   * it can have: describing the shape here would duplicate what
   * `payload-validator.service.ts` already checks against the field's real
   * definition. `Value` is the type the consumer reads it as.
   */
  static readonly rowBody = <Value extends object = RowPayload>() => {
    return objectOf<Value>()
  }
}
