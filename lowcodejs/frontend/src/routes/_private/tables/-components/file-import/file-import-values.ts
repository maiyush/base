import type { FieldErrors, Path } from 'react-hook-form'

import { firstErrorMessage } from '#/integrations/react-hook-form/field-value'
import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import {
  FIELD_TYPE,
  FILE_IMPORT_DELIMITER,
  FILE_IMPORT_ON_MISSING,
  FILE_IMPORT_RELATION_MODE,
  FILE_IMPORT_STEPS,
  TABLE_STYLE,
} from '#/lib/entity'
import type { FileImportStep } from '#/lib/entity'
import { choice } from '#/lib/list-search'
import { isUnknownList } from '#/lib/payload-guard'
import { m } from '#/paraglide/messages.js'
import type {
  Infer,
  WorkspaceTableImportColumnResponse,
} from '@lowcodejs/shared'
import {
  FIELD_TYPES,
  enumOf,
  requiredText,
  tableName,
  z,
} from '@lowcodejs/shared'

const fileImportOption = z.object({
  label: requiredText(),
  // Plural because of merging: two spellings, a single option.
  values: z.array(FormSchema.text(1000)).min(1),
})

const fileImportRelation = z
  .object({
    mode: z.enum(FILE_IMPORT_RELATION_MODE),
    targetTableId: FormSchema.nullableText(),
    targetTableName: FormSchema.nullableText(40),
    matchFieldId: FormSchema.nullableText(),
    onMissing: z.enum(FILE_IMPORT_ON_MISSING),
  })
  .nullable()

const fileImportColumn = z.object({
  index: z.number().int().min(0),
  name: requiredText(),
  // Without the `''` of the other type choices: a column without a type is not a
  // savable state, and letting the empty value through would spread narrowing
  // across the whole screen.
  type: enumOf(FIELD_TYPES),
  format: enumOf(FormSchema.FIELD_FORMAT_CHOICES).nullable(),
  included: z.boolean(),
  multiple: z.boolean(),
  normalizeCase: z.boolean(),
  // Token, never the character; the pair is `TABLE_IMPORT_DELIMITER` on the
  // backend.
  delimiter: z.enum(FILE_IMPORT_DELIMITER).nullable(),
  options: z.array(fileImportOption),
  relation: fileImportRelation,
})

/**
 * The whole file import wizard form, in a single `useForm`. The body is
 * `WorkspaceTableImportCommitValidator`, with a deliberate difference:
 * `sheetId` and `headerRowIndex` live here along with `listName` and `columns`
 * because navigating between steps is `form.trigger([...step fields])`; a step
 * without a field in the schema would have nothing to validate.
 *
 * `relation` is nullable even for a RELATIONSHIP column: the screen is what
 * blocks "Próximo" while the target has not been chosen.
 */
export const WorkspaceTableImportValidator = z.object({
  listName: tableName(),
  sheetId: FormSchema.nullableText(),
  headerRowIndex: z.number().int().min(0).max(7),
  style: FormSchema.basicTableStyle(),
  columns: z.array(fileImportColumn).min(1),
})

export type TableFileImportFormValues = Infer<
  typeof WorkspaceTableImportValidator
>

export type TableFileImportColumnValues =
  TableFileImportFormValues['columns'][number]

export type TableFileImportOption =
  TableFileImportColumnValues['options'][number]

export const tableFileImportDefaultValues: TableFileImportFormValues = {
  listName: '',
  sheetId: null,
  headerRowIndex: 0,
  style: TABLE_STYLE.LIST,
  columns: [],
}

/**
 * The fields each step validates before letting the user move on.
 *
 * A lookup object because they are five cases discriminated by the step index —
 * rule 6. `upload` and `progress` have no field: the first comes before the
 * form and the last comes after the commit.
 */
export const FILE_IMPORT_STEP_FIELDS = {
  upload: [],
  name: ['listName', 'sheetId', 'headerRowIndex'],
  columns: ['columns'],
  review: ['style'],
  progress: [],
} as const satisfies Record<
  FileImportStep,
  ReadonlyArray<Path<TableFileImportFormValues>>
>

/**
 * Field → index of the step that draws it.
 *
 * It is the addition the react-hook-form wizard recipe asks for beyond the
 * per-step `trigger`: a 409 on a step 3 field arrives when the user is
 * on step 4, and without this map the error stays marked on a screen they are not seeing.
 *
 * It comes from `FILE_IMPORT_STEP_FIELDS`, not from a second list: two lists
 * diverge the day a field changes step.
 */
const FIELD_STEP = new Map<string, number>(
  FILE_IMPORT_STEPS.flatMap((step, index) =>
    FILE_IMPORT_STEP_FIELDS[step].map((field) => [field, index] as const),
  ),
)

/**
 * The **first** step that has an error among the keys the API returned, or
 * `null` when none of them is a wizard field.
 *
 * The API key is a path (`columns.3.name`), and the field is its root — the
 * same unfolding `applyHTTPErrorToForm` does to find the input.
 */
export function firstStepWithError(keys: ReadonlyArray<string>): number | null {
  let lowest: number | null = null

  for (const key of keys) {
    let field = key
    const dot = key.indexOf('.')
    if (!FIELD_STEP.has(key) && dot > 0) field = key.slice(0, dot)

    const index = FIELD_STEP.get(field)
    if (index === undefined) continue
    if (lowest === null || index < lowest) lowest = index
  }

  return lowest
}

/**
 * A column analysis turning into editable configuration.
 *
 * The backend suggestion comes in as the **initial value**, not as a decision: everything
 * here is editable on step 3. `options` is already born from the distinct values
 * because that is what makes Seleção and Tags work without a second click — each
 * spelling becomes a single-value option, and merging is what joins two.
 */
export function columnValuesFromAnalysis(
  column: WorkspaceTableImportColumnResponse,
): TableFileImportColumnValues {
  let options: TableFileImportColumnValues['options'] = []
  if (column.suggestedType === FIELD_TYPE.DROPDOWN) {
    options = optionsFromAnalysis(column)
  }

  return {
    index: column.index,
    name: column.name,
    type: column.suggestedType,
    // `''` and not `null`: it is the empty value of the screen selects. The conversion to
    // `null` happens on commit, because the backend enum does not know `''`.
    format: column.suggestedFormat ?? '',
    included: true,
    multiple: column.suggestedMultiple,
    normalizeCase: true,
    delimiter: column.detectedDelimiter,
    options,
    relation: null,
  }
}

/**
 * The separator `Select` value, narrowed to the token.
 *
 * Base UI `onValueChange` hands a `string`; the field only accepts the five
 * tokens. Narrowing here is what keeps `FILE_IMPORT_DELIMITER` as the single
 * source — and it was the lack of this narrowing that let `"COMMA"` into a
 * field declared `maxLength(4)`, locking step 3 without a message.
 */
export function toDelimiter(
  value: string,
): TableFileImportColumnValues['delimiter'] {
  return choice(value, Object.values(FILE_IMPORT_DELIMITER)) ?? null
}

/** Each distinct value becomes a single-spelling option. Merging joins two. */
export function optionsFromAnalysis(
  column: WorkspaceTableImportColumnResponse,
): TableFileImportColumnValues['options'] {
  return column.distinctValues.map((entry) => ({
    label: entry.value,
    values: [entry.value],
  }))
}

/** The relationship panel default, open the first time. */
export function defaultRelation(
  columnName: string,
): NonNullable<TableFileImportColumnValues['relation']> {
  return {
    mode: FILE_IMPORT_RELATION_MODE.CREATE_NEW,
    targetTableId: null,
    targetTableName: columnName.slice(0, 40),
    matchFieldId: null,
    onMissing: FILE_IMPORT_ON_MISSING.CREATE,
  }
}

/**
 * A relationship column that does not know yet where it points.
 *
 * Zod has no sibling conditional, so `relation` is nullable in the
 * schema; this is the rule the step 3 list uses to mark the column and that
 * the footer uses to block moving on.
 */
export function isRelationIncomplete(
  column: TableFileImportColumnValues,
): boolean {
  if (!column.included) return false
  if (column.type !== FIELD_TYPE.RELATIONSHIP) return false

  const relation = column.relation
  if (!relation) return true

  if (relation.mode === FILE_IMPORT_RELATION_MODE.CREATE_NEW) {
    return !relation.targetTableName?.trim()
  }

  return !relation.targetTableId || !relation.matchFieldId
}

/** The first half-done relationship column, or `null`. */
export function firstIncompleteRelation(
  columns: ReadonlyArray<TableFileImportColumnValues>,
): TableFileImportColumnValues | null {
  return columns.find(isRelationIncomplete) ?? null
}

export type ColumnErrorReport = {
  /** Position in the fields list, or `null` for a whole-array error. */
  position: number | null
  message: string
}

/**
 * What failed step 3, so the screen can say it.
 *
 * Step 3 is the only one where a validation error does not show by itself: only the
 * name and the type of the **selected** column are inside an `AppField`, so
 * an error on an option, on a separator or on a column that is not open fails
 * "Continuar" without marking anything on screen. That is how a wrong `maxLength` on the
 * separator locked the wizard without a line of feedback.
 */
export function firstColumnError(
  errors: FieldErrors<TableFileImportFormValues>,
): ColumnErrorReport | null {
  const columns = errors.columns
  if (!columns) return null

  if (isUnknownList(columns)) {
    for (let position = 0; position < columns.length; position++) {
      const message = firstErrorMessage(columns[position])
      if (message) return { position, message }
    }
  }

  const root = firstErrorMessage(columns)
  if (root) return { position: null, message: root }

  return { position: null, message: m.import_check_columns() }
}
