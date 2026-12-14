import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
} from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { search } from '#/lib/list-search'
import { WORKSPACE_HEADER } from '#/lib/workspace-cookie'
import type {
  AdministratorUserLookupResponse,
  AdministratorUserPaginateQuery,
  AdministratorUserShowResponse,
  AuthenticationSessionAccountsResponse,
  Paginated,
} from '@lowcodejs/shared'

import { apiPath, request } from '../http'
import { nextPageOrUndefined } from './_shared'
import type { ReadInfiniteOptions, ReadOptions } from './_shared'

// ---------------------------------------------------------------------------
// /users
// ---------------------------------------------------------------------------

export const usersQueryOptions = (
  params: AdministratorUserPaginateQuery,
): ReadOptions<
  Paginated<AdministratorUserShowResponse>,
  ReturnType<typeof queryKeys.users.list>
> =>
  queryOptions({
    queryKey: queryKeys.users.list(params),
    queryFn: async ({ signal }) => {
      return request<Paginated<AdministratorUserShowResponse>>(
        '/users/paginated'.concat(search(params)),
        { signal },
      )
    },
    /**
     * It is not decoration: without it, changing pages goes through `pending` and the
     * whole table empties mid-navigation; the list vanishes, the skeleton shows up and
     * goes away. With it the previous page stays on screen until the new one arrives, and
     * `isPlaceholderData` tells the screen that what is there is still the old one.
     */
    placeholderData: keepPreviousData,
  })

export const userQueryOptions = (
  userId: string,
): ReadOptions<
  AdministratorUserShowResponse,
  ReturnType<typeof queryKeys.users.detail>
> =>
  queryOptions({
    queryKey: queryKeys.users.detail(userId),
    queryFn: async ({ signal }) => {
      return request<AdministratorUserShowResponse>(apiPath`/users/${userId}`, {
        signal,
      })
    },
    enabled: Boolean(userId),
  })

/**
 * `installationScope` forces the **installation** plane on this call, sending an
 * empty `X-Workspace` header. Inside a workspace the account listing is its
 * members'; whoever invites needs exactly the larger set, and that is the
 * only legitimate case. It goes in the `queryKey` so the two scopes do not
 * trample each other in the cache.
 */
export const usersInfiniteQueryOptions = (
  params: AdministratorUserPaginateQuery = {},
  options: { installationScope?: boolean } = {},
): ReadInfiniteOptions<
  Paginated<AdministratorUserShowResponse>,
  ReturnType<typeof queryKeys.users.infinite>,
  number
> =>
  infiniteQueryOptions({
    queryKey: queryKeys.users.infinite({
      ...params,
      installationScope: options.installationScope ?? false,
    }),
    // No `signal`: a "load more" page in flight when the search changes the key would be
    // aborted and asked again on the way back (TBL-05, WS-04). Unconsumed, it finishes
    // and stays cached (_doc-lib/tanstack-query.md#guides/query-cancellation).
    queryFn: async ({ pageParam }) => {
      let headers: Record<string, string> | undefined
      if (options.installationScope) headers = { [WORKSPACE_HEADER]: '' }

      return request<Paginated<AdministratorUserShowResponse>>(
        '/users/paginated'.concat(search({ ...params, page: pageParam })),
        { headers },
      )
    },
    initialPageParam: params.page ?? 1,
    getNextPageParam: nextPageOrUndefined,
  })

/*
 * `/users/lookup` is the route of the user **pickers**: forum composer and channel,
 * @ mention, record USER field, table guests. It requires only a session and
 * returns `{ _id, name }` of the active members of the current workspace
 * (the `X-Workspace` that `request` already sends), with search by name.
 *
 * Before, these pickers read `/users/paginated`, which requires MANAGE_USERS: a
 * regular user got 403 when opening the forum composer (VIEW-FORUM-01a).
 * `/users/paginated` stayed for the user admin screens and the member invite
 * (`installationScope`), which need the whole installation and the
 * email.
 */
type UserLookupParams = { search?: string; page?: number; perPage?: number }

export const usersLookupQueryOptions = (
  params: UserLookupParams,
): ReadOptions<
  Paginated<AdministratorUserLookupResponse>,
  ReturnType<typeof queryKeys.users.lookup>
> =>
  queryOptions({
    queryKey: queryKeys.users.lookup(params),
    queryFn: async ({ signal }) => {
      return request<Paginated<AdministratorUserLookupResponse>>(
        '/users/lookup'.concat(search(params)),
        { signal },
      )
    },
  })

export const usersLookupInfiniteQueryOptions = (
  params: Omit<UserLookupParams, 'page'> = {},
): ReadInfiniteOptions<
  Paginated<AdministratorUserLookupResponse>,
  ReturnType<typeof queryKeys.users.lookupInfinite>,
  number
> =>
  infiniteQueryOptions({
    queryKey: queryKeys.users.lookupInfinite(params),
    // No `signal`: a "load more" page in flight when the search changes the key would be
    // aborted and asked again on the way back (TBL-05, WS-04). Unconsumed, it finishes
    // and stays cached (_doc-lib/tanstack-query.md#guides/query-cancellation).
    queryFn: async ({ pageParam }) => {
      return request<Paginated<AdministratorUserLookupResponse>>(
        '/users/lookup'.concat(search({ ...params, page: pageParam })),
      )
    },
    initialPageParam: 1,
    getNextPageParam: nextPageOrUndefined,
  })

export const userLookupQueryOptions = (
  userId: string,
): ReadOptions<
  AdministratorUserLookupResponse,
  ReturnType<typeof queryKeys.users.lookupDetail>
> =>
  queryOptions({
    queryKey: queryKeys.users.lookupDetail(userId),
    queryFn: async ({ signal }) => {
      return request<AdministratorUserLookupResponse>(
        apiPath`/users/lookup/${userId}`,
        { signal },
      )
    },
    enabled: Boolean(userId),
  })

/**
 * Session and configuration data (profile, accounts, Setting, groups, active
 * extensions, workspaces) is read by almost every screen, and each screen that mounts
 * hangs a new observer. With the default `refetchOnMount`, every new observer on
 * data older than a minute redid the request: coming back from a form opened
 * a minute ago redid `/profile`, `/setting`, `/user-group`,
 * `/extensions/active`, `/workspaces`, `/authentication/accounts` all at once.
 *
 * Mounting only fetches again when someone **invalidated** the key (the mutation that
 * changes the data does that). Window focus and invalidation still apply.
 */
// Read in the factories as `refetchOnMount: (query) => query.state.isInvalidated`
// (inline, so TanStack infers each one's query type).

// ---------------------------------------------------------------------------
// /profile
// ---------------------------------------------------------------------------

export const profileQueryOptions = (): ReadOptions<
  AdministratorUserShowResponse,
  readonly ['profile']
> =>
  queryOptions({
    queryKey: queryKeys.profile.all,
    queryFn: async ({ signal }) => {
      return request<AdministratorUserShowResponse>('/profile', { signal })
    },
    refetchOnMount: (query) => query.state.isInvalidated,
  })

/**
 * The current session user, read from the TanStack Query cache.
 *
 * Use this in `beforeLoad` and `loader`, which also run on the server. There is no
 * session store: who is signed in is server data, and server data lives in the
 * cache, which is per request (see `getContext` in `query-context.ts`).
 *
 * `_private/layout.tsx` populates this key in its own `beforeLoad`, which
 * runs before the child routes' one. `null` = unauthenticated session.
 */
export function getSessionUser(
  queryClient: QueryClient,
): AdministratorUserShowResponse | null {
  return queryClient.getQueryData(profileQueryOptions().queryKey) ?? null
}

// ---------------------------------------------------------------------------
// /authentication
// ---------------------------------------------------------------------------

export const accountsQueryOptions = (): ReadOptions<
  AuthenticationSessionAccountsResponse,
  ReturnType<typeof queryKeys.authentication.accounts>
> =>
  queryOptions({
    queryKey: queryKeys.authentication.accounts(),
    queryFn: async ({ signal }) => {
      return request<AuthenticationSessionAccountsResponse>(
        '/authentication/accounts',
        {
          signal,
        },
      )
    },
    refetchOnMount: (query) => query.state.isInvalidated,
  })
