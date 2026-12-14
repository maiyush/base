import { useMutation } from '@tanstack/react-query'
import type { UseMutationResult } from '@tanstack/react-query'

import type { HTTPError } from '../http'
import { apiPath, request } from '../http'
import type { MutationProps } from './_shared'

// -------------------------------------------------------------------------
// use-error-log-resolve
// -------------------------------------------------------------------------

type ResolvePayload = {
  id: string
  resolved: boolean
}

/** The API returns the same pair it received. */
type ResolveResult = ResolvePayload

type UseErrorLogResolveProps = MutationProps<ResolveResult, ResolvePayload>

export function useErrorLogResolveMutation(
  options?: UseErrorLogResolveProps,
): UseMutationResult<ResolveResult, HTTPError, ResolvePayload> {
  return useMutation<ResolveResult, HTTPError, ResolvePayload>({
    ...options,
    mutationFn: async (payload: ResolvePayload) => {
      return request<ResolveResult>(
        apiPath`/error-logs/${payload.id}/resolve`,
        {
          method: 'PATCH',
          body: JSON.stringify({ resolved: payload.resolved }),
        },
      )
    },
  })
}
