import type {
  Merge,
  RowFieldGroupItem,
  WorkspaceRowGroupAutoSaveValidator,
  WorkspaceRowGroupExportCsvValidator,
  WorkspaceRowGroupShowValidator,
} from '@lowcodejs/shared'

import type { z } from '#core/validator'
import type { RowRequester } from '#features/workspace/_shared.row-signals'

/**
 * Two payloads, not a single bag: `data` is the group item (closed index in
 * `RowFieldGroupItemValue`), and the requester's signals go alongside.
 */
type GroupRowWrite = Merge<{ readonly data: RowFieldGroupItem }, RowRequester>

export type WorkspaceRowGroupCreatePayload = Merge<
  z.infer<typeof WorkspaceRowGroupExportCsvValidator>,
  GroupRowWrite
>

export type WorkspaceRowGroupUpdatePayload = Merge<
  z.infer<typeof WorkspaceRowGroupShowValidator>,
  GroupRowWrite
>

// ── Auto-save ─────────────────────────────────────────────────────────

/** The create one, plus the query `_id`: missing creates the item. */
export type WorkspaceRowGroupAutoSavePayload = Merge<
  WorkspaceRowGroupCreatePayload,
  z.infer<typeof WorkspaceRowGroupAutoSaveValidator>['query']
>
