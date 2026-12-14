import { queryOptions } from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import type { UserRef, UserStatus } from '@lowcodejs/shared'

import { apiPath, request } from '../../http'
import type { ReadOptions } from '../_shared'

// ---------------------------------------------------------------------------
// /e/apps/passwords: the response shape
// ---------------------------------------------------------------------------

export type PasswordChannel = {
  _id: string
  name: string
  description: string | null
  private: boolean
  owner: UserRef | string
  members: Array<UserRef | string>
  entriesCount: number
  createdAt: string
  updatedAt: string
}

export type PasswordEntry = {
  _id: string
  channel: string
  title: string
  username: string | null
  url: string | null
  secret: string
  notes: string | null
  author: UserRef | string
  createdAt: string
  updatedAt: string
}

/** The vault listing entry: without the `secret`, which leaves through its read. */
export type PasswordEntrySummary = Omit<PasswordEntry, 'secret'>

// ---------------------------------------------------------------------------
// /e/apps/passwords
// ---------------------------------------------------------------------------

export const passwordChannelsQueryOptions = (): ReadOptions<
  Array<PasswordChannel>,
  ReturnType<typeof queryKeys.passwords.channels>
> =>
  queryOptions({
    queryKey: queryKeys.passwords.channels(),
    queryFn: async ({ signal }) =>
      request<Array<PasswordChannel>>('/e/apps/passwords/channels', { signal }),
  })

/**
 * The entries of a vault channel, **without the secret**: the listing returned
 * every password at once while the screen shows one at a time. The secret
 * comes from `passwordEntryQueryOptions`.
 */
export const passwordEntriesQueryOptions = (
  channelId: string,
): ReadOptions<
  Array<PasswordEntrySummary>,
  ReturnType<typeof queryKeys.passwords.entries>
> =>
  queryOptions({
    queryKey: queryKeys.passwords.entries(channelId),
    queryFn: async ({ signal }) =>
      request<Array<PasswordEntrySummary>>(
        apiPath`/e/apps/passwords/channels/${channelId}/entries`,
        { signal },
      ),
    enabled: Boolean(channelId),
  })

/**
 * One entry with the secret in plain text, read on the reveal, copy or edit
 * click. `gcTime: 0` and `staleTime: 0`: the password does not stay in the
 * `QueryClient` after use, reachable by any page code, devtools included.
 */
export const passwordEntryQueryOptions = (
  channelId: string,
  entryId: string,
): ReadOptions<PasswordEntry, ReturnType<typeof queryKeys.passwords.entry>> =>
  queryOptions({
    queryKey: queryKeys.passwords.entry(channelId, entryId),
    queryFn: async ({ signal }) =>
      request<PasswordEntry>(
        apiPath`/e/apps/passwords/channels/${channelId}/entries/${entryId}`,
        { signal },
      ),
    gcTime: 0,
    staleTime: 0,
  })

// ---------------------------------------------------------------------------
// /e/apps/dashboard e /tools/generate-test-data
// ---------------------------------------------------------------------------

export type DashboardStats = {
  totals: {
    tables: number
    users: number
    records: number
    activeUsers: number
  }
  tablesPerMonth: Array<{ month: string; tables: number }>
  usersByStatus: Array<{ status: UserStatus; value: number; fill: string }>
  recentActivity: Array<{
    id: string
    type: 'table_created' | 'user_created'
    description: string
    time: string
  }>
}

export const dashboardStatsQueryOptions = (): ReadOptions<
  DashboardStats,
  ReturnType<typeof queryKeys.dashboard.stats>
> =>
  queryOptions({
    queryKey: queryKeys.dashboard.stats(),
    queryFn: async ({ signal }) =>
      request<DashboardStats>('/e/apps/dashboard/stats', { signal }),
  })
