import {
  Navigate,
  getRouteApi,
  useLocation,
  useNavigate,
} from '@tanstack/react-router'
import React from 'react'

import {
  PageHeader,
  PageHeaderBack,
  PageHeaderTitle,
  PageShell,
  PageShellHeader,
} from '#/components/common/page-shell'
import { useSession } from '#/hooks/use-session'
import { m } from '#/paraglide/messages.js'

import { AutoSaveRowForm } from './row-auto-save-form'
import { existingRowGate, guardedBack, useExistingRow } from './row-gate'

const route = getRouteApi('/_private/tables/$slug/row/$rowId/edit')

export function RowFormEdit(): React.JSX.Element {
  const { slug, rowId } = route.useParams()
  const isAuthenticated = Boolean(useSession().user)
  const href = useLocation({ select: (location) => location.href })
  const navigate = useNavigate()
  const { table, row } = useExistingRow(slug, rowId)

  const backGuardRef = React.useRef<(() => void) | null>(null)

  // Returns the navigation: the form only invalidates the record after it (see
  // `leaveRowForm`).
  const goToView = (): Promise<void> => {
    return navigate({
      to: '/tables/$slug/row/$rowId',
      params: { slug, rowId },
      // Read mode requested: leaving the edit goes to the detail even if the record
      // is still a draft (without it the detail would reopen the edit).
      state: { rowView: true },
      replace: true,
    })
  }

  const handleEditBack = (): void =>
    guardedBack(backGuardRef, () => void goToView())

  const gate = existingRowGate({ table, row, isAuthenticated, href })
  if (gate.kind === 'fallback') return gate.fallback

  // A trashed record is read only: restoring comes before editing.
  if (gate.row.trashedAt != null) {
    return (
      <Navigate
        to="/tables/$slug/row/$rowId"
        params={{ slug, rowId }}
        replace
      />
    )
  }

  return (
    <PageShell data-testid="row-detail-page">
      <PageShellHeader borderBottom={false}>
        <PageHeader>
          <PageHeaderBack onClick={handleEditBack} />
          <PageHeaderTitle>
            {m.rows_row_form_edit_edit_record()}
          </PageHeaderTitle>
        </PageHeader>
      </PageShellHeader>

      {/* key by _id: ensures the form remounts with the record defaultValues
          (react-hook-form only applies defaultValues on mount). */}
      <AutoSaveRowForm
        key={gate.row._id}
        table={gate.table}
        rowId={rowId}
        existingRow={gate.row}
        onBack={goToView}
        backGuardRef={backGuardRef}
      />
    </PageShell>
  )
}
