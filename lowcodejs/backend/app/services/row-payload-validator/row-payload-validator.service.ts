import {
  FIELD_TYPE,
  DECIMAL_REGEX,
  FieldRules,
  CategoryTree,
  MaskedText,
  FIELD_FORMAT,
  ROW_FIELD_ARITY,
  RowSchemaBuilder,
  issueRule,
} from '@lowcodejs/shared'
import type {
  Field,
  FieldDefinition,
  GroupConfiguration,
  RowPayload,
  RowFieldGroupItem,
  RowPayloadValue,
  ValueOf,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { BASE_LOCALE, type Locale } from '#core/i18n'
import type { z } from '#core/validator'
import FieldFailureService, {
  type FieldFailure,
  type ValueObjectRule,
} from '#services/field-failure/field-failure.service'
import IdentifierService from '#services/identifier/identifier.service'

/** Types the validator skips: own endpoint or render only. */
const VALIDATION_SKIPPED_TYPES: ReadonlySet<string> = new Set([
  FIELD_TYPE.REACTION,
  FIELD_TYPE.EVALUATION,
  FIELD_TYPE.HTML_CONTENT,
])

/** Slug -> message map, in the requested language, of the fields that failed. */
export type RowValidationErrors = Record<string, string>

/**
 * The paths the dynamic collection always accepts and that **only the platform**
 * fills: the seven fields of `FIELD_NATIVE_LIST` plus the three the
 * `RowStore` injects into every table (`sharedRowSlug`, `draftAt`, `_source`).
 *
 * The row `strict` is the last write barrier, and it accepts all of them
 * (they belong to the shape) -- that is why a `{"creator": "<id da vitima>"}` in the
 * PUT body transferred the record ownership. The route body does not help either: it is
 * `z.record(z.string(), z.unknown())`, which accepts any key.
 */
export const ROW_NATIVE_KEYS = [
  '_id',
  'creator',
  'createdAt',
  'updatedAt',
  'updater',
  'status',
  'trashedAt',
  'draftAt',
  'sharedRowSlug',
  'trashed',
  // Provenance of the installation-import (`ROW_NATIVE_SPECS`): it is the key of the
  // idempotent reimport. Outside the list, a `{"_source": ...}` in the body
  // forged the identity, and the update `beforeSave` returned it as `null`.
  '_source',
] as const

export type RowNativeKey = (typeof ROW_NATIVE_KEYS)[number]

export type RowPayloadValidateOptions = {
  /** Update parcial: ignora campos ausentes do payload. */
  readonly skipMissing?: boolean
  /**
   * The natives **this** path fills on its own. Absent is the
   * default on purpose: an HTTP client payload writes no native at all.
   *
   * Whoever passes it is an internal path -- spreadsheet import, CSV import and file
   * batch build the payload with `creator`/`updater`/`sharedRowSlug` before
   * validating it, and failing there would break the whole import.
   */
  readonly allowNative?: ReadonlyArray<RowNativeKey>
  /** The language of the `errors` sentences: that of the writing account (`i18n.md` §3). */
  readonly locale?: Locale
}

const NATIVE_KEYS: ReadonlySet<string> = new Set(ROW_NATIVE_KEYS)

type FieldFormat = ValueOf<typeof FIELD_FORMAT>

/** A failure `RowSchemaBuilder` reported: the path and the Zod rule. */
type SchemaIssue = { readonly field: string; readonly rule: string }

/**
 * The builder `regex` failure on each TEXT_SHORT format. Only the formats
 * the builder enforces by `regex` have a sentence; the document ones report the
 * `shared/` rule (`cpfMask`, `phoneFormat`...), which already is the failure.
 */
const REGEX_FAILURE = {
  [FIELD_FORMAT.URL]: 'row.value_url_format',
  [FIELD_FORMAT.INTEGER]: 'row.value_integer',
  [FIELD_FORMAT.DECIMAL]: 'row.value_decimal',

  [FIELD_FORMAT.ALPHA_NUMERIC]: null,
  [FIELD_FORMAT.EMAIL]: null,
  [FIELD_FORMAT.PHONE]: null,
  [FIELD_FORMAT.CNPJ]: null,
  [FIELD_FORMAT.CPF]: null,
  [FIELD_FORMAT.PASSWORD]: null,
  [FIELD_FORMAT.RICH_TEXT]: null,
  [FIELD_FORMAT.PLAIN_TEXT]: null,
  [FIELD_FORMAT.DD_MM_YYYY]: null,
  [FIELD_FORMAT.MM_DD_YYYY]: null,
  [FIELD_FORMAT.YYYY_MM_DD]: null,
  [FIELD_FORMAT.DD_MM_YYYY_HH_MM_SS]: null,
  [FIELD_FORMAT.MM_DD_YYYY_HH_MM_SS]: null,
  [FIELD_FORMAT.YYYY_MM_DD_HH_MM_SS]: null,
  [FIELD_FORMAT.DD_MM_YYYY_DASH]: null,
  [FIELD_FORMAT.MM_DD_YYYY_DASH]: null,
  [FIELD_FORMAT.YYYY_MM_DD_DASH]: null,
  [FIELD_FORMAT.DD_MM_YYYY_HH_MM_SS_DASH]: null,
  [FIELD_FORMAT.MM_DD_YYYY_HH_MM_SS_DASH]: null,
  [FIELD_FORMAT.YYYY_MM_DD_HH_MM_SS_DASH]: null,
} as const satisfies Record<FieldFormat, FieldFailure | null>

/** The `shared/` document rules the builder reports by name. */
const VALUE_OBJECT_RULES: ReadonlyMap<string, ValueObjectRule> = new Map(
  (
    [
      'cpfMask',
      'cpfCheckDigit',
      'cnpjMask',
      'cnpjCheckDigit',
      'emailFormat',
      'phoneFormat',
    ] as const
  ).map((rule) => [rule, rule]),
)

/**
 * Row payload validation: the shape of each value through the `RowSchemaBuilder`
 * of `@lowcodejs/shared` (the same schema as the form, `architecture.md`
 * §10) and, on top, what depends on data outside the payload (existing option,
 * tree category, valid id). Without a database; runs on every write
 * path, before `FieldValidationService`, which applies the configurable
 * rules in `field.validations[]` and queries the database.
 */
@Service()
export default class RowPayloadValidatorService {
  constructor(
    private readonly identifier: IdentifierService,
    private readonly failures: FieldFailureService,
  ) {}

  /**
   * A pt-BR decimal (`3,14`, `1.234,56`) becomes `3.14`/`1234.56` before validating and
   * writing. The front accepted the comma and the API refused with 422; normalizing
   * here covers every write path (create, update, auto-save, batch), which
   * goes through `validate`. Only with a comma: `1.234` without a comma stays
   * a decimal point, so as not to guess the separator.
   */
  private normalizeDecimal(
    record: Record<string, unknown>,
    field: Field,
  ): void {
    if (field.type !== FIELD_TYPE.TEXT_SHORT) return
    if (field.format !== FIELD_FORMAT.DECIMAL) return
    const value = record[field.slug]
    if (typeof value !== 'string') return
    if (!value.includes(',')) return
    const normalized = FieldRules.parseLocalizedNumber(value)
    if (normalized !== null) record[field.slug] = normalized
  }

  /**
   * CPF, CNPJ and phone store only the digits (`tooling.md` §0.1): the masked
   * value becomes the digits before the rule, the validator `.parse()`
   * (_doc-lib.md, "quem tira a mascara antes da regra"). It applies to the field
   * format and to the configurable rule of the same name (`IS_CPF`), which runs
   * afterwards over the already normalized value.
   */
  private normalizeMasked(record: Record<string, unknown>, field: Field): void {
    if (field.type !== FIELD_TYPE.TEXT_SHORT) return
    if (!(field.slug in record)) return
    const keys = [field.format, ...(field.validations ?? []).map((v) => v.rule)]
    for (const key of keys) {
      record[field.slug] = MaskedText.parse(key, record[field.slug])
    }
  }

  private normalize(record: Record<string, unknown>, field: Field): void {
    this.normalizeDecimal(record, field)
    this.normalizeMasked(record, field)
  }

  /** Empty for `required`: absent, `null`, empty text. */
  private isEmpty(value: RowPayloadValue | undefined): boolean {
    return value === null || value === undefined || value === ''
  }

  /** The failures Zod reported: the field path and the rule of each one. */
  private schemaIssues(error: z.ZodError): ReadonlyArray<SchemaIssue> {
    const issues: SchemaIssue[] = []
    for (const issue of error.issues) {
      const found = issueRule(issue)
      if (!found) continue
      issues.push({ field: issue.path.join('.'), rule: found.rule })
    }
    return issues
  }

  /** The builder failure as a `FieldFailure`, by the field type and format. */
  private schemaFailure(field: Field, issue: SchemaIssue): FieldFailure {
    if (field.type === FIELD_TYPE.DATE) return 'row.value_date'

    if (ROW_FIELD_ARITY[field.type] !== 'single') {
      // The list item (`slug.0`) that is not text; the list itself, `array`.
      if (issue.field === field.slug) return 'row.value_list'
      if (
        field.type === FIELD_TYPE.DROPDOWN ||
        field.type === FIELD_TYPE.CATEGORY
      )
        return 'row.value_list_texts'
      return 'row.value_list_ids'
    }

    if (issue.rule === 'maxLength') {
      let max: number = RowSchemaBuilder.TEXT_MAX_LENGTH.TEXT_SHORT
      if (field.type === FIELD_TYPE.TEXT_LONG)
        max = RowSchemaBuilder.TEXT_MAX_LENGTH.TEXT_LONG
      return { key: 'row.value_text_max', params: { max: String(max) } }
    }
    // A rich text link outside http, https and mailto (`frontend.md` §8).
    if (issue.rule === 'richTextLink') return 'row.value_rich_text_link'
    const rule = VALUE_OBJECT_RULES.get(issue.rule)
    if (rule) return { rule }
    if (issue.rule === 'regex' && field.format) {
      const failure = REGEX_FAILURE[field.format]
      if (failure) return failure
    }
    return 'row.value_text'
  }

  /**
   * The shape of each present value, through the `shared/` `RowSchemaBuilder`.
   * Only what has a value goes: `required` and empty belong to `validateFieldValue`
   * (an empty list is also absence), and FIELD_GROUP descends item by item.
   */
  private shapeFailures(
    record: Readonly<Record<string, RowPayloadValue | undefined>>,
    fields: ReadonlyArray<Field>,
  ): Map<string, FieldFailure> {
    const present = fields.filter(
      (field) =>
        field.type !== FIELD_TYPE.FIELD_GROUP &&
        !this.isEmpty(record[field.slug]),
    )
    const failures = new Map<string, FieldFailure>()
    if (present.length === 0) return failures

    const definitions: FieldDefinition[] = present.map((field) => ({
      slug: field.slug,
      type: field.type,
      required: false,
      format: field.format ?? null,
      group: [],
    }))
    const values = Object.fromEntries(
      present.map((field) => [field.slug, record[field.slug]]),
    )

    const result = RowSchemaBuilder.build(definitions).safeParse(values)
    if (result.success) return failures

    for (const issue of this.schemaIssues(result.error)) {
      const field = present.find(
        (candidate) =>
          issue.field === candidate.slug ||
          issue.field.startsWith(`${candidate.slug}.`),
      )
      if (!field || failures.has(field.slug)) continue
      failures.set(field.slug, this.schemaFailure(field, issue))
    }
    return failures
  }

  /**
   * What the builder does not cover, per type: it depends on field data (option,
   * category tree), on the id provider or on the shape the database stores.
   * Runs after the shape, over a value that is already text or a list of text.
   */
  private async dataFailure(
    value: RowPayloadValue,
    field: Field,
    groups: GroupConfiguration[] | undefined,
    locale: Locale,
  ): Promise<FieldFailure | null> {
    const none = (): Promise<FieldFailure | null> => Promise.resolve(null)

    const validateIdList = (): Promise<FieldFailure | null> => {
      if (!Array.isArray(value)) return Promise.resolve('row.value_list')
      for (const item of value) {
        if (typeof item !== 'string' || !this.identifier.isValid(item)) {
          return Promise.resolve('row.value_list_ids')
        }
      }
      return Promise.resolve(null)
    }

    // Dispatch table by field type. Total over `FIELD_TYPE`: a new
    // type in the enum breaks compilation here instead of silently falling into a default.
    const VALIDATE_BY_TYPE = {
      // The builder accepts the typed decimal (`1.234,56`); the database only stores the
      // dotted form, which the normalization produces when there is a comma.
      [FIELD_TYPE.TEXT_SHORT]: (): Promise<FieldFailure | null> => {
        if (field.format !== FIELD_FORMAT.DECIMAL) return none()
        if (typeof value === 'string' && DECIMAL_REGEX.test(value))
          return none()
        return Promise.resolve('row.value_decimal')
      },
      [FIELD_TYPE.TEXT_LONG]: none,
      [FIELD_TYPE.DATE]: none,

      // An option outside the field list and more than one with `multiple: false`
      // passed. The value is the option `id` (what the form writes);
      // the label also matches, case-insensitive, for old and imported data.
      [FIELD_TYPE.DROPDOWN]: (): Promise<FieldFailure | null> => {
        if (!Array.isArray(value)) return none()
        if (!field.multiple && value.length > 1)
          return Promise.resolve('row.value_single_option')

        const known = new Set<string>()
        for (const option of field.dropdown ?? []) {
          known.add(option.id)
          known.add(option.label.trim().toLowerCase())
        }
        for (const item of value) {
          if (typeof item !== 'string') continue
          if (known.has(item) || known.has(item.trim().toLowerCase())) continue
          return Promise.resolve('row.value_unknown_option')
        }
        return none()
      },
      // Same rule as DROPDOWN: the node id (what the form writes) or the
      // label, case-insensitive. A missing category passed and the cell stayed
      // empty in the list.
      [FIELD_TYPE.CATEGORY]: (): Promise<FieldFailure | null> => {
        if (!Array.isArray(value)) return none()

        const known = new Set(
          CategoryTree.flatten(field.category ?? [], (node) => [
            node.id,
            node.label.trim().toLowerCase(),
          ]),
        )
        if (known.size === 0) return none()

        for (const item of value) {
          if (typeof item !== 'string') continue
          if (known.has(item) || known.has(item.trim().toLowerCase())) continue
          return Promise.resolve('row.value_unknown_category')
        }
        return none()
      },

      [FIELD_TYPE.FILE]: validateIdList,
      [FIELD_TYPE.RELATIONSHIP]: validateIdList,
      [FIELD_TYPE.USER]: validateIdList,
      [FIELD_TYPE.USER_GROUP]: validateIdList,

      [FIELD_TYPE.FIELD_GROUP]: (): Promise<FieldFailure | null> =>
        this.groupFailure(value, field, groups, locale),

      [FIELD_TYPE.REACTION]: none,
      [FIELD_TYPE.EVALUATION]: none,
      [FIELD_TYPE.HTML_CONTENT]: none,

      [FIELD_TYPE.CREATOR]: none,
      [FIELD_TYPE.IDENTIFIER]: none,
      [FIELD_TYPE.CREATED_AT]: none,
      [FIELD_TYPE.UPDATED_AT]: none,
      [FIELD_TYPE.UPDATER]: none,
      [FIELD_TYPE.TRASHED_AT]: none,
      [FIELD_TYPE.STATUS]: none,
    } as const

    return VALIDATE_BY_TYPE[field.type]()
  }

  /** Each FIELD_GROUP item, through the group fields (a single level, §2). */
  private async groupFailure(
    value: RowPayloadValue,
    field: Field,
    groups: GroupConfiguration[] | undefined,
    locale: Locale,
  ): Promise<FieldFailure | null> {
    if (!Array.isArray(value)) return 'row.value_object_list'

    // Without the group configuration there is nothing to validate against.
    const groupConfig = groups?.find((g) => g.slug === field.group?.slug)
    if (!groupConfig) return null

    const groupFields = groupConfig.fields.filter(
      (groupField) => !groupField.native && !groupField.trashed,
    )

    for (let i = 0; i < value.length; i++) {
      const item = value[i]
      if (typeof item !== 'object' || item === null) {
        return { key: 'row.value_item_object', params: { index: String(i) } }
      }
      for (const groupField of groupConfig.fields)
        this.normalize(item, groupField)
      const record: RowFieldGroupItem = { ...item }
      const shapes = this.shapeFailures(record, groupFields)

      for (const groupField of groupFields) {
        const fieldError = await this.validateFieldValue(
          record[groupField.slug],
          groupField,
          shapes,
          groups,
          locale,
        )
        if (fieldError) {
          return {
            key: 'row.value_item_field',
            params: {
              index: String(i),
              name: groupField.name,
              error: this.failures.text(locale, fieldError),
            },
          }
        }
      }
    }
    return null
  }

  private async validateFieldValue(
    // `undefined` is the slug absent from the payload: the `RowPayload` index does not
    // declare it, but at runtime it is what arrives when the field was not sent.
    value: RowPayloadValue | undefined,
    field: Field,
    shapes: ReadonlyMap<string, FieldFailure>,
    groups: GroupConfiguration[] | undefined,
    locale: Locale,
  ): Promise<FieldFailure | null> {
    const isRequired = field.required ?? false

    if (value === null || value === undefined || value === '') {
      if (isRequired) return 'row.value_required'
      return null
    }

    // An empty list is also absence. Without this the `required` of the seven list
    // types (DROPDOWN, CATEGORY, FILE, USER, USER_GROUP, RELATIONSHIP and
    // FIELD_GROUP) was enforced by nobody on the server: the client sends `[]`
    // for an empty field, and `[]` went straight through the guard above.
    if (isRequired && Array.isArray(value) && value.length === 0) {
      return 'row.value_required'
    }

    const shape = shapes.get(field.slug)
    if (shape) return shape

    return this.dataFailure(value, field, groups, locale)
  }

  /**
   * The loop below walks the **fields**, not the payload keys: a key that
   * no field declares was never looked at by anyone. Since the route body is
   * `z.record(z.unknown())` and the row `strict` accepts every path the
   * `RowStore` injects, `creator`, `trashedAt` and `sharedRowSlug` reached
   * the `$set` coming from the client.
   *
   * Two families fail here:
   *  - a native the path did not declare in `allowNative`;
   *  - a key with `.` or `$`, which in Mongo is a subdocument path or an operator,
   *    and never a field slug (`Slug.PATTERN` accepts neither of the two).
   */
  private rejectForeignKeys(
    payload: RowPayload,
    errors: RowValidationErrors,
    allowNative: ReadonlyArray<RowNativeKey>,
    locale: Locale,
  ): void {
    const allowed = new Set<string>(allowNative)

    for (const key of Object.keys(payload)) {
      if (key.includes('.') || key.startsWith('$')) {
        errors[key] = this.failures.text(locale, 'row.value_invalid_key')
        continue
      }

      if (NATIVE_KEYS.has(key) && !allowed.has(key)) {
        errors[key] = this.failures.text(locale, 'row.value_native_key')
      }
    }
  }

  /**
   * Does the validator enforce this field on create (`required` and shape)? It does not enforce
   * natives, REACTION and EVALUATION (own endpoint), HTML_CONTENT (render only)
   * nor an N:N relationship managed by the repeater (`formMode: 'manage'`): the
   * links are born through the `/links` endpoints, **after** the row exists,
   * so the create payload does not carry the value -- same rule as the frontend
   * `isManagedRelationship`.
   */
  requiresValueOnCreate(field: Field): boolean {
    if (VALIDATION_SKIPPED_TYPES.has(field.type)) return false
    if (field.native) return false
    return !this.isManagedRelationship(field)
  }

  private isManagedRelationship(field: Field): boolean {
    if (field.type !== FIELD_TYPE.RELATIONSHIP) return false
    if (field.relationship?.formMode !== 'manage') return false
    if (!field.multiple) return false
    return Boolean(field.relationship?.mirror?.multiple)
  }

  /** Errors per slug, or `null` when the payload passes. */
  async validate(
    payload: RowPayload,
    fields: Field[],
    groups?: GroupConfiguration[],
    options: RowPayloadValidateOptions = {},
  ): Promise<RowValidationErrors | null> {
    const errors: RowValidationErrors = {}
    const locale = options.locale ?? BASE_LOCALE

    this.rejectForeignKeys(payload, errors, options.allowNative ?? [], locale)

    // REACTION and EVALUATION have their own endpoint; HTML_CONTENT only exists for
    // rendering. RELATIONSHIP **goes in**: `required: true` on a relationship is
    // enforced here, and a direct POST to the API without the field does not pass.
    // An N:N relationship managed by the repeater stays out: see
    // `requiresValueOnCreate`.
    const checked = fields.filter(
      (field) =>
        this.requiresValueOnCreate(field) &&
        (!options.skipMissing || field.slug in payload),
    )
    for (const field of checked) this.normalize(payload, field)

    const shapes = this.shapeFailures(payload, checked)

    for (const field of checked) {
      const error = await this.validateFieldValue(
        payload[field.slug],
        field,
        shapes,
        groups,
        locale,
      )
      if (error) errors[field.slug] = this.failures.text(locale, error)
    }

    if (Object.keys(errors).length > 0) return errors
    return null
  }
}
