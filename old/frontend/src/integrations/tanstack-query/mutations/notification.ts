import { useMutation } from '@tanstack/react-query'
import type { UseMutationResult } from '@tanstack/react-query'

import type { AccountNotificationShowResponse } from '@lowcodejs/shared'

import type { HTTPError } from '../http'
import { request } from '../http'
import { useIdRouteMutation } from './_shared'
import type { IdPayload, MutationProps } from './_shared'

// -------------------------------------------------------------------------
// use-notification-delete
// -------------------------------------------------------------------------

type UseNotificationDeleteResponse = { ok: true }

export function useNotificationDeleteMutation(
  options?: MutationProps<UseNotificationDeleteResponse, IdPayload>,
): UseMutationResult<UseNotificationDeleteResponse, HTTPError, IdPayload> {
  return useIdRouteMutation('/notifications', 'DELETE', '', options)
}

// -------------------------------------------------------------------------
// use-notification-mark-all-as-read
// -------------------------------------------------------------------------

type UseNotificationMarkAllAsReadResponse = { updated: number }

type UseNotificationMarkAllAsReadProps = MutationProps<
  UseNotificationMarkAllAsReadResponse,
  void
>

export function useNotificationMarkAllAsReadMutation(
  options?: UseNotificationMarkAllAsReadProps,
): UseMutationResult<UseNotificationMarkAllAsReadResponse, HTTPError, void> {
  return useMutation<UseNotificationMarkAllAsReadResponse, HTTPError, void>({
    ...options,
    mutationFn: async function () {
      const response = await request<UseNotificationMarkAllAsReadResponse>(
        '/notifications/read-all',
        {
          method: 'PATCH',
        },
      )
      return response
    },
  })
}

// -------------------------------------------------------------------------
// use-notification-mark-as-read
// -------------------------------------------------------------------------

export function useNotificationMarkAsReadMutation(
  options?: MutationProps<AccountNotificationShowResponse, IdPayload>,
): UseMutationResult<AccountNotificationShowResponse, HTTPError, IdPayload> {
  return useIdRouteMutation('/notifications', 'PATCH', '/read', options)
}
