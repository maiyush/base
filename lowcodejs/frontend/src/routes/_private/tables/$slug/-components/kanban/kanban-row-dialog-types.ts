import type { FieldMap, KanbanEditTarget } from '#/lib/kanban-helpers'
import type {
  RowPayload,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

export type KanbanRowDialogBodyProps = {
  readonly row: WorkspaceRowShowResponse
  readonly onRowUpdated?: (row: WorkspaceRowShowResponse) => void
  readonly onRowDuplicated?: (row: WorkspaceRowShowResponse) => void
  readonly onRowDeleted?: (rowId: string) => void
  readonly tableSlug: string
  readonly table: WorkspaceTableShowResponse
  readonly fields: FieldMap
  readonly initialEditTarget?: KanbanEditTarget | null
}

/** Every PUT of the card dialog goes through this, for the open card. */
export type SaveRow = (data: RowPayload) => Promise<WorkspaceRowShowResponse>
