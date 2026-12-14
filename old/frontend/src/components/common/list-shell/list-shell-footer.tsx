import React from 'react'

import { PageShellFooter } from '#/components/common/page-shell'
import { DataTablePagination } from '#/components/common/table'
import type { Merge } from '@lowcodejs/shared'

export type ListShellFooterProps = Merge<
  Omit<React.ComponentProps<typeof PageShellFooter>, 'children'>,
  Pick<
    React.ComponentProps<typeof DataTablePagination>,
    'meta' | 'page' | 'perPage' | 'onPageChange' | 'onPerPageChange'
  >
>

/** The fixed footer with the pagination. */
export function ListShellFooter({
  meta,
  page,
  perPage,
  onPageChange,
  onPerPageChange,
  ...props
}: ListShellFooterProps): React.JSX.Element | null {
  // An empty list has nothing to page: "Página 1" and the arrows under the
  // empty state were noise (`frontend.md` §10.1).
  if (meta.total === 0) return null

  return (
    <PageShellFooter
      data-slot="list-shell-footer"
      {...props}
    >
      <DataTablePagination
        meta={meta}
        page={page}
        perPage={perPage}
        onPageChange={onPageChange}
        onPerPageChange={onPerPageChange}
      />
    </PageShellFooter>
  )
}
