/**
 * The API mutations, one file per module (`mutations/<module>.ts`, mirroring
 * the backend `features/<module>/`); the shape common to all of them lives here.
 *
 * Each hook keeps a `mutationFn`, and that is all. `onSuccess`, `onError` and
 * `onSettled` are a screen decision: the same hook is called from different routes
 * and components, and each one handles the result its own way. **Nothing here runs
 * a callback**: the hook forwards what it received through `...options`, and a new
 * callback does not require editing this file.
 *
 * Invalidation lives in the caller, always by the `.all` prefix and with `await`;
 * returning the promise keeps `isPending` true until the refetch finishes.
 * Components outside a route do not call `useQueryClient()`: the `client` arrives in
 * the last argument of every callback (`context`, the 4th in `onSuccess`/`onError`
 * and the 5th in `onSettled`).
 *
 * The canonical shape of each hook:
 *
 *   export function useX(options?: MutationProps<TData, TPayload>) {
 *     return useMutation<TData, HTTPError, TPayload>({
 *       ...options,            // before mutationFn, so it does not overwrite it
 *       mutationFn: (payload) => request<TData>('/path', { ... }),
 *     })
 *   }
 *
 * The explicit generics on `useMutation` are not decoration: they give the
 * caller callbacks their contextual type.
 */
import { useMutation } from '@tanstack/react-query'
import type {
  UseMutationOptions,
  UseMutationResult,
} from '@tanstack/react-query'

import { downloadCsvFromApi } from '#/lib/csv-export'
import type { RowRawFilters } from '@lowcodejs/shared'

import type { HTTPError, SendInit } from '../http'
import { LONG_TIMEOUT, apiPath, request } from '../http'

// -------------------------------------------------------------------------
// The common shape of the hooks
// -------------------------------------------------------------------------

/**
 * The options every mutation hook here accepts: TanStack Query's `onError`, plus
 * an `onSuccess` that receives the data and the variables.
 *
 * Thirty-four types spelled out this same shape, each only swapping the
 * `<data, payload>` pair, and nothing guaranteed they stayed the same.
 */
export type MutationProps<TData, TPayload> = Omit<
  UseMutationOptions<TData, HTTPError, TPayload>,
  'mutationFn'
>

/** The payload and response shapes that the trash and batch routes repeat. */
export type IdPayload = { _id: string }

export type IdsPayload = { ids: Array<string> }

export type DeletedResult = { deleted: number }

export type ModifiedResult = { modified: number }

/**
 * The hook whose `mutationFn` is just the JSON payload on a fixed path (create,
 * batch (`ids`), setup steps) and the trash ones by `_id`. They were the same
 * hook spelled out for each entity, only swapping path and verb.
 */
export function useJsonMutation<TData, TPayload>(
  path: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  options?: MutationProps<TData, TPayload>,
  init?: () => SendInit,
): UseMutationResult<TData, HTTPError, TPayload> {
  return useMutation<TData, HTTPError, TPayload>({
    ...options,
    mutationFn: function (payload) {
      return request<TData>(path, {
        ...init?.(),
        method,
        body: JSON.stringify(payload),
      })
    },
  })
}

/**
 * The deadline of operations that run entirely inside the request (see
 * `LONG_TIMEOUT` in `http.ts`).
 */
export function longInit(): SendInit {
  return { timeout: LONG_TIMEOUT }
}

/** Empty the trash: bodyless `DELETE`. */
export function useEmptyTrashMutation(
  path: string,
  options?: MutationProps<DeletedResult, void>,
): UseMutationResult<DeletedResult, HTTPError, void> {
  return useMutation<DeletedResult, HTTPError, void>({
    ...options,
    mutationFn: function () {
      return request<DeletedResult>(path, { method: 'DELETE' })
    },
  })
}

/** `<base>/<_id><suffix>` without a body: delete, send to trash, restore. */
export function useIdRouteMutation<
  TData,
  TPayload extends IdPayload = IdPayload,
>(
  base: string,
  method: 'PATCH' | 'DELETE',
  suffix: string,
  options?: MutationProps<TData, TPayload>,
): UseMutationResult<TData, HTTPError, TPayload> {
  return useMutation<TData, HTTPError, TPayload>({
    ...options,
    mutationFn: function ({ _id }) {
      return request<TData>(base.concat(apiPath`/${_id}`, suffix), {
        method,
      })
    },
  })
}

/** `<base>/<_id>` with the rest of the payload in the body: `_id` only identifies the route. */
export function useUpdateByIdMutation<TData, TPayload extends IdPayload>(
  base: string,
  method: 'PATCH' | 'PUT',
  options?: MutationProps<TData, TPayload>,
): UseMutationResult<TData, HTTPError, TPayload> {
  return useMutation<TData, HTTPError, TPayload>({
    ...options,
    // The body has `additionalProperties: false`: an `_id` in it would trigger the 400.
    mutationFn: function ({ _id, ...body }) {
      return request<TData>(base.concat(apiPath`/${_id}`), {
        method,
        body: JSON.stringify(body),
      })
    },
  })
}

// -------------------------------------------------------------------------
// use-csv-export
// -------------------------------------------------------------------------

export type CsvExportParams = RowRawFilters | undefined

/**
 * Callers pass the whole route `search`, which always carries `page`
 * (it has `.default(1)`) and may carry `order-*`/`perPage`. None of the export
 * endpoints declare those keys and the querystring has `additionalProperties:
 * false`; any of them brings the download down with 400. Export is not paginated,
 * so discarding here fixes it for every caller.
 */
function stripPaginationParams(params: CsvExportParams): RowRawFilters {
  const result: RowRawFilters = {}

  for (const [key, value] of Object.entries(params ?? {})) {
    if (key === 'page' || key === 'perPage') continue
    if (key.startsWith('order-')) continue
    if (value === undefined) continue
    result[key] = value
  }

  return result
}

type UseCsvExportProps = MutationProps<void, CsvExportParams>

/**
 * Hook factory for CSV export: calls `send()` and downloads the body as a `Blob`,
 * honoring the `Content-Disposition`.
 *
 * The `Blob`-to-JSON error conversion that lived here is gone: with axios and
 * `responseType: 'blob'`, a 400 body also came as a `Blob` and had to be read by
 * hand for the toast to have a message. `send()` reads the error body as JSON
 * and throws `HTTPError` already with `message` and `code`.
 */
export function useCsvExportMutation(
  endpoint: string,
  fallbackFilename = 'export.csv',
  options?: UseCsvExportProps,
): UseMutationResult<void, HTTPError, CsvExportParams, unknown> {
  return useMutation<void, HTTPError, CsvExportParams>({
    ...options,
    mutationFn: async function (params: CsvExportParams) {
      await downloadCsvFromApi(
        endpoint,
        stripPaginationParams(params),
        fallbackFilename,
      )
    },
  })
}
