/**
 * What a spreadsheet import refuses, as domain facts: no HTTP status, no
 * screen text (`domain.md` §2).
 */
export type TableImportNoFieldsError = {
  readonly code: 'FILE_IMPORT_NO_FIELDS'
}

export type TableImportPlanError =
  | TableImportNoFieldsError
  | { readonly code: 'FILE_IMPORT_DUPLICATED_FIELD'; readonly name: string }

export type TableImportError = TableImportPlanError
