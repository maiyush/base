import { keepPreviousData, queryOptions } from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { ROW_FILE_BATCH_SETTLED } from '#/lib/constant'
import { search } from '#/lib/list-search'
import { shapeGuard } from '#/lib/payload-guard'
import type {
  AdministratorAuditLogShowResponse,
  AdministratorUserLookupResponse,
  Paginated,
  RowRawFilters,
  WorkspaceFileBatchShowResponse,
  WorkspaceFileShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import type { ReadOptions } from './_shared'
import { apiPath, request, requestChecked } from '../http'

// ---------------------------------------------------------------------------
// /tables/:slug/rows
// ---------------------------------------------------------------------------

/**
 * The caller resolves `perPage` (the default comes from the Setting). Omitting the key is
 * intentional: the backend responds without pagination, which is what the Kanban needs.
 */
export const rowsQueryOptions = (
  slug: string,
  params: RowRawFilters,
): ReadOptions<
  Paginated<WorkspaceRowShowResponse>,
  ReturnType<typeof queryKeys.rows.list>
> =>
  queryOptions({
    queryKey: queryKeys.rows.list(slug, params),
    queryFn: async ({ signal }) => {
      return request<Paginated<WorkspaceRowShowResponse>>(
        apiPath`/tables/${slug}/rows/paginated`.concat(search(params)),
        { signal },
      )
    },
    enabled: Boolean(slug),
    placeholderData: keepPreviousData,
  })

/**
 * The user's unread mentions per forum channel, counted on the server. The
 * listing hides the `mensagens` group from non-privileged users, and the badge
 * that counted from it stayed at zero for registered users (FE-135). Under
 * `rows.all`: a new message or a read mention invalidate along with the rows.
 */
const isUnreadMentions = shapeGuard<{ channels: Record<string, number> }>({
  channels: 'object',
})

export const forumUnreadMentionsQueryOptions = (
  slug: string,
): ReadOptions<
  { channels: Record<string, number> },
  ReturnType<typeof queryKeys.rows.forumUnreadMentions>
> =>
  queryOptions({
    queryKey: queryKeys.rows.forumUnreadMentions(slug),
    queryFn: async ({ signal }) => {
      return requestChecked(
        apiPath`/tables/${slug}/forum/mentions/unread`,
        isUnreadMentions,
        { signal },
      )
    },
    enabled: Boolean(slug),
  })

/**
 * The card comment `@` candidates: only who reads the table and the row, the
 * same rule as the notification. `/users/lookup` listed the whole workspace.
 */
export const rowMentionCandidatesQueryOptions = (
  slug: string,
  rowId: string,
  params: { search?: string; page?: number; perPage?: number },
): ReadOptions<
  Paginated<AdministratorUserLookupResponse>,
  ReturnType<typeof queryKeys.rows.mentionCandidates>
> =>
  queryOptions({
    queryKey: queryKeys.rows.mentionCandidates(slug, rowId, params),
    queryFn: async ({ signal }) => {
      return request<Paginated<AdministratorUserLookupResponse>>(
        apiPath`/tables/${slug}/rows/${rowId}/mention-candidates`.concat(
          search(params),
        ),
        { signal },
      )
    },
  })

export const rowQueryOptions = (
  slug: string,
  rowId: string,
): ReadOptions<
  WorkspaceRowShowResponse,
  ReturnType<typeof queryKeys.rows.detail>
> =>
  queryOptions({
    queryKey: queryKeys.rows.detail(slug, rowId),
    queryFn: async ({ signal }) => {
      return request<WorkspaceRowShowResponse>(
        apiPath`/tables/${slug}/rows/${rowId}`,
        { signal },
      )
    },
    enabled: Boolean(slug) && Boolean(rowId),
  })

export const rowBySlugQueryOptions = (
  slug: string,
  rowSlug: string,
): ReadOptions<
  WorkspaceRowShowResponse,
  ReturnType<typeof queryKeys.rows.bySlug>
> =>
  queryOptions({
    queryKey: queryKeys.rows.bySlug(slug, rowSlug),
    queryFn: async ({ signal }) => {
      return request<WorkspaceRowShowResponse>(
        apiPath`/tables/${slug}/rows/by-slug/${rowSlug}`,
        {
          signal,
        },
      )
    },
    enabled: Boolean(slug) && Boolean(rowSlug),
  })

// ---------------------------------------------------------------------------
// /tables/:slug/rows/:id/groups/:group
// ---------------------------------------------------------------------------

export const groupRowsQueryOptions = (
  slug: string,
  rowId: string,
  groupSlug: string,
  params: { page?: number; perPage?: number; search?: string },
): ReadOptions<
  Paginated<WorkspaceRowShowResponse>,
  ReturnType<typeof queryKeys.groupRows.paginated>
> =>
  queryOptions({
    queryKey: queryKeys.groupRows.paginated(slug, rowId, groupSlug, params),
    queryFn: async ({ signal }) => {
      return request<Paginated<WorkspaceRowShowResponse>>(
        apiPath`/tables/${slug}/rows/${rowId}/groups/${groupSlug}/paginated`.concat(
          search(params),
        ),
        { signal },
      )
    },
    enabled: Boolean(slug) && Boolean(rowId) && Boolean(groupSlug),
    // Without this, changing pages goes through `pending` and the list empties.
    placeholderData: keepPreviousData,
  })

/**
 * The state of a file batch.
 *
 * Two sources serve the same screen for the same reason as `file-import`: the socket
 * serves the open tab, and this query serves the first paint and whoever
 * reloaded the page. `enabled` covers the case of no batch yet.
 */
export const rowFileBatchStatusQueryOptions = (
  tableSlug: string,
  batchId: string | null,
): ReadOptions<
  WorkspaceFileBatchShowResponse,
  ReturnType<typeof queryKeys.rows.fileBatch>
> =>
  queryOptions({
    queryKey: queryKeys.rows.fileBatch(tableSlug, batchId ?? ''),
    queryFn: async ({ signal }) => {
      return request<WorkspaceFileBatchShowResponse>(
        apiPath`/tables/${tableSlug}/rows/imports/files/${batchId ?? ''}`,
        {
          // The polling hits here every few seconds; it is the backend that leaves
          // this route out of the audit (`NOT_AUDITED` in the logger-hook).
          signal,
        },
      )
    },
    enabled: Boolean(batchId),
    /** Same reason as the function form above: it turns itself off on the outcome. */
    refetchInterval: (query) => {
      const status = query.state.data?.status
      // Its own list, not the CSV import one: the two vocabularies match
      // today and have no reason at all to match tomorrow.
      if (status && ROW_FILE_BATCH_SETTLED.includes(status)) return false
      return 3_000
    },
  })

export type CsvImportRowError = {
  line: number
  field: string
  value: string
  message: string
}

export type CsvImportCompletedEvent = {
  job_id: string
  imported: number
  skipped: number
  total: number
  errors?: Array<CsvImportRowError>
  /** Columns of a type not importable yet (FILE, FIELD_GROUP), ignored. */
  ignoredColumns?: Array<string>
}

export type CsvImportErrorEvent = {
  job_id: string
  message: string
  cause: string
}

export type CsvImportStatus =
  | { status: 'processing'; result: null }
  | { status: 'completed'; result: CsvImportCompletedEvent }
  | { status: 'error'; result: CsvImportErrorEvent }

/**
 * HTTP fallback of the CSV import. The `/csv-import` socket is still the fast
 * path; polling decides when it does not deliver (proxy without upgrade,
 * stuck long-polling), which was when the dialog stayed silent forever.
 */
export const rowCsvImportStatusQueryOptions = (
  tableSlug: string,
  jobId: string | null,
): ReadOptions<CsvImportStatus, ReturnType<typeof queryKeys.rows.csvImport>> =>
  queryOptions({
    queryKey: queryKeys.rows.csvImport(tableSlug, jobId ?? ''),
    queryFn: async ({ signal }) => {
      return request<CsvImportStatus>(
        apiPath`/tables/${tableSlug}/rows/imports/csv/${jobId ?? ''}`,
        { signal },
      )
    },
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      const status = query.state.data?.status
      if (status && status !== 'processing') return false
      return 3_000
    },
  })

// ---------------------------------------------------------------------------
// Documents layout: favorites, history and file versions
// ---------------------------------------------------------------------------

export const rowFavoritesQueryOptions = (
  slug: string,
): ReadOptions<
  { ids: Array<string> },
  ReturnType<typeof queryKeys.rows.favorites>
> =>
  queryOptions({
    queryKey: queryKeys.rows.favorites(slug),
    queryFn: async ({ signal }) => {
      return request<{ ids: Array<string> }>(
        apiPath`/tables/${slug}/rows/favorites`,
        { signal },
      )
    },
    enabled: Boolean(slug),
  })

export const rowHistoryQueryOptions = (
  slug: string,
  rowId: string,
): ReadOptions<
  { data: Array<AdministratorAuditLogShowResponse> },
  ReturnType<typeof queryKeys.rows.history>
> =>
  queryOptions({
    queryKey: queryKeys.rows.history(slug, rowId),
    queryFn: async ({ signal }) => {
      return request<{ data: Array<AdministratorAuditLogShowResponse> }>(
        apiPath`/tables/${slug}/rows/${rowId}/history`,
        { signal },
      )
    },
    enabled: Boolean(slug) && Boolean(rowId),
  })

export type RowFileVersion = {
  _id: string
  createdAt: string
  storage: WorkspaceFileShowResponse | null
  author: { _id: string; name: string } | null
}

export type RowFileVersions = {
  current: Array<WorkspaceFileShowResponse>
  versions: Array<RowFileVersion>
}

export const rowFileVersionsQueryOptions = (
  slug: string,
  rowId: string,
  fieldId: string,
): ReadOptions<
  RowFileVersions,
  ReturnType<typeof queryKeys.rows.fileVersions>
> =>
  queryOptions({
    queryKey: queryKeys.rows.fileVersions(slug, rowId, fieldId),
    queryFn: async ({ signal }) => {
      return request<RowFileVersions>(
        apiPath`/tables/${slug}/rows/${rowId}/files/${fieldId}/versions`,
        { signal },
      )
    },
    enabled: Boolean(slug) && Boolean(rowId) && Boolean(fieldId),
  })
