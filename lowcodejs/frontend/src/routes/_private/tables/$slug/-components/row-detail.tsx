import {
  Link,
  Navigate,
  getRouteApi,
  useLocation,
} from '@tanstack/react-router'
import type React from 'react'

import {
  PageHeader,
  PageHeaderBack,
  PageHeaderTitle,
  PageShell,
  PageShellHeader,
} from '#/components/common/page-shell'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbSeparator,
} from '#/components/ui/breadcrumb'
import { useSession } from '#/hooks/use-session'
import { copyText, rowShareUrl } from '#/lib/share'
import { rowTitle } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceRowShowResponse } from '@lowcodejs/shared'

import { RowDetailView } from './row-detail-view'
import { existingRowGate, useExistingRow, useRowListBack } from './row-gate'

const route = getRouteApi('/_private/tables/$slug/row/$rowId/')

/**
 * Opened without asking for read mode, a draft of its own creator goes straight to
 * edit, to continue filling it; the others stay on the detail. A trashed
 * record is read only: restoring comes before editing.
 */
function opensInEdit(
  row: WorkspaceRowShowResponse,
  userId: string | undefined,
): boolean {
  if (row.trashedAt != null) return false
  return (
    row.status === 'draft' && Boolean(userId) && row.creator?._id === userId
  )
}

export function RowDetail(): React.JSX.Element {
  const { slug, rowId } = route.useParams()
  const user = useSession().user
  const isAuthenticated = Boolean(user)
  const href = useLocation({ select: (location) => location.href })
  // Whoever leaves the edit (or the old `?mode=view`) asks for read mode: without it the
  // creator own draft would reopen the form.
  const rowView = useLocation({
    select: (location) => Boolean(location.state.rowView),
  })
  const onBack = useRowListBack(slug)
  const { table, row } = useExistingRow(slug, rowId)

  const handleShare = (): void => {
    // The workspace goes in the URL (`/w/<workspace>/...`): whoever opens the link outside it
    // -- another member, anonymous, the preview crawler -- does not have the cookie, and
    // without the header the API answers `TABLE_NOT_FOUND`. Without an active workspace
    // (installation plan) the prefix does not exist.
    // With a friendly slug (rowSlugFieldId configured), copies the clean URL
    // /tables/<slug>/<sharedRowSlug>; otherwise falls back to the _id one.
    const url = rowShareUrl(slug, {
      _id: rowId,
      sharedRowSlug: row.data?.sharedRowSlug,
    })

    void copyText(url, {
      title: m.rows_detail_link_copied(),
      description: m.rows_detail_link_copied_description(),
    })
  }

  const gate = existingRowGate({ table, row, isAuthenticated, href })
  if (gate.kind === 'fallback') return gate.fallback

  if (!rowView && opensInEdit(gate.row, user?._id)) {
    return (
      <Navigate
        to="/tables/$slug/row/$rowId/edit"
        params={{ slug, rowId }}
        replace
      />
    )
  }

  let backHandler: (() => void) | undefined
  if (isAuthenticated) {
    backHandler = (): void => {
      void onBack()
    }
  }

  // The table title field, the same as the route `<title>`; without a value, the
  // previous generic label.
  const title = rowTitle(gate.table, gate.row) ?? m.rows_detail_title_fallback()

  return (
    <PageShell data-testid="row-detail-page">
      <PageShellHeader borderBottom={false}>
        <PageHeader>
          <PageHeaderBack onClick={backHandler} />
          {/* Breadcrumb in read mode only: in edit mode Voltar goes through the
              unsaved changes guard, and a link here would skip that guard. */}
          <Breadcrumb className="min-w-0">
            <BreadcrumbList className="flex-nowrap">
              <BreadcrumbItem className="shrink-0">
                <BreadcrumbLink
                  render={
                    <Link
                      to="/tables/$slug"
                      params={{ slug }}
                    />
                  }
                >
                  {gate.table.name}
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem className="min-w-0">
                <PageHeaderTitle
                  aria-current="page"
                  className="truncate text-foreground"
                >
                  {title}
                </PageHeaderTitle>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        </PageHeader>
      </PageShellHeader>

      <RowDetailView
        table={gate.table}
        data={gate.row}
        onBack={onBack}
        onShare={handleShare}
      />
    </PageShell>
  )
}
