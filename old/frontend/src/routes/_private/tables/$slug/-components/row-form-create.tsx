import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import React from 'react'

import {
  PageHeader,
  PageHeaderBack,
  PageHeaderTitle,
  PageShell,
  PageShellHeader,
} from '#/components/common/page-shell'
import { LoadError, RestrictedEmpty } from '#/components/common/route-status'
import { Spinner } from '#/components/ui/spinner'
import { useSession } from '#/hooks/use-session'
import { HTTPError, HTTPStatus } from '#/integrations/tanstack-query/http'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { detached } from '#/lib/detached'
import { m } from '#/paraglide/messages.js'

import { AutoSaveRowForm } from './row-auto-save-form'
import { guardedBack, useRowListBack } from './row-gate'

const route = getRouteApi('/_private/tables/$slug/row/new')

export function RowFormCreate(): React.JSX.Element {
  const { slug } = route.useParams()
  const { category: initialCategory } = route.useSearch()
  const onBack = useRowListBack(slug)
  const table = useQuery(tableQueryOptions(slug))
  const isAuthenticated = Boolean(useSession().user)

  const isLoading = !table.data && table.status === 'pending'
  const errorStatus = HTTPError.from(table.error)?.status ?? 0
  const isFormDenied =
    errorStatus === HTTPStatus.UNAUTHORIZED ||
    errorStatus === HTTPStatus.FORBIDDEN

  const backGuardRef = React.useRef<(() => void) | null>(null)
  const handleHeaderBack = (): void =>
    guardedBack(backGuardRef, () => void onBack())

  return (
    <PageShell data-testid="create-row-page">
      <PageShellHeader borderBottom={false}>
        <PageHeader>
          <PageHeaderBack onClick={handleHeaderBack} />
          <PageHeaderTitle>{m.common_new_record()}</PageHeaderTitle>
        </PageHeader>
      </PageShellHeader>

      {isLoading && (
        <div className="flex-1 flex items-center justify-center">
          <Spinner />
        </div>
      )}

      {!isLoading && table.status === 'error' && isFormDenied && (
        // The visitor does not read `GET /tables/:slug` when only CREATE_ROW is
        // public (survey form): "Tentar novamente" repeated the same
        // 401. Without the table structure there is no form to build.
        <RestrictedEmpty
          title={m.rows_row_form_create_form_unavailable()}
          description={m.rows_row_form_create_sign_account_fill_form()}
          isAuthenticated={isAuthenticated}
        />
      )}

      {!isLoading && table.status === 'error' && !isFormDenied && (
        <LoadError
          refetch={detached(table.refetch)}
          message={m.rows_row_form_create_error_loading_table_data()}
        />
      )}

      {!isLoading && table.status === 'success' && (
        <AutoSaveRowForm
          table={table.data}
          initialCategory={initialCategory}
          onBack={onBack}
          backGuardRef={backGuardRef}
        />
      )}
    </PageShell>
  )
}
