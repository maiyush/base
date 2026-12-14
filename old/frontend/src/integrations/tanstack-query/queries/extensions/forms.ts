import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import type { ConditionalFieldsConfig } from '#/lib/conditional-form-rules'
import { search } from '#/lib/list-search'
import type {
  Merge,
  Paginated,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import {
  HTTPError,
  HTTPErrorCode,
  HTTPStatus,
  apiPath,
  request,
} from '../../http'
import { nextPageOrUndefined } from '../_shared'
import type { ReadInfiniteOptions, ReadOptions } from '../_shared'

// ---------------------------------------------------------------------------
// The plugins: types that only their factories use
// ---------------------------------------------------------------------------

export type CascadeDropdownFilterOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'is_empty'
  | 'is_not_empty'
  | 'date_between'

export type CascadeDropdownFilter = {
  id: string
  fieldId: string
  fieldSlug: string
  fieldType: string
  operator: CascadeDropdownFilterOperator
  value: string | null
  values: Array<string>
  dateStart: string | null
  dateEnd: string | null
}

export type CascadeDropdownConfig = {
  _id?: string
  targetTableSlug: string
  targetFieldId: string
  targetFieldSlug: string
  sourceTableId: string
  sourceTableSlug: string
  parentFieldId: string
  parentFieldSlug: string
  childFieldId: string
  childFieldSlug: string
  enabled: boolean
  parentWidth: number
  childWidth: number
  filters: Array<CascadeDropdownFilter>
}

export type CascadeDropdownOption = { value: string; label: string }

export type CascadeDropdownOptionsParams = {
  sourceTableSlug: string
  targetTableSlug: string
  fieldId: string
  search?: string
}

export type CascadeDropdownChildParams = Merge<
  CascadeDropdownOptionsParams,
  { parentValue: string; perPage?: number }
>

// ---------------------------------------------------------------------------
// /plugins/conditional-fields
// ---------------------------------------------------------------------------

/**
 * A false `pluginActive` answers "no rule" without going to the network: with the
 * plugin off the route returns 404 `EXTENSION_NOT_ACTIVE` on every opened form.
 * It stays in the key (after the prefix, which the editor invalidation uses) so the
 * empty response does not serve whoever has the plugin on.
 */
export const conditionalFieldsRuntimeQueryOptions = (
  tableSlug: string,
  pluginActive = true,
): ReadOptions<
  ConditionalFieldsConfig,
  readonly ['conditional-fields', 'runtime', string, boolean]
> =>
  queryOptions({
    queryKey: [
      ...queryKeys.conditionalFields.runtime(tableSlug),
      pluginActive,
    ] as const,
    queryFn: async ({ signal }) => {
      if (!pluginActive) return { tableId: '', tableSlug, rules: [] }
      try {
        // The `await` is not decorative: without it the promise escapes the `try` and the
        // 404 bubbles up instead of becoming "no rule configured".
        return await request<ConditionalFieldsConfig>(
          apiPath`/plugins/conditional-fields/tables/${tableSlug}/runtime`,
          { signal },
        )
      } catch (error) {
        if (HTTPError.hasStatus(error, HTTPStatus.NOT_FOUND)) {
          return { tableId: '', tableSlug, rules: [] }
        }
        throw error
      }
    },
    enabled: tableSlug.length > 0,
  })

// ---------------------------------------------------------------------------
// /plugins/cascade-dropdown
// ---------------------------------------------------------------------------

/** A disabled plugin responds 404 with this `code`, and absence is not an error. */
function isInactiveExtensionError(error: unknown): boolean {
  const apiError = HTTPError.from(error)
  return (
    apiError?.status === HTTPStatus.NOT_FOUND &&
    apiError.code === HTTPErrorCode.EXTENSION_NOT_ACTIVE
  )
}

export const cascadeDropdownConfigQueryOptions = (
  tableSlug: string,
  fieldId: string,
): ReadOptions<
  CascadeDropdownConfig | null,
  ReturnType<typeof queryKeys.cascadeDropdown.config>
> =>
  queryOptions({
    queryKey: queryKeys.cascadeDropdown.config(tableSlug, fieldId),
    queryFn: async ({ signal }) => {
      try {
        return await request<CascadeDropdownConfig | null>(
          apiPath`/plugins/cascade-dropdown/tables/${tableSlug}/fields/${fieldId}/config`,
          { signal },
        )
      } catch (error) {
        if (isInactiveExtensionError(error)) return null
        throw error
      }
    },
    enabled: Boolean(tableSlug) && Boolean(fieldId),
  })

/** The route prefix for the options of a cascading field. */
function cascadeFieldPath(
  sourceTableSlug: string,
  targetTableSlug: string,
  fieldId: string,
): string {
  return apiPath`/plugins/cascade-dropdown/source/${sourceTableSlug}/target/${targetTableSlug}/fields/${fieldId}`
}

export const cascadeDropdownParentOptionsQueryOptions = (
  params: CascadeDropdownOptionsParams,
): ReadOptions<
  Array<CascadeDropdownOption>,
  ReturnType<typeof queryKeys.cascadeDropdown.parents>
> =>
  queryOptions({
    queryKey: queryKeys.cascadeDropdown.parents(
      params.sourceTableSlug,
      params.targetTableSlug,
      params.fieldId,
      params.search,
    ),
    queryFn: async ({ signal }) =>
      request<Array<CascadeDropdownOption>>(
        cascadeFieldPath(
          params.sourceTableSlug,
          params.targetTableSlug,
          params.fieldId,
        )
          .concat('/parent-options')
          .concat(search({ search: params.search })),
        { signal },
      ),
    enabled:
      Boolean(params.sourceTableSlug) &&
      Boolean(params.targetTableSlug) &&
      Boolean(params.fieldId),
  })

export const cascadeDropdownChildOptionsInfiniteQueryOptions = (
  params: CascadeDropdownChildParams,
): ReadInfiniteOptions<
  Paginated<WorkspaceRowShowResponse>,
  ReturnType<typeof queryKeys.cascadeDropdown.children>,
  number
> => {
  const perPage = params.perPage ?? 20
  return infiniteQueryOptions({
    queryKey: queryKeys.cascadeDropdown.children(
      params.sourceTableSlug,
      params.targetTableSlug,
      params.fieldId,
      params.parentValue,
      perPage,
      params.search,
    ),
    // No `signal`: a "load more" page in flight when the search changes the key would be
    // aborted and asked again on the way back (TBL-05, WS-04). Unconsumed, it finishes
    // and stays cached (_doc-lib/tanstack-query.md#guides/query-cancellation).
    queryFn: async ({ pageParam }) =>
      request<Paginated<WorkspaceRowShowResponse>>(
        cascadeFieldPath(
          params.sourceTableSlug,
          params.targetTableSlug,
          params.fieldId,
        )
          .concat('/child-options')
          .concat(
            search({
              parentValue: params.parentValue,
              page: pageParam,
              perPage,
              search: params.search,
            }),
          ),
      ),
    initialPageParam: 1,
    getNextPageParam: nextPageOrUndefined,
    enabled:
      Boolean(params.sourceTableSlug) &&
      Boolean(params.targetTableSlug) &&
      Boolean(params.fieldId) &&
      Boolean(params.parentValue),
  })
}

export const conditionalFieldsConfigQueryOptions = (
  tableSlug: string,
): ReadOptions<
  ConditionalFieldsConfig,
  ReturnType<typeof queryKeys.conditionalFields.config>
> =>
  queryOptions({
    queryKey: queryKeys.conditionalFields.config(tableSlug),
    queryFn: async ({ signal }) =>
      request<ConditionalFieldsConfig>(
        apiPath`/plugins/conditional-fields/tables/${tableSlug}/config`,
        { signal },
      ),
    enabled: Boolean(tableSlug),
  })
