import {
  mutationOptions as defineMutationOptions,
  useMutation,
} from '@tanstack/react-query'
import type {
  UseMutationOptions,
  UseMutationResult,
} from '@tanstack/react-query'

import type { WorkspaceAiAccessCreateResponse } from '@lowcodejs/shared'

import type { HTTPError } from '../http'
import { apiPath, request } from '../http'

// -------------------------------------------------------------------------
// use-ai-access
// -------------------------------------------------------------------------

export type AiAccessCreatePayload = {
  slug: string
  label: string
  expiresInDays: number
}

/**
 * Generates the board agent credential.
 *
 * The response carries the secret **only once**. The caller is responsible for
 * handing it over right away: there is no route that returns it later, and it is not
 * forgetfulness; the database only keeps the hash.
 */
export function aiAccessCreateMutationOptions(): UseMutationOptions<
  WorkspaceAiAccessCreateResponse,
  HTTPError,
  AiAccessCreatePayload
> {
  return defineMutationOptions<
    WorkspaceAiAccessCreateResponse,
    HTTPError,
    AiAccessCreatePayload
  >({
    mutationFn: async function (payload: AiAccessCreatePayload) {
      const route = apiPath`/tables/${payload.slug}/ai-access`
      return request<WorkspaceAiAccessCreateResponse>(route, {
        method: 'POST',
        body: JSON.stringify({
          label: payload.label,
          expiresInDays: payload.expiresInDays,
        }),
      })
    },
    // The secret comes in the response, and the mutation without an observer stayed 5 min
    // in the MutationCache (the default `gcTime`), visible in devtools and in
    // `queryClient.getMutationCache()` after the modal closed. With 0 it leaves
    // as soon as nobody observes it anymore.
    gcTime: 0,
  })
}

export function useAiAccessCreateMutation(): UseMutationResult<
  WorkspaceAiAccessCreateResponse,
  HTTPError,
  AiAccessCreatePayload
> {
  return useMutation(aiAccessCreateMutationOptions())
}

export type AiAccessRevokePayload = { slug: string; _id: string }

export function useAiAccessRevokeMutation(): UseMutationResult<
  { _id: string; revokedAt: string },
  HTTPError,
  AiAccessRevokePayload
> {
  return useMutation<
    { _id: string; revokedAt: string },
    HTTPError,
    AiAccessRevokePayload
  >({
    mutationFn: async function (payload: AiAccessRevokePayload) {
      const route = apiPath`/tables/${payload.slug}/ai-access/${payload._id}`
      return request<{ _id: string; revokedAt: string }>(route, {
        method: 'DELETE',
      })
    },
  })
}
