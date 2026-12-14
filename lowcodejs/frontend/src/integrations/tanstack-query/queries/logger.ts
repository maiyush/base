import { keepPreviousData, queryOptions } from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { search } from '#/lib/list-search'
import type {
  AdministratorAuditLogPaginateQuery,
  AdministratorAuditLogShowResponse,
  AdministratorAuditLogStatsQuery,
  AdministratorAuditLogStatsResponse,
  AdministratorErrorLogPaginateQuery,
  AdministratorErrorLogShowResponse,
  AdministratorErrorLogStatsQuery,
  AdministratorErrorLogStatsResponse,
  Paginated,
} from '@lowcodejs/shared'

import { apiPath, request } from '../http'
import type { ReadOptions } from './_shared'

// ---------------------------------------------------------------------------
// /loggers
// ---------------------------------------------------------------------------

export const logsQueryOptions = (
  params: AdministratorAuditLogPaginateQuery,
): ReadOptions<
  Paginated<AdministratorAuditLogShowResponse>,
  ReturnType<typeof queryKeys.loggers.list>
> =>
  queryOptions({
    queryKey: queryKeys.loggers.list(params),
    queryFn: async ({ signal }) => {
      return request<Paginated<AdministratorAuditLogShowResponse>>(
        '/logs/paginated'.concat(search(params)),
        { signal },
      )
    },
    placeholderData: keepPreviousData,
    // The default `staleTime`, like `/error-logs`: with zero plus `refetchOnMount:
    // 'always'`, the mount fetched again what the route loader had just fetched (LOG-01,
    // two GETs of the same page). A visit after the window still refetches on mount.
  })

/**
 * The History cards: total, today and per action over **the whole** filter
 * result, not over the open page.
 */
export const logStatsQueryOptions = (
  params: AdministratorAuditLogStatsQuery,
): ReadOptions<
  AdministratorAuditLogStatsResponse,
  ReturnType<typeof queryKeys.loggers.stats>
> =>
  queryOptions({
    queryKey: queryKeys.loggers.stats(params),
    queryFn: async ({ signal }) => {
      return request<AdministratorAuditLogStatsResponse>(
        '/logs/stats'.concat(search(params)),
        {
          signal,
        },
      )
    },
    placeholderData: keepPreviousData,
    // Same pace as the list: the cards summarize what it shows.
    staleTime: 0,
    refetchOnMount: 'always',
  })

export const logQueryOptions = (
  logId: string,
): ReadOptions<
  AdministratorAuditLogShowResponse,
  ReturnType<typeof queryKeys.loggers.detail>
> =>
  queryOptions({
    queryKey: queryKeys.loggers.detail(logId),
    queryFn: async ({ signal }) => {
      return request<AdministratorAuditLogShowResponse>(
        apiPath`/logs/${logId}`,
        {
          signal,
        },
      )
    },
    enabled: Boolean(logId),
  })

// ---------------------------------------------------------------------------
// /error-logs
// ---------------------------------------------------------------------------

export const errorLogsQueryOptions = (
  params: AdministratorErrorLogPaginateQuery,
): ReadOptions<
  Paginated<AdministratorErrorLogShowResponse>,
  ReturnType<typeof queryKeys.errorLogs.list>
> =>
  queryOptions({
    queryKey: queryKeys.errorLogs.list(params),
    queryFn: async ({ signal }) => {
      return request<Paginated<AdministratorErrorLogShowResponse>>(
        '/error-logs/paginated'.concat(search(params)),
        { signal },
      )
    },
    placeholderData: keepPreviousData,
  })

/**
 * The Error history cards: total, today, server and client over **the whole**
 * filter result, not over the open page.
 */
export const errorLogStatsQueryOptions = (
  params: AdministratorErrorLogStatsQuery,
): ReadOptions<
  AdministratorErrorLogStatsResponse,
  ReturnType<typeof queryKeys.errorLogs.stats>
> =>
  queryOptions({
    queryKey: queryKeys.errorLogs.stats(params),
    queryFn: async ({ signal }) => {
      return request<AdministratorErrorLogStatsResponse>(
        '/error-logs/stats'.concat(search(params)),
        { signal },
      )
    },
    placeholderData: keepPreviousData,
    // Same pace as the list: the cards summarize what it shows.
    staleTime: 0,
    refetchOnMount: 'always',
  })

export const errorLogQueryOptions = (
  errorLogId: string,
): ReadOptions<
  AdministratorErrorLogShowResponse,
  ReturnType<typeof queryKeys.errorLogs.detail>
> =>
  queryOptions({
    queryKey: queryKeys.errorLogs.detail(errorLogId),
    queryFn: async ({ signal }) => {
      return request<AdministratorErrorLogShowResponse>(
        apiPath`/error-logs/${errorLogId}`,
        { signal },
      )
    },
    enabled: Boolean(errorLogId),
  })
