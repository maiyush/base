import { keepPreviousData, queryOptions } from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { search } from '#/lib/list-search'
import type {
  AdministratorMenuPaginateQuery,
  AdministratorMenuShowResponse,
  Paginated,
} from '@lowcodejs/shared'

import { apiPath, request } from '../http'
import type { ReadOptions } from './_shared'

// ---------------------------------------------------------------------------
// /menu
// ---------------------------------------------------------------------------

export const menusQueryOptions = (
  params: AdministratorMenuPaginateQuery,
): ReadOptions<
  Paginated<AdministratorMenuShowResponse>,
  ReturnType<typeof queryKeys.menus.list>
> =>
  queryOptions({
    queryKey: queryKeys.menus.list(params),
    queryFn: async ({ signal }) => {
      return request<Paginated<AdministratorMenuShowResponse>>(
        '/menu/paginated'.concat(search(params)),
        { signal },
      )
    },
    placeholderData: keepPreviousData,
  })

export const menusAllQueryOptions = (): ReadOptions<
  Array<AdministratorMenuShowResponse>,
  readonly ['menus']
> =>
  queryOptions({
    queryKey: queryKeys.menus.all,
    queryFn: async ({ signal }) => {
      return request<Array<AdministratorMenuShowResponse>>('/menu', { signal })
    },
  })

export const menuQueryOptions = (
  menuId: string,
): ReadOptions<
  AdministratorMenuShowResponse,
  ReturnType<typeof queryKeys.menus.detail>
> =>
  queryOptions({
    queryKey: queryKeys.menus.detail(menuId),
    queryFn: async ({ signal }) => {
      return request<AdministratorMenuShowResponse>(apiPath`/menu/${menuId}`, {
        signal,
      })
    },
    enabled: Boolean(menuId),
  })

// ---------------------------------------------------------------------------
// /pages
// ---------------------------------------------------------------------------

export const pageQueryOptions = (
  slug: string,
): ReadOptions<
  AdministratorMenuShowResponse,
  ReturnType<typeof queryKeys.pages.detail>
> =>
  queryOptions({
    queryKey: queryKeys.pages.detail(slug),
    queryFn: async ({ signal }) => {
      return request<AdministratorMenuShowResponse>(apiPath`/pages/${slug}`, {
        signal,
      })
    },
    enabled: Boolean(slug),
  })
