import { ROW_FIELD_ARITY, ROW_PAYLOAD_EXCLUDED } from './field.js'
import type { FieldDefinition } from './field.js'
import { FIELD_FORMAT } from '../enums/field-format.js'
import type { FieldFormat } from '../enums/field-format.js'
import { FIELD_TYPE } from '../enums/field-type.js'
import { RichText } from '../records/rich-text.js'
import { cnpj, cpf, emailFormat, isSafeHref, phone, z } from '../validator.js'
import { Cnpj } from '../value-objects/cnpj.js'
import { Cpf } from '../value-objects/cpf.js'
import { Phone } from '../value-objects/phone.js'

type TextRule = z.ZodString

/**
 * The Zod schema of the create/edit row payload, built from the
 * table's field definitions: the same builder in the frontend form
 * and in the backend (_standards/architecture.md §10).
 *
 * Covers the value shape: arity per type, text ceiling, TEXT_SHORT
 * format (through the value objects), date and requiredness. What depends on
 * data outside the payload -- an existing DROPDOWN option, a tree category,
 * an existing id, uniqueness -- stays in the backend, which has the database.
 *
 * An empty string is `null` here (the form sends `''` for an empty input): the
 * required field refuses it, the optional one accepts it.
 */
export class RowSchemaBuilder {
  /**
   * Text ceiling of the dynamic field (`backend.md` §3: every text has a ceiling). The
   * short one fits long URLs and e-mails; the long one fits the rich editor content.
   */
  static readonly TEXT_MAX_LENGTH = {
    TEXT_SHORT: 1_000,
    TEXT_LONG: 200_000,
  } as const

  /** A decimal typed as in Brazil (`1.234,56`) or as the API stores it (`1234.56`). */
  static readonly DECIMAL_PATTERN =
    /^-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$|^-?\d+(?:\.\d+)?$/

  /**
   * What each TEXT_SHORT format adds to the text. `null` = a format without a
   * rule (free text, password with its own rule, the TEXT_LONG and DATE ones, which
   * only say how to render). Written, not absent: a new format breaks the
   * compilation here instead of passing without validation.
   */
  private static readonly FORMAT_RULES = {
    [FIELD_FORMAT.EMAIL]: (rule: TextRule) => rule.pipe(emailFormat()),
    [FIELD_FORMAT.URL]: (rule: TextRule) => rule.regex(/^https?:\/\/.+/),
    [FIELD_FORMAT.INTEGER]: (rule: TextRule) => rule.regex(/^-?\d+$/),
    [FIELD_FORMAT.DECIMAL]: (rule: TextRule) =>
      rule.regex(RowSchemaBuilder.DECIMAL_PATTERN),
    // Stores digits only: `Phone.parse` removes the mask before the rule.
    [FIELD_FORMAT.PHONE]: (rule: TextRule) =>
      rule.transform((value) => Phone.parse(value)).pipe(phone()),
    [FIELD_FORMAT.CNPJ]: (rule: TextRule) =>
      rule.transform((value) => Cnpj.parse(value)).pipe(cnpj()),
    [FIELD_FORMAT.CPF]: (rule: TextRule) =>
      rule.transform((value) => Cpf.parse(value)).pipe(cpf()),

    // ALPHA_NUMERIC is the default of a new short text and of templates,
    // imports and the column analyzer: free text. Only letters and digits is
    // the configurable rule `IS_ALPHA_NUMERIC`, not the format.
    [FIELD_FORMAT.ALPHA_NUMERIC]: null,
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
  } satisfies Record<
    FieldFormat,
    ((rule: TextRule) => z.ZodType<string>) | null
  >

  /** The row payload validator for the given fields. */
  static build(fields: ReadonlyArray<FieldDefinition>) {
    return z.object(RowSchemaBuilder.properties(fields))
  }

  /** `''` is `null`: the empty input of a form is the absence of a value. */
  private static emptyToNull<Schema extends z.ZodType>(schema: Schema) {
    return z.preprocess((value) => {
      if (value === '') return null
      return value
    }, schema)
  }

  private static properties(fields: ReadonlyArray<FieldDefinition>) {
    return Object.fromEntries(
      RowSchemaBuilder.inPayload(fields).map((field) => [
        field.slug,
        RowSchemaBuilder.rule(field),
      ]),
    )
  }

  /** The subfields of a FIELD_GROUP item: a group does not nest a group. */
  private static groupProperties(fields: ReadonlyArray<FieldDefinition>) {
    return Object.fromEntries(
      RowSchemaBuilder.inPayload(fields).map((field) => [
        field.slug,
        RowSchemaBuilder.flatRule(field),
      ]),
    )
  }

  private static inPayload(fields: ReadonlyArray<FieldDefinition>) {
    return fields.filter((field) => !ROW_PAYLOAD_EXCLUDED[field.type])
  }

  private static rule(field: FieldDefinition): z.ZodType {
    if (ROW_FIELD_ARITY[field.type] !== 'embedded') {
      return RowSchemaBuilder.flatRule(field)
    }

    const items = z.array(
      z.object(RowSchemaBuilder.groupProperties(field.group)),
    )
    if (field.required) return RowSchemaBuilder.notEmpty(items)
    return items.nullable().optional()
  }

  /** The list has at least one item (`array.notEmpty`). */
  private static notEmpty<Item extends z.ZodType>(list: z.ZodArray<Item>) {
    return list.refine((value) => value.length > 0, {
      params: { rule: 'array.notEmpty' },
    })
  }

  /** A field that is not FIELD_GROUP: text or a list of text. */
  private static flatRule(field: FieldDefinition): z.ZodType {
    if (ROW_FIELD_ARITY[field.type] === 'single') {
      const text = RowSchemaBuilder.text(field)
      if (field.required) return RowSchemaBuilder.emptyToNull(text)
      return RowSchemaBuilder.emptyToNull(text.nullable().optional())
    }

    const list = z.array(RowSchemaBuilder.emptyToNull(z.string().trim()))
    if (field.required) return RowSchemaBuilder.notEmpty(list)
    return list.nullable().optional()
  }

  private static text(field: FieldDefinition): z.ZodType<string> {
    if (field.type === FIELD_TYPE.DATE) {
      return z
        .string()
        .trim()
        .refine((value) => !Number.isNaN(new Date(value).getTime()), {
          params: { rule: 'isoDate' },
        })
    }
    if (field.type === FIELD_TYPE.TEXT_LONG) {
      const long = z.string().max(RowSchemaBuilder.TEXT_MAX_LENGTH.TEXT_LONG)
      if (field.format === FIELD_FORMAT.RICH_TEXT) {
        // The links of a rich text value stay inside http, https and mailto
        // (`frontend.md` §8): React 19 blocks `javascript:` but not `data:`, so the
        // check is on writing, here and in the backend through the same builder.
        return long.refine(
          (value) => RichText.hrefs(value).every((href) => isSafeHref(href)),
          { params: { rule: 'richTextLink' } },
        )
      }
      return long
    }

    const text = z
      .string()
      .trim()
      .max(RowSchemaBuilder.TEXT_MAX_LENGTH.TEXT_SHORT)
    if (field.format === null) return text
    const format = RowSchemaBuilder.FORMAT_RULES[field.format]
    if (format === null) return text
    return format(text)
  }
}
