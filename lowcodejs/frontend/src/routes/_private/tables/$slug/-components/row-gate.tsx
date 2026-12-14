import type { UseQueryResult } from '@tanstack/react-query'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useRouter } from '@tanstack/react-router'
import React from 'react'

import { NotFoundPage } from '#/components/common/not-found-page'
import { LoadError, RestrictedEmpty } from '#/components/common/route-status'
import { HTTPError, HTTPStatus } from '#/integrations/tanstack-query/http'
import { rowQueryOptions } from '#/integrations/tanstack-query/queries/row'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { listHref } from '#/lib/list-search'
import { signInSearch } from '#/lib/public-table-route'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { RowDetailSkeleton } from './row-detail-skeleton'

/**
 * The header Voltar goes through the form guard (draft to discard,
 * unsaved change) when it is mounted; without a form, it just goes back.
 */
export function guardedBack(
  guardRef: React.RefObject<(() => void) | null>,
  fallback: () => void,
): void {
  const guard = guardRef.current
  if (guard) {
    guard()
    return
  }
  fallback()
}

/**
 * Goes back to the page and filters the record was opened from. Returns the
 * navigation: whoever deletes the record waits to leave the screen before touching the
 * cache (ROW-08).
 */
export function useRowListBack(slug: string): () => Promise<void> {
  const router = useRouter()
  return () => router.navigate({ href: listHref(slug), replace: true })
}

/**
 * Takes the visitor to sign-in, once.
 *
 * It was a `<Navigate search={signInSearch(...)} />`: TanStack `Navigate`
 * navigates again whenever the props identity changes, and `search` was born a
 * new object on every render. Each navigation re-rendered the record screen
 * (the query error stays cached) and fired another: the tab froze on
 * "Carregando..." (AUTH-11, FE-031).
 */
function SignInRedirect({ back }: { readonly back: string }): null {
  const navigate = useNavigate()
  const doneRef = React.useRef(false)

  React.useEffect(() => {
    if (doneRef.current) return
    doneRef.current = true
    void navigate({ to: '/', search: signInSearch(back), replace: true })
  }, [back, navigate])

  return null
}

export type ExistingRowRead = {
  readonly table: UseQueryResult<WorkspaceTableShowResponse>
  readonly row: UseQueryResult<WorkspaceRowShowResponse>
}

/** The table and the record that the detail and the edit of a record read. */
export function useExistingRow(slug: string, rowId: string): ExistingRowRead {
  const table = useQuery(tableQueryOptions(slug))
  const row = useQuery(rowQueryOptions(slug, rowId))
  return { table, row }
}

type ExistingRowGateInput = ExistingRowRead & {
  readonly isAuthenticated: boolean
  /** Where the sign in comes back to. */
  readonly href: string
}

/**
 * What the detail and the edit of a record show before their content: the
 * loading, the record that does not exist, the visitor sent to sign in, the
 * access denied and the load error. With none of them, the table and the
 * record.
 */
export function existingRowGate({
  table,
  row,
  isAuthenticated,
  href,
}: ExistingRowGateInput):
  | { readonly kind: 'fallback'; readonly fallback: React.JSX.Element }
  | {
      readonly kind: 'ready'
      readonly table: WorkspaceTableShowResponse
      readonly row: WorkspaceRowShowResponse
    } {
  if (table.status === 'pending' || row.status === 'pending') {
    return { kind: 'fallback', fallback: <RowDetailSkeleton /> }
  }

  if (table.status === 'error' || row.status === 'error') {
    const apiError = HTTPError.from(table.error ?? row.error)
    const code = apiError?.code
    const httpStatus = apiError?.status

    const isAccessDenied =
      code === 'TABLE_PRIVATE' ||
      code === 'FORM_VIEW_RESTRICTED' ||
      httpStatus === HTTPStatus.FORBIDDEN ||
      httpStatus === HTTPStatus.UNAUTHORIZED

    // A record (or table) that does not exist: retrying repeats the same 404.
    if (httpStatus === HTTPStatus.NOT_FOUND) {
      return { kind: 'fallback', fallback: <NotFoundPage /> }
    }

    // A visitor on a record that is not public (shared link): sign-in,
    // which comes back here afterwards, not an "Acesso negado" with a button (FE-031).
    if (
      !isAuthenticated &&
      httpStatus === HTTPStatus.UNAUTHORIZED &&
      code !== 'FORM_VIEW_RESTRICTED'
    ) {
      return { kind: 'fallback', fallback: <SignInRedirect back={href} /> }
    }

    if (isAccessDenied) {
      let message: string = m.rows_gate_no_permission()
      // The backend answers 401 to the visitor on a table that is not public;
      // `TABLE_PRIVATE` is not emitted by it.
      if (code === 'TABLE_PRIVATE' || httpStatus === HTTPStatus.UNAUTHORIZED) {
        message = m.tables_gate_private()
      }
      if (code === 'FORM_VIEW_RESTRICTED') {
        message = m.tables_gate_form_owner_only()
      }

      return {
        kind: 'fallback',
        fallback: (
          <RestrictedEmpty
            title={m.common_access_denied()}
            description={message}
            isAuthenticated={isAuthenticated}
          />
        ),
      }
    }

    return {
      kind: 'fallback',
      fallback: (
        <LoadError
          message={m.rows_row_gate_there_error_fetching_record_data()}
          refetch={(): void => {
            void table.refetch()
            void row.refetch()
          }}
        />
      ),
    }
  }

  return { kind: 'ready', table: table.data, row: row.data }
}
