import { zodResolver } from '@hookform/resolvers/zod'
import type { Resolver } from 'react-hook-form'

import { m } from '#/paraglide/messages.js'
import { RowSchemaBuilder, z } from '@lowcodejs/shared'
import type {
  FieldDefinition,
  FieldFormat,
  RowPayload,
  WorkspaceFieldShowResponse,
} from '@lowcodejs/shared'

import { FIELD_FORMAT } from './entity'
import {
  buildFieldValidator,
  isUserFormField,
  mountRowValue,
  resolveFieldLabel,
} from './table'
import type { FieldValue, RowValues } from './table'
import { ScreenMessages } from './validator-messages'
import type { ScreenTexts } from './validator-messages'

/**
 * `draft` is the auto-save: the record may still miss required fields.
 * `publish` is "Salvar": the field definitions' required flag applies.
 */
export type RowSchemaMode = 'draft' | 'publish'

/**
 * The record form validated by the same `RowSchemaBuilder` the API uses
 * (`_standards/architecture.md` §10): format, text ceiling, date, arity and
 * required come from `@lowcodejs/shared`, not from a copy on the screen.
 * What the builder does not cover (the configurable `validations[]` rules)
 * stays in `buildFieldValidator`.
 */
export class RowFormSchema {
  /**
   * The screen text per rule each format reports. The shared texts are the
   * generic ones ("Formato inválido"); the form names the expected format.
   */
  private static readonly FORMAT_MESSAGES = {
    [FIELD_FORMAT.EMAIL]: { emailFormat: m.rows_validation_format_email },
    [FIELD_FORMAT.URL]: { regex: m.rows_validation_format_url },
    [FIELD_FORMAT.INTEGER]: { regex: m.rows_validation_format_integer },
    [FIELD_FORMAT.DECIMAL]: { regex: m.rows_validation_format_decimal },
    [FIELD_FORMAT.PHONE]: { phoneFormat: m.rows_validation_format_phone },
    [FIELD_FORMAT.CPF]: {
      cpfMask: m.rows_validation_format_cpf,
      cpfCheckDigit: m.rows_validation_cpf_check_digit,
    },
    [FIELD_FORMAT.CNPJ]: {
      cnpjMask: m.rows_validation_format_cnpj,
      cnpjCheckDigit: m.rows_validation_cnpj_check_digit,
    },
    [FIELD_FORMAT.ALPHA_NUMERIC]: {},
    [FIELD_FORMAT.PASSWORD]: {},
    [FIELD_FORMAT.RICH_TEXT]: {},
    [FIELD_FORMAT.PLAIN_TEXT]: {},
    [FIELD_FORMAT.DD_MM_YYYY]: {},
    [FIELD_FORMAT.MM_DD_YYYY]: {},
    [FIELD_FORMAT.YYYY_MM_DD]: {},
    [FIELD_FORMAT.DD_MM_YYYY_HH_MM_SS]: {},
    [FIELD_FORMAT.MM_DD_YYYY_HH_MM_SS]: {},
    [FIELD_FORMAT.YYYY_MM_DD_HH_MM_SS]: {},
    [FIELD_FORMAT.DD_MM_YYYY_DASH]: {},
    [FIELD_FORMAT.MM_DD_YYYY_DASH]: {},
    [FIELD_FORMAT.YYYY_MM_DD_DASH]: {},
    [FIELD_FORMAT.DD_MM_YYYY_HH_MM_SS_DASH]: {},
    [FIELD_FORMAT.MM_DD_YYYY_HH_MM_SS_DASH]: {},
    [FIELD_FORMAT.YYYY_MM_DD_HH_MM_SS_DASH]: {},
  } satisfies Record<FieldFormat, ScreenTexts>

  /**
   * The resolver of a record form (`_standards/frontend.md` §4, dynamic form):
   * the Zod schema built by `formSchema` from the table fields, through
   * `zodResolver`. It validates only the fields React Hook Form asks for
   * (`options.names`: the touched field on `onTouched`, the mounted ones on
   * submit) and that are still mounted, as the per-field `rules` did: a field the
   * form does not draw (hidden by a conditional rule, a relationship the card
   * leaves out) never blocks it. `raw` keeps the form values as typed: the
   * payload is built on submit (`buildRowPayload`).
   */
  static resolver(
    fields: ReadonlyArray<WorkspaceFieldShowResponse>,
  ): Resolver<RowValues> {
    return async (values, context, options) => {
      const names = new Set<string>(options.names ?? [])
      const asked = fields.filter(
        (field) =>
          names.has(field.slug) && options.fields[field.slug]?.mount !== false,
      )
      const resolve = zodResolver<RowValues, unknown, unknown>(
        RowFormSchema.formSchema(asked),
        { error: RowFormSchema.messages(asked).error },
        { raw: true },
      )
      return resolve(values, context, options)
    }
  }

  /**
   * The record form schema, one entry per user field: the required flag and the
   * configurable rules (`buildFieldValidator`) on the form value, then the value
   * as it goes in the payload (`mountRowValue`) through the `RowSchemaBuilder`
   * rule of that field. The payload rule runs only when the first passes, so the
   * field shows one message.
   */
  static formSchema(
    fields: ReadonlyArray<WorkspaceFieldShowResponse>,
  ): z.ZodType<unknown, RowValues> {
    const formFields = fields.filter(isUserFormField)
    const payload = RowSchemaBuilder.build(
      RowFormSchema.definitions(formFields, 'draft'),
    ).shape

    return z.object(
      Object.fromEntries(
        formFields.map((field) => [
          field.slug,
          RowFormSchema.fieldRule(field, payload[field.slug]),
        ]),
      ),
    )
  }

  private static fieldRule(
    field: WorkspaceFieldShowResponse,
    payloadRule: z.ZodType | undefined,
  ): z.ZodType<unknown, FieldValue> {
    const value = z.custom<FieldValue>().superRefine((input, context) => {
      const message = buildFieldValidator(field, input)
      if (message === undefined) return
      context.addIssue({ code: 'custom', input, message })
    })
    if (payloadRule === undefined) return value

    return value
      .transform((input): unknown => mountRowValue(input, field))
      .pipe(payloadRule)
  }

  /**
   * The rule of one field outside a record form (the user metadata resolver):
   * the required flag and the configurable rules first, then the shared schema.
   */
  static validateField(
    field: WorkspaceFieldShowResponse,
    value: FieldValue,
  ): string | true {
    const ruleError = buildFieldValidator(field, value)
    if (ruleError !== undefined) return ruleError
    const schemaError = RowFormSchema.fieldError(field, value)
    if (schemaError !== undefined) return schemaError
    return true
  }

  /** The shared schema error of one field value, as it goes in the payload. */
  static fieldError(
    field: WorkspaceFieldShowResponse,
    value: FieldValue,
  ): string | undefined {
    const errors = RowFormSchema.payloadErrors(
      { [field.slug]: mountRowValue(value, field) },
      [field],
      'draft',
    )
    return errors[field.slug]
  }

  /**
   * The errors of a record payload, by field slug (empty when valid). `fields`
   * is the list the payload was built from; a key the list does not declare is
   * not validated.
   */
  static payloadErrors(
    payload: RowPayload,
    fields: ReadonlyArray<WorkspaceFieldShowResponse>,
    mode: RowSchemaMode,
  ): Record<string, string> {
    const formFields = fields.filter(isUserFormField)
    const validator = RowSchemaBuilder.build(
      RowFormSchema.definitions(formFields, mode),
    )
    const result = validator.safeParse(payload, {
      error: RowFormSchema.messages(formFields).error,
    })
    if (result.success) return {}

    // The first message of each field, as the form shows one per field.
    return Object.fromEntries(
      result.error.issues
        .toReversed()
        .map((issue) => [issue.path.join('.'), issue.message]),
    )
  }

  private static definitions(
    fields: ReadonlyArray<WorkspaceFieldShowResponse>,
    mode: RowSchemaMode,
  ): Array<FieldDefinition> {
    return fields.map((field) => ({
      slug: field.slug,
      type: field.type,
      required: mode === 'publish' && field.required,
      format: field.format,
      // The record payload never carries a FIELD_GROUP (`isUserFormField`).
      group: [],
    }))
  }

  private static messages(
    fields: ReadonlyArray<WorkspaceFieldShowResponse>,
  ): ScreenMessages {
    const rules: Record<string, () => string> = {}
    const labels: Record<string, () => string> = {}
    for (const field of fields) {
      labels[field.slug] = (): string => resolveFieldLabel(field, 'form')
      if (field.format === null) continue
      for (const [rule, text] of Object.entries(
        RowFormSchema.FORMAT_MESSAGES[field.format],
      )) {
        rules[`${field.slug}.${rule}`] = text
      }
    }
    return new ScreenMessages(rules, labels)
  }
}
