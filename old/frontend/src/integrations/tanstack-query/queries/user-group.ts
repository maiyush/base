import { keepPreviousData, queryOptions } from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { search } from '#/lib/list-search'
import type {
  AdministratorPermissionShowResponse,
  AdministratorUserGroupPaginateQuery,
  AdministratorUserGroupShowResponse,
  Paginated,
} from '@lowcodejs/shared'

import { apiPath, request } from '../http'
import type { ReadOptions } from './_shared'

// ---------------------------------------------------------------------------
// /user-group
// ---------------------------------------------------------------------------

export const groupsQueryOptions = (
  params: AdministratorUserGroupPaginateQuery,
): ReadOptions<
  Paginated<AdministratorUserGroupShowResponse>,
  ReturnType<typeof queryKeys.groups.list>
> =>
  queryOptions({
    queryKey: queryKeys.groups.list(params),
    queryFn: async ({ signal }) => {
      return request<Paginated<AdministratorUserGroupShowResponse>>(
        '/user-group/paginated'.concat(search(params)),
        { signal },
      )
    },
    placeholderData: keepPreviousData,
  })

export const groupsAllQueryOptions = (): ReadOptions<
  Array<AdministratorUserGroupShowResponse>,
  readonly ['groups']
> =>
  queryOptions({
    queryKey: queryKeys.groups.all,
    queryFn: async ({ signal }) => {
      return request<Array<AdministratorUserGroupShowResponse>>('/user-group', {
        signal,
      })
    },
    refetchOnMount: (query) => query.state.isInvalidated,
  })

export const groupQueryOptions = (
  groupId: string,
): ReadOptions<
  AdministratorUserGroupShowResponse,
  ReturnType<typeof queryKeys.groups.detail>
> =>
  queryOptions({
    queryKey: queryKeys.groups.detail(groupId),
    queryFn: async ({ signal }) => {
      return request<AdministratorUserGroupShowResponse>(
        apiPath`/user-group/${groupId}`,
        { signal },
      )
    },
    enabled: Boolean(groupId),
  })

// ---------------------------------------------------------------------------
// /permissions
// ---------------------------------------------------------------------------

export const permissionsQueryOptions = (): ReadOptions<
  Array<AdministratorPermissionShowResponse>,
  readonly ['permissions']
> =>
  queryOptions({
    queryKey: queryKeys.permissions.all,
    queryFn: async ({ signal }) => {
      return request<Array<AdministratorPermissionShowResponse>>(
        '/permissions',
        { signal },
      )
    },
    // Zero on purpose: live status, which the 60s default would freeze.
    staleTime: 0,
  })
