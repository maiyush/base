import { FIELD_FORMAT } from '../../enums/field-format.js'
import { TABLE_STYLE } from '../../enums/table.js'
import type { Merge } from '../../merge.js'
import { FIELD_TYPE_CONFIGURABLE_VALUES } from '../../records/field.js'
import {
  TABLE_IMPORT_DELIMITER,
  TABLE_IMPORT_ON_MISSING,
  TABLE_IMPORT_RELATION_MODE,
} from '../../records/table-import.js'
import { z, objectId, optionalText, requiredText } from '../../validator.js'

/** Cap of the uploaded file. Also checked on the client. */
export const FILE_IMPORT_MAX_SIZE = 25 * 1024 * 1024

/** The schema pieces of workspace/table-imports: Zod factories its validators share. */
export class WorkspaceTableImportsSchemas {
  /**
   * A reusable block is a **function**, never a constant: in Zod the node carries its
   * own options, so an `.optional()` applied in one context would reach the
   * other.
   */
  static readonly importIdParams = () => {
    return { importId: objectId() }
  }

  /**
   * Header row, 0-based over the raw rows. The ceiling matches the 8
   * rows step 2 offers for choice; above that there is nothing to click
   * on the screen.
   */
  private static readonly headerRowIndex = () => {
    return z.number().int().min(0).max(7).default(0)
  }

  /**
   * The separator goes by **token**, never by the character.
   *
   * `convertEmptyStringsToNull` decides "empty" with trim and runs before the rules:
   * `"\t"` and `"\n"` would arrive as `null` without any error, and the user's
   * separator would vanish silently. See `TABLE_IMPORT_DELIMITER`.
   */
  private static readonly delimiterToken = () => {
    return z.enum(TABLE_IMPORT_DELIMITER).nullable().optional()
  }

  static readonly tableImportColumnParams = () => {
    return {
      ...WorkspaceTableImportsSchemas.importIdParams(),
      columnIndex: z.coerce.number().int().min(0),
    }
  }

  static readonly tableImportAnalyzeBody = () => {
    return {
      sheetId: optionalText(255),
      headerRowIndex: WorkspaceTableImportsSchemas.headerRowIndex(),
      delimiter: WorkspaceTableImportsSchemas.delimiterToken(),
    }
  }

  /**
   * Recomputing **one** column when the user changes type or separator. It exists
   * so as not to reprocess the whole file on each dropdown change.
   */
  static readonly tableImportPreviewColumnBody = () => {
    return {
      type: z.enum(FIELD_TYPE_CONFIGURABLE_VALUES),
      delimiter: WorkspaceTableImportsSchemas.delimiterToken(),
      normalizeCase: z.boolean().default(true),
    }
  }

  private static readonly importOption = () => {
    return z.object({
      label: requiredText(),
      // Plural because of merging: "SP" and "Sao Paulo" become a single option, and
      // both spellings need to keep resolving to it.
      values: z.array(z.string().trim().max(1000)).min(1),
    })
  }

  private static readonly importRelation = () => {
    return z
      .object({
        mode: z.enum(TABLE_IMPORT_RELATION_MODE),
        targetTableId: objectId().nullable().optional(),
        targetTableName: optionalText(40),
        matchFieldId: objectId().nullable().optional(),
        onMissing: z
          .enum(TABLE_IMPORT_ON_MISSING)
          .default(TABLE_IMPORT_ON_MISSING.CREATE),
      })
      .nullable()
      .optional()
  }

  private static readonly importColumn = () => {
    return z.object({
      index: z.number().int().min(0),
      name: requiredText(),
      type: z.enum(FIELD_TYPE_CONFIGURABLE_VALUES),
      format: z.enum(FIELD_FORMAT).nullable().optional(),
      included: z.boolean().default(true),
      multiple: z.boolean().default(false),
      normalizeCase: z.boolean().default(true),
      delimiter: WorkspaceTableImportsSchemas.delimiterToken(),
      options: z.array(WorkspaceTableImportsSchemas.importOption()).default([]),
      relation: WorkspaceTableImportsSchemas.importRelation(),
    })
  }

  static readonly tableImportCommitBody = () => {
    return {
      listName: requiredText(40),
      sheetId: optionalText(255),
      headerRowIndex: WorkspaceTableImportsSchemas.headerRowIndex(),
      style: z.enum(TABLE_STYLE).default(TABLE_STYLE.LIST),
      columns: z.array(WorkspaceTableImportsSchemas.importColumn()).min(1),
    }
  }
}

export type TableImportCommitBody = z.infer<
  typeof WorkspaceTableImportCommitValidator
>['body']

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const WorkspaceTableImportAnalyzeValidator = z.object({
  params: z.object(WorkspaceTableImportsSchemas.importIdParams()),
  body: z.object(WorkspaceTableImportsSchemas.tableImportAnalyzeBody()),
})

export const WorkspaceTableImportCommitValidator = z.object({
  params: z.object(WorkspaceTableImportsSchemas.importIdParams()),
  body: z.object(WorkspaceTableImportsSchemas.tableImportCommitBody()),
})

export const WorkspaceTableImportErrorsCsvValidator = z.object(
  WorkspaceTableImportsSchemas.importIdParams(),
)

export const WorkspaceTableImportPreviewColumnValidator = z.object({
  params: z.object(WorkspaceTableImportsSchemas.tableImportColumnParams()),
  body: z.object(WorkspaceTableImportsSchemas.tableImportPreviewColumnBody()),
})

export const WorkspaceTableImportStatusValidator = z.object(
  WorkspaceTableImportsSchemas.importIdParams(),
)

// ── What the client sends (`architecture.md` §10) ──────────────────────

export type WorkspaceTableImportAnalyzePayload = Merge<
  z.infer<typeof WorkspaceTableImportAnalyzeValidator>['params'],
  z.input<typeof WorkspaceTableImportAnalyzeValidator>['body']
>

export type WorkspaceTableImportPreviewColumnPayload = Merge<
  z.infer<typeof WorkspaceTableImportPreviewColumnValidator>['params'],
  z.input<typeof WorkspaceTableImportPreviewColumnValidator>['body']
>

export type WorkspaceTableImportCommitPayload = Merge<
  z.infer<typeof WorkspaceTableImportCommitValidator>['params'],
  z.input<typeof WorkspaceTableImportCommitValidator>['body']
>

/** A column's mapping, as the user left it in step 3. */
export type WorkspaceTableImportColumnPayload =
  WorkspaceTableImportCommitPayload['columns'][number]
