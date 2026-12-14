import { queryOptions } from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import type { AdministratorUserMetadataGroupShowResponse } from '@lowcodejs/shared'

import { apiPath, request } from '../http'
import type { ReadOptions } from './_shared'

// ---------------------------------------------------------------------------
// /user-metadata-groups
// ---------------------------------------------------------------------------

/**
 * The definition of the metadata groups. Any authenticated account reads it:
 * the profile and the user forms need it to draw the fields.
 */
export const userMetadataGroupsQueryOptions = (): ReadOptions<
  Array<AdministratorUserMetadataGroupShowResponse>,
  readonly ['user-metadata-groups']
> =>
  queryOptions({
    queryKey: queryKeys.userMetadataGroups.all,
    queryFn: async ({ signal }) => {
      return request<Array<AdministratorUserMetadataGroupShowResponse>>(
        '/user-metadata-groups',
        {
          signal,
        },
      )
    },
    refetchOnMount: (query) => query.state.isInvalidated,
  })

export const userMetadataGroupQueryOptions = (
  groupId: string,
): ReadOptions<
  AdministratorUserMetadataGroupShowResponse,
  ReturnType<typeof queryKeys.userMetadataGroups.detail>
> =>
  queryOptions({
    queryKey: queryKeys.userMetadataGroups.detail(groupId),
    queryFn: async ({ signal }) => {
      return request<AdministratorUserMetadataGroupShowResponse>(
        apiPath`/user-metadata-groups/${groupId}`,
        { signal },
      )
    },
    enabled: Boolean(groupId),
  })
