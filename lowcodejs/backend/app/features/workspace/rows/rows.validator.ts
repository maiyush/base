import type {
  Merge,
  RowPayload,
  RowViewerSignals,
  RowRequesterSignals,
  WorkspaceRowPaginateQuery,
  WorkspaceRowExportCsvQuery,
  WorkspaceRowAutoSaveValidator,
  WorkspaceRowBulkMoveListValidator,
  WorkspaceRowBulkCategoryValidator,
  WorkspaceRowBulkUpdateValidator,
  WorkspaceRowGoogleDriveInsertValidator,
  WorkspaceRowGoogleDriveDocumentCreateValidator,
  WorkspaceRowPurgeValidator,
  WorkspaceRowEvaluationValidator,
  WorkspaceRowForumMessageCreateValidator,
  WorkspaceRowForumMessageMentionReadValidator,
  WorkspaceRowForumMessageUpdateValidator,
  WorkspaceRowImportCsvStatusValidator,
  WorkspaceRowImportCsvValidator,
  WorkspaceRowMentionCandidatesValidator,
  WorkspaceRowReactionValidator,
  WorkspaceRowReorderValidator,
  WorkspaceRowShowBySlugValidator,
  WorkspaceRowShowValidator,
  WorkspaceRowFavoriteValidator,
  WorkspaceRowFavoritesValidator,
  WorkspaceRowHistoryValidator,
  WorkspaceRowFileVersionsValidator,
  WorkspaceRowFileVersionCreateValidator,
  WorkspaceRowFileVersionRestoreValidator,
} from '@lowcodejs/shared'

import type { WorkspaceScopeInput } from '#core/tenant-scope'
import type { OptionalActor, WithActor, z } from '#core/validator'
import type {
  RowRequester,
  RowViewer,
} from '#features/workspace/_shared.row-signals'

/**
 * Input of the `row/rows` slice. Single source: the generator derives from here the JSON
 * Schema of the route, reading the controller `validate()`.
 */

/** The same, on a route that requires a session. */
type RowActorScope = Merge<Omit<RowViewerSignals, 'actorUserId'>, WithActor>

/** Only whoever fired the import, in the same plane, queries the job. */
export type WorkspaceRowImportCsvStatusPayload = Merge<
  z.infer<typeof WorkspaceRowImportCsvStatusValidator>,
  Merge<WithActor, { readonly workspaceId: string | null }>
>

export type WorkspaceRowShowPayload = Merge<
  z.infer<typeof WorkspaceRowShowValidator>,
  RowViewer
>
export type WorkspaceRowFavoritePayload = Merge<
  Merge<
    z.infer<typeof WorkspaceRowFavoriteValidator>['params'],
    z.infer<typeof WorkspaceRowFavoriteValidator>['body']
  >,
  Merge<RowViewer, WithActor>
>
export type WorkspaceRowFavoritesPayload = Merge<
  z.infer<typeof WorkspaceRowFavoritesValidator>,
  WithActor
>
export type WorkspaceRowHistoryPayload = Merge<
  z.infer<typeof WorkspaceRowHistoryValidator>,
  RowViewer
>
export type WorkspaceRowFileVersionsPayload = Merge<
  z.infer<typeof WorkspaceRowFileVersionsValidator>,
  RowViewer
>
export type WorkspaceRowFileVersionCreatePayload = Merge<
  Merge<
    z.infer<typeof WorkspaceRowFileVersionCreateValidator>['params'],
    z.infer<typeof WorkspaceRowFileVersionCreateValidator>['body']
  >,
  Merge<RowRequester, WithActor>
>
export type WorkspaceRowFileVersionRestorePayload = Merge<
  z.infer<typeof WorkspaceRowFileVersionRestoreValidator>,
  Merge<RowRequester, WithActor>
>
export type WorkspaceRowMentionCandidatesPayload = Merge<
  Merge<
    z.infer<typeof WorkspaceRowMentionCandidatesValidator>['params'],
    z.infer<typeof WorkspaceRowMentionCandidatesValidator>['query']
  >,
  RowViewer
>

export type WorkspaceRowShowBySlugPayload = Merge<
  z.infer<typeof WorkspaceRowShowBySlugValidator>,
  RowViewer
>

/**
 * Two payloads, not a single bag: `data` is the dynamic body of the row (closed
 * index in `RowPayloadValue`), and the requester's signals go alongside --
 * `__isOwner`, which is a boolean, would never fit in a field value index.
 */
export type WorkspaceRowCreatePayload = Merge<
  z.infer<typeof WorkspaceRowPurgeValidator>,
  Merge<{ readonly data: RowPayload }, RowRequester>
>

/** The session actor and the table signals, plus the Google token and the files. */
export type WorkspaceRowGoogleDriveInsertPayload = Merge<
  z.infer<typeof WorkspaceRowPurgeValidator>,
  Merge<
    z.infer<typeof WorkspaceRowGoogleDriveInsertValidator>['body'],
    RowRequester
  >
>

export type WorkspaceRowGoogleDriveDocumentCreatePayload = Merge<
  z.infer<typeof WorkspaceRowPurgeValidator>,
  Merge<
    z.infer<typeof WorkspaceRowGoogleDriveDocumentCreateValidator>['body'],
    RowRequester
  >
>

// ── Auto-save ─────────────────────────────────────────────────────────

/** The create one, pointing to the row by the route `:_id`. */
export type WorkspaceRowUpdatePayload = Merge<
  z.infer<typeof WorkspaceRowShowValidator>,
  Merge<{ readonly data: RowPayload }, RowRequester>
>

/** The create one, plus the query `_id`: absent means "criar rascunho". */
export type WorkspaceRowAutoSavePayload = Merge<
  WorkspaceRowCreatePayload,
  z.infer<typeof WorkspaceRowAutoSaveValidator>['query']
>

export type WorkspaceRowPaginatePayload = Merge<
  { readonly query: WorkspaceRowPaginateQuery },
  RowViewer
>

/**
 * The CSV arrives through the multipart, without a body validator. `?timeZone=` beats the
 * `X-Timezone` header when it is a valid time zone; invalid in both, it falls back to the
 * instance one.
 */
export type WorkspaceRowImportCsvPayload = Merge<
  Merge<
    z.infer<typeof WorkspaceRowPurgeValidator>,
    z.infer<typeof WorkspaceRowImportCsvValidator>['query']
  >,
  Merge<
    WithActor,
    {
      readonly csvContent: string
      readonly workspace: WorkspaceScopeInput | null
      readonly headerTimeZone?: string
    }
  >
>

export type WorkspaceRowExportCsvPayload = Merge<
  { readonly query: WorkspaceRowExportCsvQuery },
  RowActorScope
>

/** A contributor guest (`__ownOnly`) only empties their own records. */
export type WorkspaceRowPurgePayload = Merge<
  z.infer<typeof WorkspaceRowPurgeValidator>,
  Merge<OptionalActor, Pick<RowRequesterSignals, '__ownOnly'>>
>

export type WorkspaceRowBulkUpdatePayload = Merge<
  Merge<
    z.infer<typeof WorkspaceRowPurgeValidator>,
    Merge<
      z.infer<typeof WorkspaceRowBulkUpdateValidator>['body'],
      { data: RowPayload }
    >
  >,
  RowRequester
>

export type WorkspaceRowBulkCategoryPayload = Merge<
  Merge<
    z.infer<typeof WorkspaceRowPurgeValidator>,
    z.infer<typeof WorkspaceRowBulkCategoryValidator>['body']
  >,
  RowRequester
>

export type WorkspaceRowBulkMoveListPayload = Merge<
  Merge<
    z.infer<typeof WorkspaceRowPurgeValidator>,
    z.infer<typeof WorkspaceRowBulkMoveListValidator>['body']
  >,
  RowRequester
>

export type WorkspaceRowReorderPayload = Merge<
  Merge<
    z.infer<typeof WorkspaceRowPurgeValidator>,
    z.infer<typeof WorkspaceRowReorderValidator>['body']
  >,
  RowRequester
>

export type WorkspaceRowReactionPayload = Merge<
  Merge<
    z.infer<typeof WorkspaceRowShowValidator>,
    z.infer<typeof WorkspaceRowReactionValidator>['body']
  >,
  RowActorScope
>

export type WorkspaceRowEvaluationPayload = Merge<
  Merge<
    z.infer<typeof WorkspaceRowShowValidator>,
    z.infer<typeof WorkspaceRowEvaluationValidator>['body']
  >,
  RowActorScope
>

// ── Forum ─────────────────────────────────────────────────────────────

export type WorkspaceRowForumMentionsPayload = Merge<
  z.infer<typeof WorkspaceRowPurgeValidator>,
  WithActor
>

/** Who posts on the forum; see `RowViewer`. */
type ForumMessageActor = RowActorScope

export type WorkspaceRowForumMessageCreatePayload = Merge<
  Merge<
    z.infer<typeof WorkspaceRowShowValidator>,
    z.infer<typeof WorkspaceRowForumMessageCreateValidator>['body']
  >,
  ForumMessageActor
>

export type WorkspaceRowForumMessageUpdatePayload = Merge<
  Merge<
    z.infer<typeof WorkspaceRowForumMessageMentionReadValidator>,
    z.infer<typeof WorkspaceRowForumMessageUpdateValidator>['body']
  >,
  ForumMessageActor
>

export type WorkspaceRowForumMessageDeletePayload = Merge<
  z.infer<typeof WorkspaceRowForumMessageMentionReadValidator>,
  ForumMessageActor
>

export type WorkspaceRowForumMessageMentionReadPayload =
  WorkspaceRowForumMessageDeletePayload
