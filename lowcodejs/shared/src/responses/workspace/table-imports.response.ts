import { FIELD_FORMAT } from '../../enums/field-format.js'
import { FIELD_TYPE } from '../../enums/field-type.js'
import type { TableImportSheet } from '../../records/table-import.js'
import { TABLE_IMPORT_DELIMITER } from '../../records/table-import.js'
import { z } from '../../validator.js'

/** A column as the backend analyzer saw it. */
export const WorkspaceTableImportColumnResponse = z.object({
  index: z.number(),
  name: z.string(),
  suggestedType: z.enum(FIELD_TYPE),
  suggestedFormat: z.enum(FIELD_FORMAT).nullable(),
  suggestedMultiple: z.boolean(),
  sample: z.array(z.string()),
  distinctCount: z.number(),
  emptyCount: z.number(),
  /** Token, never the character. */
  detectedDelimiter: z.enum(TABLE_IMPORT_DELIMITER).nullable(),
  /** Sorted by frequency. Empty when the cardinality is too high. */
  distinctValues: z.array(z.object({ value: z.string(), count: z.number() })),
})
export type WorkspaceTableImportColumnResponse = z.infer<
  typeof WorkspaceTableImportColumnResponse
>

/** Step 1: the uploaded file, its sheets and the first raw rows. */
export const WorkspaceTableImportUploadResponse = z.object({
  importId: z.string(),
  file: z.object({
    name: z.string(),
    size: z.number(),
    extension: z.string(),
  }),
  sheets: z.array(z.custom<TableImportSheet>()),
  /** Token, never the character. */
  delimiter: z.enum(TABLE_IMPORT_DELIMITER).nullable(),
  encoding: z.string(),
  /** Rows read up to the import cap; reading stops there. */
  totalRows: z.number(),
  /** The file exceeds the cap: the rows after `totalRows` do not go in. */
  truncated: z.boolean(),
  rawRows: z.array(z.array(z.string())),
})
export type WorkspaceTableImportUploadResponse = z.infer<
  typeof WorkspaceTableImportUploadResponse
>

/** Step 2: the analysis of the chosen sheet and header row. */
export const WorkspaceTableImportAnalyzeResponse = z.object({
  suggestedName: z.string(),
  columnCount: z.number(),
  dataRowCount: z.number(),
  columns: z.array(WorkspaceTableImportColumnResponse),
  previewRows: z.array(z.array(z.string())),
  /** The first raw rows of the analyzed sheet. */
  rawRows: z.array(z.array(z.string())),
})
export type WorkspaceTableImportAnalyzeResponse = z.infer<
  typeof WorkspaceTableImportAnalyzeResponse
>

/** Recalculation of one column when the user changes type or separator. */
export const WorkspaceTableImportPreviewColumnResponse = z.object({
  column: WorkspaceTableImportColumnResponse,
})
export type WorkspaceTableImportPreviewColumnResponse = z.infer<
  typeof WorkspaceTableImportPreviewColumnResponse
>

/** The commit starts the job. */
export const WorkspaceTableImportCommitResponse = z.object({
  importId: z.string(),
  jobId: z.string(),
})
export type WorkspaceTableImportCommitResponse = z.infer<
  typeof WorkspaceTableImportCommitResponse
>

/** The progress read from the document: the pair of the socket for a reloaded screen. */
export const WorkspaceTableImportStatusResponse = z.object({
  importId: z.string(),
  status: z.string(),
  step: z.string().nullable(),
  processed: z.number(),
  total: z.number(),
  errors: z.number(),
  tableSlug: z.string().nullable(),
})
export type WorkspaceTableImportStatusResponse = z.infer<
  typeof WorkspaceTableImportStatusResponse
>
