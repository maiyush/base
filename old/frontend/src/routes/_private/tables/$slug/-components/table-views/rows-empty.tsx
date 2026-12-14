import { PlusIcon, TrashIcon } from '@phosphor-icons/react'
import { Link, getRouteApi } from '@tanstack/react-router'

import { DataTableEmpty } from '#/components/common/table'
import { buttonVariants } from '#/components/ui/button'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'

import { useLayoutViewRow } from '../../-use-layout-view-fields'

const route = getRouteApi('/_private/tables/$slug/')

/**
 * The empty state of the paginated views (list, gallery, card, mosaic): in the trash it says
 * the trash is empty; outside it it offers "+ Novo registro" to whoever can create.
 */
export function RowsEmpty(): React.JSX.Element {
  const search = route.useSearch()
  const { slug, canCreate } = useLayoutViewRow()

  if (search.trashed) {
    return (
      <DataTableEmpty
        icon={TrashIcon}
        title={m.views_rows_empty_trash_empty()}
        description={m.views_rows_empty_records_moved_trash_show_up()}
      />
    )
  }

  return (
    <DataTableEmpty
      title={m.views_rows_empty_no_record_found()}
      description={m.views_rows_empty_create_record_adjust_search_filters()}
    >
      {canCreate && (
        <Link
          to="/tables/$slug/row/new"
          params={{ slug }}
          className={cn(buttonVariants())}
          data-slot="button"
          data-testid="rows-empty-create-btn"
        >
          <PlusIcon data-icon="inline-start" />
          <span>{m.common_new_record()}</span>
        </Link>
      )}
    </DataTableEmpty>
  )
}
