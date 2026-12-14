import { m } from '#/paraglide/messages.js'
import { getLocale } from '#/paraglide/runtime.js'
import { VALIDATION_TEXTS, validationErrorFor } from '@lowcodejs/shared'
import type { z } from '@lowcodejs/shared'

/**
 * The client validation messages: those of `shared/src/validator.ts`, which
 * apply the same on screen and in the API, with what only the screen says on top.
 *
 * Zod takes the message in the `error` of the parse, and the resolver passes it on:
 * `zodResolver(schema, { error })` (_doc-lib/zod.md#error-customization). The lookup
 * goes from the most specific to the most generic: `field.rule`, then
 * `*.field.rule`, then `rule`.
 *
 * The screen text is a function (`() => string`) and not a string: it is the call to
 * `m.*()` at message time that reads the current language (`i18n.md` §2).
 */
export type ScreenTexts = Readonly<Record<string, () => string>>

/**
 * The labels the screen says differently from the API. They are the 19 that 6.2 left for a
 * text choice: until the choice, the screen keeps its own.
 */
export const SCREEN_FIELD_LABELS = {
  code: m.validation_label_code,
  notificationsEnabled: m.validation_label_notifications_enabled,
  cloneFrom: m.validation_label_clone_from,
  title: m.validation_label_title,
  xml: m.validation_label_xml,
  defaultValue: m.validation_label_default_value,
  copyDataTableIds: m.validation_label_copy_data_table_ids,
  dataDatabase: m.validation_label_data_database,
  tableIds: m.validation_label_table_ids,
  sheetId: m.validation_label_sheet_id,
  headerRowIndex: m.validation_label_header_row_index,
  'columns.included': m.validation_label_columns_included,
  'columns.normalizeCase': m.validation_label_columns_normalize_case,
  'columns.delimiter': m.validation_label_columns_delimiter,
  'columns.relation.targetTableName':
    m.validation_label_columns_target_table_name,
  'columns.relation.onMissing': m.validation_label_columns_on_missing,
  key: m.validation_label_key,
  WORKSPACE_NAME: m.validation_label_workspace_name,
  target: m.validation_label_target,
} satisfies ScreenTexts

/**
 * The rules only the screen has (conditional requirements by sibling, text that must
 * be a number or an address), read in the current locale like the labels. The IIFE
 * sample is code, not text: it stays out of the message.
 */
const FORM_RULE_SENTENCES = {
  requiredForMenuType: (): string =>
    m.validation_rule_required_when_type({ field: '{{ field }}' }),
  requiredForFieldType: (): string =>
    m.validation_rule_required_when_type({ field: '{{ field }}' }),
  extensionRequired: m.validation_rule_extension_required,
  validUrl: m.validation_rule_valid_url,
  asyncIife: (): string =>
    `${m.validation_rule_async_iife()} (async () => { ... })();`,
  positiveNumber: m.validation_rule_positive_number,
  httpUrl: m.validation_rule_http_url,
} satisfies ScreenTexts

/**
 * The messages of one screen on top of the global ones. It goes into that screen's
 * resolver (`zodResolver(V, { error: messages.error })`): the global texts do not
 * know which screen is validating.
 *
 * A message with a placeholder (`{{ max }}`) receives the placeholder as a
 * `m.*()` variable: Paraglide returns the placeholder and the lookup fills it.
 */
export class ScreenMessages {
  constructor(
    private readonly rules: ScreenTexts = {},
    private readonly labels: ScreenTexts = {},
  ) {}

  /** The `error` of a parse: reads the current language each time it is asked. */
  readonly error = (issue: z.core.$ZodRawIssue): string | undefined => {
    const texts = VALIDATION_TEXTS[getLocale()]

    return validationErrorFor({
      rules: {
        ...texts.rules,
        ...ScreenMessages.read(FORM_RULE_SENTENCES),
        ...ScreenMessages.read(this.rules),
      },
      labels: {
        ...texts.labels,
        ...ScreenMessages.read(SCREEN_FIELD_LABELS),
        ...ScreenMessages.read(this.labels),
      },
      item: texts.item,
    })(issue)
  }

  private static read(texts: ScreenTexts): Record<string, string> {
    return Object.fromEntries(
      Object.entries(texts).map(([key, text]) => [key, text()]),
    )
  }
}

export const messages = new ScreenMessages()

/** A screen's messages and labels, on top of the global ones. */
export function screenMessages(
  rules: ScreenTexts,
  labels: ScreenTexts = {},
): ScreenMessages {
  return new ScreenMessages(rules, labels)
}

/**
 * The field form calls `name` "Título exibido". With the global texts
 * the error said "Informe o nome", which is no label on the screen at all.
 */
export const fieldFormMessages = screenMessages(
  {},
  { name: m.validation_field_form_name_label },
)

/**
 * The workspace dialogs call `slug` "Identificador" (it names the
 * database, not only the URL), and a name with only spaces, which `trim` leaves empty and
 * `min(1)` rejects, says "Informe o nome" like a blank name.
 */
export const workspaceFormMessages = screenMessages(
  {
    'name.minLength': () =>
      m.validation_workspace_name_min_length({ field: '{{ field }}' }),
  },
  { slug: m.validation_workspace_slug_label },
)
