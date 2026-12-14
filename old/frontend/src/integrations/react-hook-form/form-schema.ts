import { isRecord } from '#/lib/payload-guard'
import {
  FIELD_FORMATS,
  FIELD_TYPES,
  MENU_ITEM_TYPE,
  TABLE_STYLE,
  enumOf,
  permissionBinding,
  z,
} from '@lowcodejs/shared'
import type { FieldFormat, FieldType } from '@lowcodejs/shared'

/** The type and format choices include empty: it is the screen state. */
export type FieldTypeChoice = '' | FieldType
export type FieldFormatChoice = '' | FieldFormat

/** A validation error: the field path and the message. */
export type ValidationIssue = {
  readonly field: string
  readonly message: string
}

/**
 * The pieces a form adds on top of the `@lowcodejs/shared` validators
 * (`_standards/frontend.md` §4). The request body and its rules live in the
 * shared package, the same on screen and in the API; what lives here is only
 * what the **screen** holds and the API never receives: the file picker, the
 * value an editor draws, the text input that is still blank, the type choice
 * nobody made yet, and the requirements a screen derives from a sibling field.
 *
 * Client validation is a convenience for whoever types; the server one is the
 * one that protects the data.
 */
export class FormSchema {
  static readonly FIELD_TYPE_CHOICES: ReadonlyArray<FieldTypeChoice> = [
    '',
    ...FIELD_TYPES,
  ]

  static readonly FIELD_FORMAT_CHOICES: ReadonlyArray<FieldFormatChoice> = [
    '',
    ...FIELD_FORMATS,
  ]

  /**
   * The three views every table has, the only ones the creation screens (new
   * table, file import) build. A stricter client is safe.
   */
  static basicTableStyle() {
    return z.enum([TABLE_STYLE.LIST, TABLE_STYLE.GALLERY, TABLE_STYLE.DOCUMENT])
  }

  /** A value without a schema (the picker `File`): a list. */
  static fileList<T = File>(): z.ZodType<Array<T>, Array<T>> {
    return z.custom<Array<T>>((value) => Array.isArray(value))
  }

  /**
   * A value whose shape belongs to the component that draws it (category tree,
   * dropdown options, label parts). It passes as it came; only the output type
   * is `T` (typescript-eslint.io/rules/no-unsafe-assignment).
   */
  static editorShape<T>(): z.ZodType<T, T> {
    return z.custom<T>(() => true)
  }

  /**
   * Target of a protected action as the form holds it: the shared
   * `permissionBinding` without the `group` default, because the form always
   * holds the group (`null` when none) and input and output stay the same type.
   */
  static permissionBinding() {
    const binding = permissionBinding()
    return binding.extend({ group: binding.shape.group.removeDefault() })
  }

  /** Trimmed text with a ceiling; the form starts it as `''`, which passes. */
  static text(maxLength = 255): z.ZodString {
    return z.string().trim().max(maxLength)
  }

  /**
   * A text the form holds as `null` when blank (a layout role, an optional
   * id): the empty input is `null` too.
   */
  static nullableText(
    maxLength = 255,
  ): z.ZodType<string | null, string | null> {
    return z
      .string()
      .trim()
      .max(maxLength)
      .nullable()
      .transform((value) => {
        if (value === '') return null
        return value
      })
  }

  /**
   * A text the form leaves blank: `''` is absence (`null`) **before** the rule,
   * so a blank optional field never fails its format or its minimum.
   */
  static blankAsNull<TOutput>(
    schema: z.ZodType<TOutput, string | null | undefined>,
    maxLength = 255,
  ): z.ZodOptional<
    z.ZodPipe<
      z.ZodPipe<
        z.ZodOptional<z.ZodNullable<z.ZodString>>,
        z.ZodTransform<string | null | undefined, string | null | undefined>
      >,
      z.ZodType<TOutput, string | null | undefined>
    >
  > {
    return z
      .string()
      .max(maxLength)
      .nullable()
      .optional()
      .transform((value) => {
        if (value === '') return null
        return value
      })
      .pipe(schema)
      .optional()
  }

  /**
   * The table hooks code must be in the form of an async IIFE. Empty is valid:
   * it means "no hook". The server VM runs it, and the shape is the contract
   * between the two.
   */
  static isValidIIFE(code: string): boolean {
    const trimmed = code.trim()
    if (trimmed === '') return true
    return trimmed.startsWith('(async') && trimmed.endsWith('})();')
  }

  /** A hook code text that must be an async IIFE (`isValidIIFE`). */
  static asyncIife() {
    return z.string().refine((code) => FormSchema.isValidIIFE(code), {
      params: { rule: 'asyncIife' },
    })
  }

  /**
   * The field type in the **form**, which accepts empty while nobody has
   * chosen. Being required lives in a rule, not in the type: with the strict
   * enum the form `defaultValues` (`type: ''`) would not compile.
   */
  static fieldTypeChosen(): z.ZodType<FieldTypeChoice, FieldTypeChoice> {
    return enumOf(FormSchema.FIELD_TYPE_CHOICES).refine(
      (value) => value !== '',
      { params: { rule: 'required' } },
    )
  }

  /**
   * The field (a path from the form root: `dropdown`, `relationship.tableId`)
   * is required when the **field type** is one of the given ones. It reports on
   * its own field, which is what makes the error mark the right input.
   */
  static requiredForFieldType<TShape extends z.ZodRawShape>(
    schema: z.ZodObject<TShape>,
    field: string,
    ...types: ReadonlyArray<string>
  ): z.ZodObject<TShape> {
    return FormSchema.requiredWhenType(
      schema,
      'requiredForFieldType',
      field.split('.'),
      types,
    )
  }

  /** The field is required when the menu is of one of the given types. */
  static requiredForMenuType<TShape extends z.ZodRawShape>(
    schema: z.ZodObject<TShape>,
    field: keyof TShape & string,
    ...types: ReadonlyArray<string>
  ): z.ZodObject<TShape> {
    return FormSchema.requiredWhenType(
      schema,
      'requiredForMenuType',
      [field],
      types,
    )
  }

  /** The menu extension module: requires the `pkg` + `extensionId` pair. */
  static extensionRequired<TShape extends z.ZodRawShape>(
    schema: z.ZodObject<TShape>,
  ): z.ZodObject<TShape> {
    return schema.superRefine((value, context) => {
      if (FormSchema.typeOf(value) !== MENU_ITEM_TYPE.EXTENSION_MODULE) return

      const extension = FormSchema.valueAt(value, 'extension')
      if (isRecord(extension) && extension.pkg && extension.extensionId) return

      context.addIssue({
        code: 'custom',
        input: extension,
        path: ['extension'],
        params: { rule: 'extensionRequired' },
      })
    })
  }

  /** A syntactically valid URL in `url`, when the menu is of the external type. */
  static validUrl<TShape extends z.ZodRawShape>(
    schema: z.ZodObject<TShape>,
  ): z.ZodObject<TShape> {
    return schema.superRefine((value, context) => {
      if (FormSchema.typeOf(value) !== MENU_ITEM_TYPE.EXTERNAL) return

      const url = FormSchema.valueAt(value, 'url')
      if (typeof url !== 'string' || url === '') return
      if (URL.canParse(url)) return

      context.addIssue({
        code: 'custom',
        input: url,
        path: ['url'],
        params: { rule: 'validUrl' },
      })
    })
  }

  /**
   * The errors of a parse that failed, or `null` when the failure is not a
   * validation one (that one keeps bubbling up).
   *
   * Only for state that is not a form: the Row Access sheet builds the config
   * in its own state. A form validates through `zodResolver`, never through here.
   */
  static issues(error: unknown): ReadonlyArray<ValidationIssue> | null {
    if (!(error instanceof z.ZodError)) return null

    return error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }))
  }

  private static requiredWhenType<TShape extends z.ZodRawShape>(
    schema: z.ZodObject<TShape>,
    rule: 'requiredForMenuType' | 'requiredForFieldType',
    dependent: ReadonlyArray<string>,
    types: ReadonlyArray<string>,
  ): z.ZodObject<TShape> {
    return schema.superRefine((value, context) => {
      const type = FormSchema.typeOf(value)
      if (type === null || !types.includes(type)) return

      let current: unknown = value
      for (const key of dependent) {
        current = FormSchema.valueAt(current, key)
      }
      if (!FormSchema.isBlank(current)) return

      context.addIssue({
        code: 'custom',
        input: current,
        path: [...dependent],
        params: { rule },
      })
    })
  }

  /** Empty (`''`, `null`, `[]`, the empty document of the rich text editor). */
  private static isBlank(value: unknown): boolean {
    if (value === null || value === undefined) return true
    if (typeof value === 'string') {
      return value.trim() === '' || value === '<p></p>'
    }
    if (Array.isArray(value)) return value.length === 0

    return false
  }

  /** The text `type` of an object, proven instead of asserted. */
  private static typeOf(source: unknown): string | null {
    if (!isRecord(source)) return null
    if (typeof source.type !== 'string') return null

    return source.type
  }

  /** The value under `key` of a record, or `undefined` for anything else. */
  private static valueAt(source: unknown, key: string): unknown {
    if (!isRecord(source)) return undefined
    return source[key]
  }
}
