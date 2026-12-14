import { TreeStructureIcon } from '@phosphor-icons/react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
import React from 'react'

import { ExportCsvButton } from '#/components/common/export-csv-button'
import {
  ListShell,
  ListShellActions,
  ListShellBody,
  ListShellDescription,
  ListShellFilterTrigger,
  ListShellFooter,
  ListShellHeader,
  ListShellHeading,
  ListShellTitle,
} from '#/components/common/list-shell'
import type { FilterField } from '#/components/common/list-shell/list-shell-context'
import { EmptyTrashDialog } from '#/components/common/permanent-delete-confirm-dialog'
import { TrashButton } from '#/components/common/trash-button'
import { Button, buttonVariants } from '#/components/ui/button'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { usePlaneAccess } from '#/hooks/use-plane-access'
import { useCsvExportMutation } from '#/integrations/tanstack-query/mutations/_shared'
import { useMenuEmptyTrashMutation } from '#/integrations/tanstack-query/mutations/menu'
import { menusQueryOptions } from '#/integrations/tanstack-query/queries/menu'
import { cn } from '#/lib/cn'
import { MetaDefault } from '#/lib/constant'
import { CSV_EXPORT_FEEDBACK } from '#/lib/csv-export'
import { detached } from '#/lib/detached'
import { FIELD_TYPE } from '#/lib/entity'
import { emptyTrashFeedback } from '#/lib/mutation-feedback'
import { m } from '#/paraglide/messages.js'

import { MenuReorderDialog } from './reorder-dialog'
import { TableMenus } from './table-menus'

const route = getRouteApi('/_private/menus/')

export function MenusTable(): React.JSX.Element {
  const search = route.useSearch()
  const navigate = route.useNavigate()

  // The same input as the loader (`loaderDeps`), not the raw `search`: the URL
  // drops `page=1` (stripSearchParams) and the loader uses `page ?? 1`, so the
  // two cache keys did not match and the list was fetched twice.
  const deps = route.useLoaderDeps()
  const { data } = useSuspenseQuery(menusQueryOptions(deps))

  // Empty-trash/hard-delete is MASTER-only (intentional gate). Export/CSV is open
  // to any privileged user (MASTER/ADMINISTRATOR through the group closure).
  const { master, privileged: canExportCsv } = usePlaneAccess()
  const isTrashView = search.trashed === true

  const exportCsv = useCsvExportMutation(
    '/menu/exports/csv',
    'menus.csv',
    CSV_EXPORT_FEEDBACK,
  )

  const emptyTrash = useMenuEmptyTrashMutation(
    emptyTrashFeedback('menu', queryKeys.menus.all),
  )

  const fieldFilters: Array<FilterField> = [
    {
      slug: 'search',
      name: m.common_name(),
      type: FIELD_TYPE.TEXT_SHORT,
      emptyFilter: false,
      multiple: false,
    },
  ]

  return (
    <ListShell
      fields={fieldFilters}
      search={search}
      data-testid="menus-page"
    >
      <ListShellHeader>
        <ListShellTitle>
          <ListShellHeading>{m.menus_table_menu_management()}</ListShellHeading>
          <ListShellDescription>
            {m.menus_table_manage_menu_navigation_items()}
          </ListShellDescription>
        </ListShellTitle>
        <ListShellActions
          more={
            <>
              <TrashButton />
              {canExportCsv && (
                <ExportCsvButton
                  testId="export-menus-csv-btn"
                  isPending={exportCsv.isPending}
                  onClick={() => exportCsv.mutate(search)}
                />
              )}
              {isTrashView && master && (
                <EmptyTrashDialog
                  title={m.menus_table_empty_menu_trash()}
                  testId="empty-trash-menus-dialog"
                  buttonTestId="empty-trash-menus-btn"
                  itemsCount={data.meta?.total ?? 0}
                  isPending={emptyTrash.isPending}
                  onConfirm={(close) => {
                    emptyTrash.mutate(undefined, { onSuccess: close })
                  }}
                >
                  {m.menus_table_action_irreversible_all_menus_trash()}
                </EmptyTrashDialog>
              )}
              {!isTrashView && (
                <MenuReorderDialog
                  render={
                    <Button
                      size="sm"
                      data-testid="reorder-menus-btn"
                      type="button"
                      variant="outline"
                    />
                  }
                >
                  <TreeStructureIcon data-icon="inline-start" />
                  <span>{m.menus_table_sort()}</span>
                </MenuReorderDialog>
              )}
            </>
          }
        >
          <ListShellFilterTrigger />
          {!isTrashView && (
            <Link
              to="/menus/new"
              className={cn(
                buttonVariants({
                  size: 'sm',
                  className: 'disabled:cursor-not-allowed',
                }),
              )}
              data-slot="button"
              data-testid="create-menu-btn"
            >
              <span>{m.menus_table_new_menu()}</span>
            </Link>
          )}
        </ListShellActions>
      </ListShellHeader>

      <ListShellBody>
        <TableMenus data={data.data} />
      </ListShellBody>

      <ListShellFooter
        meta={data.meta ?? MetaDefault}
        page={search.page}
        perPage={search.perPage}
        onPageChange={detached((page) =>
          navigate({ search: (prev) => ({ ...prev, page }) }),
        )}
        onPerPageChange={detached((perPage) =>
          navigate({ search: (prev) => ({ ...prev, perPage, page: 1 }) }),
        )}
      />
    </ListShell>
  )
}
