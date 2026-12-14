import type {
  TableImport as TableImportRecord,
  TTableImportStatus,
  TTableImportStep,
} from '@lowcodejs/shared'

/** The progress of an import as `GET /table-imports/:id/status` answers it. */
export type TableImportStatusView = {
  importId: string
  status: TTableImportStatus
  step: TTableImportStep | null
  processed: number
  total: number
  errors: number
  tableSlug: string | null
}

/** Table import read models → the response shapes of the import actions. */
export class TableImportPresenter {
  static status(
    tableImport: TableImportRecord,
    tableSlug: string | null,
  ): TableImportStatusView {
    return {
      importId: tableImport._id,
      status: tableImport.status,
      step: tableImport.step,
      processed: tableImport.counters.processed,
      total: tableImport.counters.total,
      errors: tableImport.counters.errors,
      tableSlug,
    }
  }
}
