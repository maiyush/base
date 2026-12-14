import { useMutation } from '@tanstack/react-query'
import type { UseMutationResult } from '@tanstack/react-query'

import { settleInPool } from '#/lib/bulk'
import type {
  WorkspaceTableCreatePayload,
  WorkspaceTableImportAnalyzePayload,
  WorkspaceTableImportAnalyzeResponse,
  WorkspaceTableImportCommitPayload,
  WorkspaceTableImportCommitResponse,
  WorkspaceTableImportPreviewColumnPayload,
  WorkspaceTableImportPreviewColumnResponse,
  WorkspaceTableImportUploadResponse,
  WorkspaceTableSchemaImportPayload,
  WorkspaceTableSchemaImportResponse,
  WorkspaceTableShowResponse,
  WorkspaceTableUpdatePayload,
} from '@lowcodejs/shared'

import type { HTTPError } from '../http'
import { LONG_TIMEOUT, apiPath, request } from '../http'
import { longInit, useEmptyTrashMutation, useJsonMutation } from './_shared'
import type {
  DeletedResult,
  IdsPayload,
  ModifiedResult,
  MutationProps,
} from './_shared'

// -------------------------------------------------------------------------
// use-schema-import
// -------------------------------------------------------------------------

export function useSchemaImportMutation(
  options?: MutationProps<
    WorkspaceTableSchemaImportResponse,
    WorkspaceTableSchemaImportPayload
  >,
): UseMutationResult<
  WorkspaceTableSchemaImportResponse,
  HTTPError,
  WorkspaceTableSchemaImportPayload
> {
  // The server creates every table and field inside the request; with 15 s
  // a large YAML aborted on the client ("nao foi possivel conectar") while
  // the server finished the import.
  return useJsonMutation('/tables/schema-import', 'POST', options, longInit)
}

// -------------------------------------------------------------------------
// use-table-create
// -------------------------------------------------------------------------

export function useTableCreateMutation(
  options?: MutationProps<
    WorkspaceTableShowResponse,
    WorkspaceTableCreatePayload
  >,
): UseMutationResult<
  WorkspaceTableShowResponse,
  HTTPError,
  WorkspaceTableCreatePayload
> {
  return useJsonMutation('/tables', 'POST', options)
}

// -------------------------------------------------------------------------
// use-table-update
// -------------------------------------------------------------------------

type UseTableUpdateProps = MutationProps<
  WorkspaceTableShowResponse,
  WorkspaceTableUpdatePayload
>

export function useTableUpdateMutation(
  options?: UseTableUpdateProps,
): UseMutationResult<
  WorkspaceTableShowResponse,
  HTTPError,
  WorkspaceTableUpdatePayload,
  unknown
> {
  return useMutation<
    WorkspaceTableShowResponse,
    HTTPError,
    WorkspaceTableUpdatePayload
  >({
    ...options,
    mutationFn: async function ({
      routeSlug,
      ...body
    }: WorkspaceTableUpdatePayload) {
      // `routeSlug` identifies the route and is not accepted in the body: the
      // body has `additionalProperties: false`, and it brought the whole update
      // down with 400.
      return request<WorkspaceTableShowResponse>(
        apiPath`/tables/${routeSlug}`,
        {
          method: 'PUT',
          body: JSON.stringify(body),
        },
      )
    },
  })
}

// -------------------------------------------------------------------------
// use-table-empty-trash
// -------------------------------------------------------------------------

export function useTableEmptyTrashMutation(
  options?: MutationProps<DeletedResult, void>,
): UseMutationResult<DeletedResult, HTTPError, void> {
  return useEmptyTrashMutation('/tables/purge', options)
}

// -------------------------------------------------------------------------
// use-table-bulk-trash / -restore / -delete
// -------------------------------------------------------------------------

/** Restore skips a slug already taken by an active table, and says which ones. */
type TableBulkRestoreResult = {
  modified: number
  skipped?: Array<string>
}

export function useTableBulkTrashMutation(
  options?: MutationProps<ModifiedResult, IdsPayload>,
): UseMutationResult<ModifiedResult, HTTPError, IdsPayload> {
  return useJsonMutation('/tables/bulk-archive', 'PATCH', options)
}

export function useTableBulkRestoreMutation(
  options?: MutationProps<TableBulkRestoreResult, IdsPayload>,
): UseMutationResult<TableBulkRestoreResult, HTTPError, IdsPayload> {
  return useJsonMutation('/tables/bulk-unarchive', 'PATCH', options)
}

/**
 * Permanent table deletion is **by slug, one by one**: the API has no table
 * `bulk-delete`, and inventing a new contract for a selection bar would be
 * writing an endpoint for a button. `allSettled` and not `all` because with
 * `all` the first failure aborts the rest, and the person is left with half deleted
 * without knowing which half. N is bounded by `perPage`, and concurrency by
 * `settleInPool`.
 */
const TABLE_BULK_DELETE_CONCURRENCY = 3

type TableBulkDeletePayload = { slugs: Array<string> }

type TableBulkDeleteResult = { deleted: number; failed: Array<string> }

export function useTableBulkDeleteMutation(
  options?: MutationProps<TableBulkDeleteResult, TableBulkDeletePayload>,
): UseMutationResult<TableBulkDeleteResult, HTTPError, TableBulkDeletePayload> {
  return useMutation<TableBulkDeleteResult, HTTPError, TableBulkDeletePayload>({
    ...options,
    mutationFn: async function ({ slugs }) {
      // Three at a time: each deletion drops the table collection on the
      // server, and the selection may be the whole page.
      const results = await settleInPool(
        slugs,
        TABLE_BULK_DELETE_CONCURRENCY,
        (slug) =>
          request<unknown>(apiPath`/tables/${slug}`, {
            method: 'DELETE',
          }),
      )

      const failed = slugs.filter(
        (_slug, index) => results[index]?.status === 'rejected',
      )

      return { deleted: slugs.length - failed.length, failed }
    },
  })
}

// -------------------------------------------------------------------------
// use-table-delete
// -------------------------------------------------------------------------

type TableDeletePayload = { slug: string }

/** `/tables/<slug><suffix>` without a body: delete, trash and restore the table. */
function useTableSlugMutation(
  method: 'PATCH' | 'DELETE',
  suffix: string,
  options?: MutationProps<void, TableDeletePayload>,
): UseMutationResult<void, HTTPError, TableDeletePayload> {
  return useMutation<void, HTTPError, TableDeletePayload>({
    ...options,
    mutationFn: async function ({ slug }) {
      await request<unknown>(apiPath`/tables/${slug}`.concat(suffix), {
        method,
      })
    },
  })
}

export function useTableDeleteMutation(
  options?: MutationProps<void, TableDeletePayload>,
): UseMutationResult<void, HTTPError, TableDeletePayload> {
  return useTableSlugMutation('DELETE', '', options)
}

// -------------------------------------------------------------------------
// use-table-trash / use-table-restore
// -------------------------------------------------------------------------

export function useTableTrashMutation(
  options?: MutationProps<void, TableDeletePayload>,
): UseMutationResult<void, HTTPError, TableDeletePayload> {
  return useTableSlugMutation('PATCH', '/archive', options)
}

export function useTableRestoreMutation(
  options?: MutationProps<void, TableDeletePayload>,
): UseMutationResult<void, HTTPError, TableDeletePayload> {
  return useTableSlugMutation('PATCH', '/unarchive', options)
}

// -------------------------------------------------------------------------
// table/file-import
// -------------------------------------------------------------------------

type TableFileImportUploadPayload = { file: File }

export function useTableFileImportUploadMutation(
  options?: MutationProps<
    WorkspaceTableImportUploadResponse,
    TableFileImportUploadPayload
  >,
): UseMutationResult<
  WorkspaceTableImportUploadResponse,
  HTTPError,
  TableFileImportUploadPayload
> {
  return useMutation<
    WorkspaceTableImportUploadResponse,
    HTTPError,
    TableFileImportUploadPayload
  >({
    ...options,
    mutationFn: async function ({ file }: TableFileImportUploadPayload) {
      const form = new FormData()
      form.append('file', file)
      // No `Content-Type`: `FormData` builds it, with the `boundary` that
      // separates the parts, and `request()` knows not to overwrite it.
      // `LONG_TIMEOUT`: `upload.use-case` reads the spreadsheet to list the sheets
      // (`reader.read`) before responding; on a large spreadsheet that exceeds
      // the short deadline, and the screen showed a connection error with the import created.
      return request<WorkspaceTableImportUploadResponse>(
        '/tables/imports/file',
        {
          method: 'POST',
          body: form,
          timeout: LONG_TIMEOUT,
        },
      )
    },
  })
}

export function useTableFileImportAnalyzeMutation(
  options?: MutationProps<
    WorkspaceTableImportAnalyzeResponse,
    WorkspaceTableImportAnalyzePayload
  >,
): UseMutationResult<
  WorkspaceTableImportAnalyzeResponse,
  HTTPError,
  WorkspaceTableImportAnalyzePayload
> {
  return useMutation<
    WorkspaceTableImportAnalyzeResponse,
    HTTPError,
    WorkspaceTableImportAnalyzePayload
  >({
    ...options,
    mutationFn: async function ({
      importId,
      ...body
    }: WorkspaceTableImportAnalyzePayload) {
      // `LONG_TIMEOUT`: `analyze.use-case` reads and infers the type of **all** the
      // data rows of the chosen sheet before responding.
      return request<WorkspaceTableImportAnalyzeResponse>(
        apiPath`/tables/imports/${importId}/analyze`,
        {
          method: 'POST',
          body: JSON.stringify(body),
          timeout: LONG_TIMEOUT,
        },
      )
    },
  })
}

export function useTableFileImportPreviewColumnMutation(
  options?: MutationProps<
    WorkspaceTableImportPreviewColumnResponse,
    WorkspaceTableImportPreviewColumnPayload
  >,
): UseMutationResult<
  WorkspaceTableImportPreviewColumnResponse,
  HTTPError,
  WorkspaceTableImportPreviewColumnPayload
> {
  return useMutation<
    WorkspaceTableImportPreviewColumnResponse,
    HTTPError,
    WorkspaceTableImportPreviewColumnPayload
  >({
    ...options,
    mutationFn: async function ({
      importId,
      columnIndex,
      ...body
    }: WorkspaceTableImportPreviewColumnPayload) {
      return request<WorkspaceTableImportPreviewColumnResponse>(
        apiPath`/tables/imports/${importId}/columns/${String(columnIndex)}/preview`,
        { method: 'POST', body: JSON.stringify(body) },
      )
    },
  })
}

export function useTableFileImportCommitMutation(
  options?: MutationProps<
    WorkspaceTableImportCommitResponse,
    WorkspaceTableImportCommitPayload
  >,
): UseMutationResult<
  WorkspaceTableImportCommitResponse,
  HTTPError,
  WorkspaceTableImportCommitPayload
> {
  return useMutation<
    WorkspaceTableImportCommitResponse,
    HTTPError,
    WorkspaceTableImportCommitPayload
  >({
    ...options,
    mutationFn: async function ({
      importId,
      ...body
    }: WorkspaceTableImportCommitPayload) {
      return request<WorkspaceTableImportCommitResponse>(
        apiPath`/tables/imports/${importId}/commit`,
        { method: 'POST', body: JSON.stringify(body) },
      )
    },
  })
}
