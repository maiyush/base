import { useMutation } from '@tanstack/react-query'
import type { UseMutationResult } from '@tanstack/react-query'

import { downloadCsvFromApi } from '#/lib/csv-export'
import { localTimeZone } from '#/lib/list-search'
import type {
  GoogleDriveInsertResult,
  JsonObject,
  Merge,
  RowFieldGroupItem,
  RowRawFilters,
  WorkspaceFileBatchCommitPayload,
  WorkspaceFileBatchCommitResponse,
  WorkspaceFileBatchShowResponse,
  WorkspaceFileBatchUploadPayload,
  WorkspaceRowActionPayload,
  WorkspaceRowAutoSavePayload,
  WorkspaceRowBulkUpdatePayload,
  WorkspaceRowCreatePayload,
  WorkspaceRowEvaluationPayload,
  WorkspaceRowGoogleDriveDocumentCreatePayload,
  WorkspaceRowGoogleDriveInsertPayload,
  WorkspaceRowReactionPayload,
  WorkspaceRowShowResponse,
  WorkspaceRowUpdatePayload,
} from '@lowcodejs/shared'

import type { HTTPError } from '../http'
import { LONG_TIMEOUT, apiPath, request } from '../http'
import type { DeletedResult, ModifiedResult, MutationProps } from './_shared'

// -------------------------------------------------------------------------
// use-row-update-evaluation
// -------------------------------------------------------------------------

type UseRowUpdateEvaluationProps = MutationProps<
  WorkspaceRowShowResponse,
  WorkspaceRowEvaluationPayload
>

export function useRowUpdateEvaluationMutation(
  options?: UseRowUpdateEvaluationProps,
): UseMutationResult<
  WorkspaceRowShowResponse,
  HTTPError,
  WorkspaceRowEvaluationPayload
> {
  return useMutation<
    WorkspaceRowShowResponse,
    HTTPError,
    WorkspaceRowEvaluationPayload
  >({
    ...options,
    mutationFn: async function (payload: WorkspaceRowEvaluationPayload) {
      const route = apiPath`/tables/${payload.tableSlug}/rows/${payload.rowId}/evaluation`
      return request<WorkspaceRowShowResponse>(route, {
        method: 'POST',
        body: JSON.stringify({
          field: payload.field,
          value: payload.value,
        }),
      })
    },
  })
}

// -------------------------------------------------------------------------
// use-row-update-reaction
// -------------------------------------------------------------------------

type UseRowUpdateReactionProps = MutationProps<
  WorkspaceRowShowResponse,
  WorkspaceRowReactionPayload
>

export function useRowUpdateReactionMutation(
  options?: UseRowUpdateReactionProps,
): UseMutationResult<
  WorkspaceRowShowResponse,
  HTTPError,
  WorkspaceRowReactionPayload
> {
  return useMutation<
    WorkspaceRowShowResponse,
    HTTPError,
    WorkspaceRowReactionPayload
  >({
    ...options,
    mutationFn: async function (payload: WorkspaceRowReactionPayload) {
      const route = apiPath`/tables/${payload.tableSlug}/rows/${payload.rowId}/reaction`
      return request<WorkspaceRowShowResponse>(route, {
        method: 'POST',
        body: JSON.stringify({
          field: payload.field,
          type: payload.type,
        }),
      })
    },
  })
}

// -------------------------------------------------------------------------
// use-row-restore
// -------------------------------------------------------------------------

export function useRowRestoreMutation(
  options?: MutationProps<WorkspaceRowShowResponse, WorkspaceRowActionPayload>,
): UseMutationResult<
  WorkspaceRowShowResponse,
  HTTPError,
  WorkspaceRowActionPayload
> {
  return useMutation<
    WorkspaceRowShowResponse,
    HTTPError,
    WorkspaceRowActionPayload
  >({
    ...options,
    mutationFn: function ({ slug, rowId }) {
      return request<WorkspaceRowShowResponse>(
        apiPath`/tables/${slug}/rows/${rowId}/unarchive`,
        {
          method: 'PATCH',
        },
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-row-update-trash
// -------------------------------------------------------------------------

type UseRowUpdateTrashProps = MutationProps<
  WorkspaceRowShowResponse,
  WorkspaceRowActionPayload
>

export function useRowUpdateTrashMutation(
  options?: UseRowUpdateTrashProps,
): UseMutationResult<
  WorkspaceRowShowResponse,
  HTTPError,
  WorkspaceRowActionPayload
> {
  return useMutation<
    WorkspaceRowShowResponse,
    HTTPError,
    WorkspaceRowActionPayload
  >({
    ...options,
    mutationFn: async function (payload: WorkspaceRowActionPayload) {
      const route = apiPath`/tables/${payload.slug}/rows/${payload.rowId}/archive`
      const response = await request<WorkspaceRowShowResponse>(route, {
        method: 'PATCH',
      })
      return response
    },
  })
}

// -------------------------------------------------------------------------
// use-table-row-auto-save
// -------------------------------------------------------------------------

type UseTableRowAutoSaveProps = MutationProps<
  WorkspaceRowShowResponse,
  WorkspaceRowAutoSavePayload
>

export function useTableRowAutoSaveMutation(
  options?: UseTableRowAutoSaveProps,
): UseMutationResult<
  WorkspaceRowShowResponse,
  HTTPError,
  WorkspaceRowAutoSavePayload
> {
  return useMutation<
    WorkspaceRowShowResponse,
    HTTPError,
    WorkspaceRowAutoSavePayload
  >({
    ...options,
    mutationFn: async function (
      payload: WorkspaceRowAutoSavePayload,
    ): Promise<WorkspaceRowShowResponse> {
      const base = apiPath`/tables/${payload.slug}/rows/auto-save`
      let url = base
      if (payload.rowId) {
        url = base.concat(apiPath`?_id=${payload.rowId}`)
      }
      return request<WorkspaceRowShowResponse>(url, {
        method: 'PATCH',
        body: JSON.stringify(payload.data),
      })
    },
    // Does NOT write to the detail query cache here: that re-rendered the
    // open form on every save (flicker, focus loss, modal closing). Cache
    // sync happens only once, when leaving the form.
  })
}

// -------------------------------------------------------------------------
// use-table-row-create
// -------------------------------------------------------------------------

type UseTableRowCreateProps = MutationProps<
  WorkspaceRowShowResponse,
  WorkspaceRowCreatePayload
>

export function useTableRowCreateMutation(
  options?: UseTableRowCreateProps,
): UseMutationResult<
  WorkspaceRowShowResponse,
  HTTPError,
  WorkspaceRowCreatePayload
> {
  return useMutation<
    WorkspaceRowShowResponse,
    HTTPError,
    WorkspaceRowCreatePayload
  >({
    ...options,
    mutationFn: async function (payload: WorkspaceRowCreatePayload) {
      const route = apiPath`/tables/${payload.slug}/rows`
      return request<WorkspaceRowShowResponse>(route, {
        method: 'POST',
        body: JSON.stringify(payload.data),
      })
    },
  })
}

// -------------------------------------------------------------------------
// use-table-row-google-drive-insert
// -------------------------------------------------------------------------

type UseTableRowGoogleDriveInsertProps = MutationProps<
  GoogleDriveInsertResult,
  WorkspaceRowGoogleDriveInsertPayload
>

/** One row per Drive file the Picker returned; the token is only used for this request. */
export function useTableRowGoogleDriveInsertMutation(
  options?: UseTableRowGoogleDriveInsertProps,
): UseMutationResult<
  GoogleDriveInsertResult,
  HTTPError,
  WorkspaceRowGoogleDriveInsertPayload
> {
  return useMutation<
    GoogleDriveInsertResult,
    HTTPError,
    WorkspaceRowGoogleDriveInsertPayload
  >({
    ...options,
    mutationFn: async function ({
      slug,
      ...body
    }: WorkspaceRowGoogleDriveInsertPayload) {
      return request<GoogleDriveInsertResult>(
        apiPath`/tables/${slug}/rows/google-drive`,
        // Up to 50 files: each one calls Google and runs the table `beforeSave`.
        { method: 'POST', body: JSON.stringify(body), timeout: LONG_TIMEOUT },
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-table-row-google-drive-document-create
// -------------------------------------------------------------------------

type UseTableRowGoogleDriveDocumentCreateProps = MutationProps<
  WorkspaceRowShowResponse,
  WorkspaceRowGoogleDriveDocumentCreatePayload
>

/** Creates a Docs, Sheets or Slides in the user Drive and the row that links it. */
export function useTableRowGoogleDriveDocumentCreateMutation(
  options?: UseTableRowGoogleDriveDocumentCreateProps,
): UseMutationResult<
  WorkspaceRowShowResponse,
  HTTPError,
  WorkspaceRowGoogleDriveDocumentCreatePayload
> {
  return useMutation<
    WorkspaceRowShowResponse,
    HTTPError,
    WorkspaceRowGoogleDriveDocumentCreatePayload
  >({
    ...options,
    mutationFn: async function ({
      slug,
      ...body
    }: WorkspaceRowGoogleDriveDocumentCreatePayload) {
      return request<WorkspaceRowShowResponse>(
        apiPath`/tables/${slug}/rows/google-drive/documents`,
        { method: 'POST', body: JSON.stringify(body) },
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-table-row-delete
// -------------------------------------------------------------------------

type UseTableRowDeleteProps = MutationProps<void, WorkspaceRowActionPayload>

export function useTableRowDeleteMutation(
  options?: UseTableRowDeleteProps,
): UseMutationResult<void, HTTPError, WorkspaceRowActionPayload> {
  return useMutation<void, HTTPError, WorkspaceRowActionPayload>({
    ...options,
    mutationFn: async function (
      payload: WorkspaceRowActionPayload,
    ): Promise<void> {
      const route = apiPath`/tables/${payload.slug}/rows/${payload.rowId}`
      // Permanent deletion only applies to what is in the trash: whoever deletes
      // an active record (schedule, channel) goes through it first.
      if (payload.trashFirst) {
        await request<void>(route.concat('/archive'), { method: 'PATCH' })
      }
      await request<void>(route, { method: 'DELETE' })
    },
  })
}

// -------------------------------------------------------------------------
// use-table-row-update
// -------------------------------------------------------------------------

type UseTableRowUpdateProps = MutationProps<
  WorkspaceRowShowResponse,
  WorkspaceRowUpdatePayload
>

export function useTableRowUpdateMutation(
  options?: UseTableRowUpdateProps,
): UseMutationResult<
  WorkspaceRowShowResponse,
  HTTPError,
  WorkspaceRowUpdatePayload
> {
  return useMutation<
    WorkspaceRowShowResponse,
    HTTPError,
    WorkspaceRowUpdatePayload
  >({
    ...options,
    mutationFn: async function (payload: WorkspaceRowUpdatePayload) {
      const route = apiPath`/tables/${payload.slug}/rows/${payload.rowId}`
      return request<WorkspaceRowShowResponse>(route, {
        method: 'PUT',
        body: JSON.stringify(payload.data),
      })
    },
  })
}

// -------------------------------------------------------------------------
// use-table-rows-bulk-update
// -------------------------------------------------------------------------

export type BulkUpdateResult = {
  modified: number
  errors?: Record<string, string>
}

type UseTableRowBulkUpdateProps = MutationProps<
  BulkUpdateResult,
  WorkspaceRowBulkUpdatePayload
>

export function useTableRowBulkUpdateMutation(
  options?: UseTableRowBulkUpdateProps,
): UseMutationResult<
  BulkUpdateResult,
  HTTPError,
  WorkspaceRowBulkUpdatePayload
> {
  return useMutation<
    BulkUpdateResult,
    HTTPError,
    WorkspaceRowBulkUpdatePayload
  >({
    ...options,
    mutationFn: async function (payload: WorkspaceRowBulkUpdatePayload) {
      const route = apiPath`/tables/${payload.slug}/rows/bulk-update`
      return request<BulkUpdateResult>(route, {
        method: 'PATCH',
        body: JSON.stringify({
          ids: payload.ids,
          data: payload.data,
        }),
      })
    },
  })
}

// -------------------------------------------------------------------------
// use-table-row-bulk-category — folders of several rows (Documents style)
// -------------------------------------------------------------------------

type RowBulkCategoryPayload = {
  slug: string
  ids: Array<string>
  fieldId: string
  /** Folders that come in, without taking out the others (an item in several folders). */
  addIds?: Array<string>
  removeIds?: Array<string>
}

export function useTableRowBulkCategoryMutation(
  options?: MutationProps<BulkUpdateResult, RowBulkCategoryPayload>,
): UseMutationResult<BulkUpdateResult, HTTPError, RowBulkCategoryPayload> {
  return useMutation<BulkUpdateResult, HTTPError, RowBulkCategoryPayload>({
    ...options,
    mutationFn: async function ({ slug, ...body }: RowBulkCategoryPayload) {
      return request<BulkUpdateResult>(
        apiPath`/tables/${slug}/rows/bulk-category`,
        { method: 'PATCH', body: JSON.stringify(body) },
      )
    },
  })
}

// -------------------------------------------------------------------------
// Documents layout: favorite and file versions
// -------------------------------------------------------------------------

type RowFavoritePayload = { slug: string; rowId: string; favorite: boolean }

export function useRowFavoriteMutation(
  options?: MutationProps<{ favorite: boolean }, RowFavoritePayload>,
): UseMutationResult<{ favorite: boolean }, HTTPError, RowFavoritePayload> {
  return useMutation<{ favorite: boolean }, HTTPError, RowFavoritePayload>({
    ...options,
    mutationFn: async function ({ slug, rowId, favorite }) {
      return request<{ favorite: boolean }>(
        apiPath`/tables/${slug}/rows/${rowId}/favorite`,
        { method: 'PUT', body: JSON.stringify({ favorite }) },
      )
    },
  })
}

type RowFileVersionCreatePayload = {
  slug: string
  rowId: string
  fieldId: string
  /** The id of the finished upload (`uploadFileMultipart`). */
  storage: string
}

export function useRowFileVersionCreateMutation(
  options?: MutationProps<
    WorkspaceRowShowResponse,
    RowFileVersionCreatePayload
  >,
): UseMutationResult<
  WorkspaceRowShowResponse,
  HTTPError,
  RowFileVersionCreatePayload
> {
  return useMutation<
    WorkspaceRowShowResponse,
    HTTPError,
    RowFileVersionCreatePayload
  >({
    ...options,
    mutationFn: async function ({ slug, rowId, fieldId, storage }) {
      return request<WorkspaceRowShowResponse>(
        apiPath`/tables/${slug}/rows/${rowId}/files/${fieldId}/versions`,
        { method: 'POST', body: JSON.stringify({ storage }) },
      )
    },
  })
}

type RowFileVersionRestorePayload = {
  slug: string
  rowId: string
  fieldId: string
  versionId: string
}

export function useRowFileVersionRestoreMutation(
  options?: MutationProps<
    WorkspaceRowShowResponse,
    RowFileVersionRestorePayload
  >,
): UseMutationResult<
  WorkspaceRowShowResponse,
  HTTPError,
  RowFileVersionRestorePayload
> {
  return useMutation<
    WorkspaceRowShowResponse,
    HTTPError,
    RowFileVersionRestorePayload
  >({
    ...options,
    mutationFn: async function ({ slug, rowId, fieldId, versionId }) {
      return request<WorkspaceRowShowResponse>(
        apiPath`/tables/${slug}/rows/${rowId}/files/${fieldId}/versions/${versionId}/restore`,
        { method: 'POST' },
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-table-rows-export-csv
// -------------------------------------------------------------------------

type ExportTableRowsParams = Merge<RowRawFilters, { slug: string }>

type UseTableRowsExportCsvProps = MutationProps<void, ExportTableRowsParams>

export function useTableRowsExportCsvMutation(
  options?: UseTableRowsExportCsvProps,
): UseMutationResult<void, HTTPError, ExportTableRowsParams, unknown> {
  return useMutation<void, HTTPError, ExportTableRowsParams>({
    ...options,
    mutationFn: async function ({ slug, ...params }: ExportTableRowsParams) {
      // The browser time zone: "Criado em" comes out in the CSV with the time the
      // screen shows, not in the instance time zone.
      const timeZone = localTimeZone()
      await downloadCsvFromApi(
        apiPath`/tables/${slug}/rows/exports/csv`,
        { ...params, timeZone },
        `tabela-${slug}.csv`,
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-table-rows-import-csv
// -------------------------------------------------------------------------

type ImportCsvParams = { slug: string; file: File }

type ImportCsvResult = { jobId: string }

export function useTableRowsImportCsvMutation(
  options?: MutationProps<ImportCsvResult, ImportCsvParams>,
): UseMutationResult<ImportCsvResult, HTTPError, ImportCsvParams> {
  return useMutation<ImportCsvResult, HTTPError, ImportCsvParams>({
    ...options,
    mutationFn: async function ({
      slug,
      file,
    }: ImportCsvParams): Promise<ImportCsvResult> {
      const form = new FormData()
      form.append('file', file)
      // No `Content-Type`: `FormData` builds it, with the `boundary` that
      // separates the parts, and `request()` knows not to overwrite it.
      // The browser time zone: a date with time is read the way the export wrote it.
      // Read in the instance time zone, the time came back shifted on the round-trip.
      const timeZone = localTimeZone()
      return request<ImportCsvResult>(
        apiPath`/tables/${slug}/rows/imports/csv?timeZone=${timeZone}`,
        {
          method: 'POST',
          body: form,
          // The server reads the whole CSV before enqueuing the job.
          timeout: LONG_TIMEOUT,
        },
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-row-file-batch
// -------------------------------------------------------------------------

/**
 * Sends the `.zip` and returns the batch session with the file list.
 *
 * It is the only part of this resource where the binary goes through the API, for
 * the same reason as the other exceptions (list in `frontend/AGENTS.md`): **the server
 * needs to read it**. Loose files and folders go up through the usual chunked upload.
 */
export function useRowFileBatchArchiveMutation(
  options?: MutationProps<
    WorkspaceFileBatchShowResponse,
    WorkspaceFileBatchUploadPayload
  >,
): UseMutationResult<
  WorkspaceFileBatchShowResponse,
  HTTPError,
  WorkspaceFileBatchUploadPayload
> {
  return useMutation<
    WorkspaceFileBatchShowResponse,
    HTTPError,
    WorkspaceFileBatchUploadPayload
  >({
    ...options,
    mutationFn: async function ({
      slug,
      file,
    }: WorkspaceFileBatchUploadPayload): Promise<WorkspaceFileBatchShowResponse> {
      const form = new FormData()
      form.append('file', file)
      // No `Content-Type`: `FormData` builds it, with the `boundary` that
      // separates the parts, and `request()` knows not to overwrite it.
      // `LONG_TIMEOUT`: the server opens the whole `.zip` and lists the entries
      // inside this request (`archive.use-case.ts`). On the short deadline the
      // client aborted with a connection error while the batch was being created.
      return request<WorkspaceFileBatchShowResponse>(
        apiPath`/tables/${slug}/rows/imports/files/archive`,
        {
          method: 'POST',
          body: form,
          timeout: LONG_TIMEOUT,
        },
      )
    },
  })
}

/**
 * Enqueues the creation of the records. Responds 202 with the `jobId`; progress
 * comes through the socket and the status query.
 */
export function useRowFileBatchCommitMutation(
  options?: MutationProps<
    WorkspaceFileBatchCommitResponse,
    WorkspaceFileBatchCommitPayload
  >,
): UseMutationResult<
  WorkspaceFileBatchCommitResponse,
  HTTPError,
  WorkspaceFileBatchCommitPayload
> {
  return useMutation<
    WorkspaceFileBatchCommitResponse,
    HTTPError,
    WorkspaceFileBatchCommitPayload
  >({
    ...options,
    mutationFn: async function ({
      slug,
      ...body
    }: WorkspaceFileBatchCommitPayload): Promise<WorkspaceFileBatchCommitResponse> {
      return request<WorkspaceFileBatchCommitResponse>(
        apiPath`/tables/${slug}/rows/imports/files/commit`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-group-row-create
// -------------------------------------------------------------------------

/** The path of a field group inside a record. */
type GroupRowRoute = { tableSlug: string; rowId: string; groupSlug: string }

/** The path of a group item. */
type GroupRowItemRoute = Merge<GroupRowRoute, { itemId: string }>

type GroupRowCreatePayload = Merge<GroupRowRoute, { data: RowFieldGroupItem }>

type UseGroupRowCreateProps = MutationProps<
  WorkspaceRowShowResponse,
  GroupRowCreatePayload
>

export function useGroupRowCreateMutation(
  options?: UseGroupRowCreateProps,
): UseMutationResult<
  WorkspaceRowShowResponse,
  HTTPError,
  GroupRowCreatePayload
> {
  return useMutation<
    WorkspaceRowShowResponse,
    HTTPError,
    GroupRowCreatePayload
  >({
    ...options,
    mutationFn: async (payload) => {
      const route = apiPath`/tables/${payload.tableSlug}/rows/${payload.rowId}/groups/${payload.groupSlug}`
      return request<WorkspaceRowShowResponse>(route, {
        method: 'POST',
        body: JSON.stringify(payload.data),
      })
    },
  })
}

// -------------------------------------------------------------------------
// use-group-row-update
// -------------------------------------------------------------------------

type GroupRowUpdatePayload = Merge<
  GroupRowItemRoute,
  { data: RowFieldGroupItem }
>

type UseGroupRowUpdateProps = MutationProps<
  WorkspaceRowShowResponse,
  GroupRowUpdatePayload
>

export function useGroupRowUpdateMutation(
  options?: UseGroupRowUpdateProps,
): UseMutationResult<
  WorkspaceRowShowResponse,
  HTTPError,
  GroupRowUpdatePayload
> {
  return useMutation<
    WorkspaceRowShowResponse,
    HTTPError,
    GroupRowUpdatePayload
  >({
    ...options,
    mutationFn: async (payload) => {
      const route = apiPath`/tables/${payload.tableSlug}/rows/${payload.rowId}/groups/${payload.groupSlug}/${payload.itemId}`
      return request<WorkspaceRowShowResponse>(route, {
        method: 'PATCH',
        body: JSON.stringify(payload.data),
      })
    },
  })
}

// -------------------------------------------------------------------------
// use-group-row-delete
// -------------------------------------------------------------------------

type GroupRowDeletePayload = GroupRowItemRoute

type UseGroupRowDeleteProps = MutationProps<null, GroupRowDeletePayload>

export function useGroupRowDeleteMutation(
  options?: UseGroupRowDeleteProps,
): UseMutationResult<null, HTTPError, GroupRowDeletePayload> {
  return useMutation<null, HTTPError, GroupRowDeletePayload>({
    ...options,
    mutationFn: async (payload) => {
      const route = apiPath`/tables/${payload.tableSlug}/rows/${payload.rowId}/groups/${payload.groupSlug}/${payload.itemId}`
      await request<void>(route, { method: 'DELETE' })
      return null
    },
  })
}

// -------------------------------------------------------------------------
// use-table-rows-empty-trash
// -------------------------------------------------------------------------

type RowsEmptyTrashPayload = { slug: string }

type UseTableRowsEmptyTrashProps = MutationProps<
  DeletedResult,
  RowsEmptyTrashPayload
>

export function useTableRowsEmptyTrashMutation(
  options?: UseTableRowsEmptyTrashProps,
): UseMutationResult<DeletedResult, HTTPError, RowsEmptyTrashPayload> {
  return useMutation<DeletedResult, HTTPError, RowsEmptyTrashPayload>({
    ...options,
    mutationFn: function (payload) {
      return request<DeletedResult>(
        apiPath`/tables/${payload.slug}/rows/purge`,
        { method: 'DELETE' },
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-table-rows-bulk-trash / -restore / -delete
// -------------------------------------------------------------------------

/** The `slug` travels in the payload: the hook does not close over screen state. */
type RowsBulkPayload = { slug: string; ids: Array<string> }

/** `/tables/<slug><suffix>` with the `ids` in the body. */
function useRowsBulkMutation<TData>(
  suffix: string,
  method: 'PATCH' | 'DELETE',
  options?: MutationProps<TData, RowsBulkPayload>,
): UseMutationResult<TData, HTTPError, RowsBulkPayload> {
  return useMutation<TData, HTTPError, RowsBulkPayload>({
    ...options,
    mutationFn: function ({ slug, ids }) {
      return request<TData>(apiPath`/tables/${slug}`.concat(suffix), {
        method,
        body: JSON.stringify({ ids }),
      })
    },
  })
}

export function useTableRowsBulkTrashMutation(
  options?: MutationProps<ModifiedResult, RowsBulkPayload>,
): UseMutationResult<ModifiedResult, HTTPError, RowsBulkPayload> {
  return useRowsBulkMutation('/rows/bulk-archive', 'PATCH', options)
}

export function useTableRowsBulkRestoreMutation(
  options?: MutationProps<ModifiedResult, RowsBulkPayload>,
): UseMutationResult<ModifiedResult, HTTPError, RowsBulkPayload> {
  return useRowsBulkMutation('/rows/bulk-unarchive', 'PATCH', options)
}

export function useTableRowsBulkDeleteMutation(
  options?: MutationProps<DeletedResult, RowsBulkPayload>,
): UseMutationResult<DeletedResult, HTTPError, RowsBulkPayload> {
  return useRowsBulkMutation('/rows/bulk-delete', 'DELETE', options)
}

// -------------------------------------------------------------------------
// /tables/:slug/rows/:id/forum/messages
// -------------------------------------------------------------------------

type ForumMessagePayload = {
  slug: string
  rowId: string
  body: JsonObject
}

type ForumMessageEditPayload = Merge<ForumMessagePayload, { messageId: string }>

type ForumMessageActionPayload = {
  slug: string
  rowId: string
  messageId: string
}

export function useForumMessageCreateMutation(
  options?: MutationProps<void, ForumMessagePayload>,
): UseMutationResult<void, HTTPError, ForumMessagePayload> {
  return useMutation<void, HTTPError, ForumMessagePayload>({
    ...options,
    mutationFn: async function ({ slug, rowId, body }) {
      await request<void>(
        apiPath`/tables/${slug}/rows/${rowId}/forum/messages`,
        { method: 'POST', body: JSON.stringify(body) },
      )
    },
  })
}

export function useForumMessageUpdateMutation(
  options?: MutationProps<void, ForumMessageEditPayload>,
): UseMutationResult<void, HTTPError, ForumMessageEditPayload> {
  return useMutation<void, HTTPError, ForumMessageEditPayload>({
    ...options,
    mutationFn: async function ({ slug, rowId, messageId, body }) {
      await request<void>(
        apiPath`/tables/${slug}/rows/${rowId}/forum/messages/${messageId}`,
        { method: 'PUT', body: JSON.stringify(body) },
      )
    },
  })
}

export function useForumMessageDeleteMutation(
  options?: MutationProps<void, ForumMessageActionPayload>,
): UseMutationResult<void, HTTPError, ForumMessageActionPayload> {
  return useMutation<void, HTTPError, ForumMessageActionPayload>({
    ...options,
    mutationFn: async function ({ slug, rowId, messageId }) {
      await request<void>(
        apiPath`/tables/${slug}/rows/${rowId}/forum/messages/${messageId}`,
        { method: 'DELETE' },
      )
    },
  })
}

/** Marks the mention as read and returns the updated row. */
export function useForumMentionReadMutation(
  options?: MutationProps<WorkspaceRowShowResponse, ForumMessageActionPayload>,
): UseMutationResult<
  WorkspaceRowShowResponse,
  HTTPError,
  ForumMessageActionPayload
> {
  return useMutation<
    WorkspaceRowShowResponse,
    HTTPError,
    ForumMessageActionPayload
  >({
    ...options,
    mutationFn: function ({ slug, rowId, messageId }) {
      return request<WorkspaceRowShowResponse>(
        apiPath`/tables/${slug}/rows/${rowId}/forum/messages/${messageId}/mention-read`,
        { method: 'PUT' },
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-table-rows-reorder
// -------------------------------------------------------------------------

/**
 * Repositioning does not become a history entry: it is the backend that leaves this
 * route out of the audit (`NOT_AUDITED` in the logger-hook), not a client
 * header.
 */
type RowsReorderPayload = {
  slug: string
  field: string
  items: Array<{ _id: string; order: number }>
}

export function useTableRowsReorderMutation(
  options?: MutationProps<void, RowsReorderPayload>,
): UseMutationResult<void, HTTPError, RowsReorderPayload> {
  return useMutation<void, HTTPError, RowsReorderPayload>({
    ...options,
    mutationFn: async function ({ slug, field, items }) {
      await request<void>(apiPath`/tables/${slug}/rows/reorder`, {
        method: 'PATCH',
        body: JSON.stringify({ field, items }),
      })
    },
  })
}

// -------------------------------------------------------------------------
// use-table-rows-bulk-move-list
// -------------------------------------------------------------------------

export type BulkMoveListPayload = {
  slug: string
  /** Source option id; `null` = the cards without a column. */
  from: string | null
  /** Target option id; `null` = remove from any column. */
  to: string | null
}

export type BulkMoveListResult = {
  moved: number
  /** Visible at the source but the user cannot write them. */
  skipped: number
  /** Left out by the call cap. */
  remaining: number
}

/**
 * Transfers the whole column at once.
 *
 * **It does not trigger the card automations**, on purpose: the template
 * `beforeSave` sends an email on every list change, and moving forty cards through
 * the normal path would send forty emails. The dialog warns before confirming.
 */
export function useTableRowsBulkMoveListMutation(): UseMutationResult<
  BulkMoveListResult,
  HTTPError,
  BulkMoveListPayload
> {
  return useMutation<BulkMoveListResult, HTTPError, BulkMoveListPayload>({
    mutationFn: async function (payload: BulkMoveListPayload) {
      const route = apiPath`/tables/${payload.slug}/rows/bulk-move-list`
      return request<BulkMoveListResult>(route, {
        method: 'PATCH',
        body: JSON.stringify({ from: payload.from, to: payload.to }),
      })
    },
  })
}
