import { queryOptions } from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

import { apiPath, request } from '../http'
import type { ReadOptions } from './_shared'

// ---------------------------------------------------------------------------
// /tables/:slug/fields
// ---------------------------------------------------------------------------

export const fieldQueryOptions = (
  tableSlug: string,
  fieldId: string,
): ReadOptions<
  WorkspaceFieldShowResponse,
  ReturnType<typeof queryKeys.fields.detail>
> =>
  queryOptions({
    queryKey: queryKeys.fields.detail(tableSlug, fieldId),
    queryFn: async ({ signal }) => {
      return request<WorkspaceFieldShowResponse>(
        apiPath`/tables/${tableSlug}/fields/${fieldId}`,
        {
          signal,
        },
      )
    },
    enabled: Boolean(tableSlug) && Boolean(fieldId),
  })

export const groupFieldQueryOptions = (
  tableSlug: string,
  groupSlug: string,
  fieldId: string,
): ReadOptions<
  WorkspaceFieldShowResponse,
  ReturnType<typeof queryKeys.groupFields.detail>
> =>
  queryOptions({
    queryKey: queryKeys.groupFields.detail(tableSlug, groupSlug, fieldId),
    queryFn: async ({ signal }) => {
      const route = apiPath`/tables/${tableSlug}/groups/${groupSlug}/fields/${fieldId}`
      return request<WorkspaceFieldShowResponse>(route, { signal })
    },
    enabled: Boolean(tableSlug) && Boolean(fieldId) && Boolean(groupSlug),
  })
