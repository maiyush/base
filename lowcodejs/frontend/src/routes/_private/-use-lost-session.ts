import { useQueryClient } from '@tanstack/react-query'
import React from 'react'

import {
  HTTPError,
  HTTPErrorCode,
  HTTPStatus,
  leaveLostSession,
} from '#/integrations/tanstack-query/http'

/**
 * A backend 401 that means a lost session. Any other error is not one, and
 * neither is `INVALID_CREDENTIALS`: a wrong password (the profile's current
 * password) with the session alive, which the form shows on the field.
 */
export function isUnauthorized(error: unknown): boolean {
  const apiError = HTTPError.from(error)
  return (
    apiError?.status === HTTPStatus.UNAUTHORIZED &&
    apiError.code !== HTTPErrorCode.INVALID_CREDENTIALS
  )
}

/**
 * Session expired mid-use (`_standards/frontend.md` §3.2): the layout `beforeLoad`
 * only sees the 401 on entry. After it, the 401 that gets past the `request()`
 * refresh (the renewed retry that still returns 401, or a 401 that is not
 * `AUTHENTICATION_REQUIRED`) reached the screen as a toast or "Algo deu errado".
 *
 * Here the layout subscribes to the `QueryCache` and the `MutationCache` and sends every 401 to
 * sign-in with the current screen as `?redirect=`, through the same transport `leaveLostSession`:
 * one redirect per document, through `location.assign`, which discards the
 * in-memory state of the dead session. Only with a session: the anonymous user of the public
 * table gets 401 as a normal state.
 */
export function useLostSessionRedirect(isAuthenticated: boolean): void {
  const queryClient = useQueryClient()

  React.useEffect((): (() => void) | undefined => {
    if (!isAuthenticated) return undefined

    function leaveOnUnauthorized(error: unknown): void {
      if (isUnauthorized(error)) leaveLostSession(error)
    }

    const unsubscribeQueries = queryClient
      .getQueryCache()
      .subscribe((event) => {
        if (event.type !== 'updated') return
        if (event.action.type !== 'error') return
        leaveOnUnauthorized(event.action.error)
      })
    const unsubscribeMutations = queryClient
      .getMutationCache()
      .subscribe((event) => {
        if (event.type !== 'updated') return
        if (event.action.type !== 'error') return
        leaveOnUnauthorized(event.action.error)
      })

    return (): void => {
      unsubscribeQueries()
      unsubscribeMutations()
    }
  }, [isAuthenticated, queryClient])
}
