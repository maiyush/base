import { queryOptions } from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import type { AdministratorExtensionShowResponse } from '@lowcodejs/shared'

import { request } from '../http'
import type { ReadOptions } from './_shared'

// ---------------------------------------------------------------------------
// /extensions
// ---------------------------------------------------------------------------

export const extensionsQueryOptions = (): ReadOptions<
  Array<AdministratorExtensionShowResponse>,
  ReturnType<typeof queryKeys.extensions.lists>
> =>
  queryOptions({
    queryKey: queryKeys.extensions.lists(),
    queryFn: async ({ signal }) => {
      return request<Array<AdministratorExtensionShowResponse>>('/extensions', {
        signal,
      })
    },
  })

/** The extension without the manifest snapshot, which only the workshop needs. */
export type ActiveExtension = Omit<
  AdministratorExtensionShowResponse,
  'manifestSnapshot'
>

// ---------------------------------------------------------------------------
// /extensions/active
// ---------------------------------------------------------------------------

export const activeExtensionsQueryOptions = (): ReadOptions<
  Array<ActiveExtension>,
  ReturnType<typeof queryKeys.extensions.active>
> =>
  queryOptions({
    queryKey: queryKeys.extensions.active(),
    queryFn: async ({ signal }) =>
      request<Array<ActiveExtension>>('/extensions/active', { signal }),
    refetchOnMount: (query) => query.state.isInvalidated,
  })
