import { useJobSocket } from '#/hooks/use-job-socket'
import type { JobSocketState } from '#/hooks/use-job-socket'
import type {
  TableImportCompleted,
  TableImportError,
  TableImportProgress,
} from '#/lib/import-progress'
import { shapeGuard } from '#/lib/payload-guard'

const TABLE_IMPORT_NAMESPACE = '/table-import'

const TABLE_IMPORT_GUARDS = {
  progress: shapeGuard<TableImportProgress>({
    job_id: 'string',
    phase: 'string',
    processed: 'number',
    total: 'number',
    current_table: 'string|null',
    failed: 'number',
  }),
  completed: shapeGuard<TableImportCompleted>({
    job_id: 'string',
    importedFields: 'number',
    importedRows: 'number',
    importedMenus: 'number',
    tables: 'array',
  }),
  error: shapeGuard<TableImportError>({
    job_id: 'string',
    message: 'string',
  }),
}

export type TableImportSocketState = JobSocketState<
  TableImportProgress,
  TableImportCompleted,
  TableImportError
>

/**
 * Tracks the progress of the import correlated by `jobId` on the
 * `/table-import` namespace. Events of other jobs are ignored. Pass
 * `jobId = null` to disconnect/reset (e.g. modal closed).
 */
export function useTableImportSocket(
  baseUrl: string,
  jobId: string | null,
): TableImportSocketState {
  return useJobSocket(
    TABLE_IMPORT_NAMESPACE,
    baseUrl,
    jobId,
    TABLE_IMPORT_GUARDS,
  )
}
