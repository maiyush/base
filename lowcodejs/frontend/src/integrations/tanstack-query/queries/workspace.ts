import { queryOptions } from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { search } from '#/lib/list-search'
import { shapeGuard } from '#/lib/payload-guard'
import type {
  AdministratorUserGroupShowResponse,
  AdministratorWorkspaceMemberShowResponse,
  AdministratorWorkspaceShowResponse,
} from '@lowcodejs/shared'

import { apiPath, requestChecked } from '../http'
import type { ReadOptions } from './_shared'

// ---------------------------------------------------------------------------
// /workspaces
// ---------------------------------------------------------------------------

// The lists' `{ data }` envelope is read field by field: check the shape.
// Same guard as the list sign-in reads (`mutations/user.ts`).
export const isWorkspaceList = shapeGuard<{
  data: Array<AdministratorWorkspaceShowResponse>
}>({
  data: 'array',
})

export const workspacesQueryOptions = (
  trashed = false,
): ReadOptions<
  Array<AdministratorWorkspaceShowResponse>,
  ReturnType<typeof queryKeys.workspaces.list>
> =>
  queryOptions({
    queryKey: queryKeys.workspaces.list(trashed),
    queryFn: async ({ signal }) => {
      // `?trashed=true` is the trash, and only the instance MASTER gets it; for
      // everyone else the backend ignores the param.
      const response = await requestChecked(
        '/workspaces'.concat(search({ trashed })),
        isWorkspaceList,
        { signal },
      )
      return response.data
    },
    // Short on purpose: losing access to a workspace must disappear from the switcher
    // without requiring a reload (window focus refetches).
    staleTime: 60 * 1000,
    refetchOnMount: (query) => query.state.isInvalidated,
  })

/**
 * Group catalog of **that** workspace. `GET /user-group` lists the groups of the
 * current plane, which are different; whoever invites is usually on the installation.
 */
const isWorkspaceGroupList = shapeGuard<{
  data: Array<AdministratorUserGroupShowResponse>
}>({
  data: 'array',
})

export const workspaceGroupsQueryOptions = (
  workspaceId: string,
): ReadOptions<
  Array<AdministratorUserGroupShowResponse>,
  ReturnType<typeof queryKeys.workspaces.groups>
> =>
  queryOptions({
    queryKey: queryKeys.workspaces.groups(workspaceId),
    queryFn: async ({ signal }) => {
      const response = await requestChecked(
        apiPath`/workspaces/${workspaceId}/groups`,
        isWorkspaceGroupList,
        { signal },
      )
      return response.data
    },
  })

const isWorkspaceMemberList = shapeGuard<{
  data: Array<AdministratorWorkspaceMemberShowResponse>
}>({
  data: 'array',
})

export const workspaceMembersQueryOptions = (
  workspaceId: string,
): ReadOptions<
  Array<AdministratorWorkspaceMemberShowResponse>,
  ReturnType<typeof queryKeys.workspaces.members>
> =>
  queryOptions({
    queryKey: queryKeys.workspaces.members(workspaceId),
    queryFn: async ({ signal }) => {
      const response = await requestChecked(
        apiPath`/workspaces/${workspaceId}/members`,
        isWorkspaceMemberList,
        { signal },
      )
      return response.data
    },
  })
