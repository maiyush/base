import { noop, useQueryClient } from '@tanstack/react-query'
import { getRouteApi, useRouter } from '@tanstack/react-router'
import React from 'react'

import { BulkTrashActions } from '#/components/common/bulk-archive'
import { ListShellColumnToggle } from '#/components/common/list-shell'
import {
  PermanentDeleteDescription,
  PermanentDeleteHeader,
  PermanentDeleteTitle,
} from '#/components/common/permanent-delete-confirm-dialog'
import { DataTable } from '#/components/common/table'
import {
  TrashConfirmsDelete,
  trashColumnPinning,
  useTrashTargets,
} from '#/components/common/trash-confirms'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useDataTable } from '#/hooks/use-data-table'
import { usePlaneAccess } from '#/hooks/use-plane-access'
import {
  useMenuBulkDeleteMutation,
  useMenuBulkRestoreMutation,
  useMenuBulkTrashMutation,
} from '#/integrations/tanstack-query/mutations/menu'
import { menuQueryOptions } from '#/integrations/tanstack-query/queries/menu'
import { sortMenuDataByHierarchy } from '#/lib/menu/menu'
import { bulkTrashFeedback, singleTrashFeedback } from '#/lib/mutation-feedback'
import { m } from '#/paraglide/messages.js'
import type { AdministratorMenuShowResponse } from '@lowcodejs/shared'

import { buildColumns } from './menu-columns'
import { buildMenuPositionLabels } from './menu-sort'

const route = getRouteApi('/_private/menus/')

type TableMenusProps = {
  readonly data: Array<AdministratorMenuShowResponse>
}

export function TableMenus({ data }: TableMenusProps): React.JSX.Element {
  const router = useRouter()
  const queryClient = useQueryClient()
  const search = route.useSearch()

  // Hard-delete is MASTER-only; trash/restore is open to privileged users. Both
  // resolved through the group closure (not only the main group).
  const { master, privileged: canTrash } = usePlaneAccess()
  const isTrashView = search.trashed === true

  // Menu has no per-row trash (only bulk): of the three targets, only the
  // permanent delete one.
  const targets = useTrashTargets<AdministratorMenuShowResponse>()

  const shouldUseHierarchyOrder =
    !search['order-name'] &&
    !search['order-slug'] &&
    !search['order-type'] &&
    !search['order-owner'] &&
    !search['order-created-at']
  // The string index of the search type returns the wide value; the order
  // column only accepts the two directions.
  let positionDirection: 'asc' | 'desc' = 'asc'
  if (search['order-position'] === 'desc') positionDirection = 'desc'

  function computeTableData(): Array<AdministratorMenuShowResponse> {
    if (!shouldUseHierarchyOrder) return data
    return sortMenuDataByHierarchy(data, positionDirection)
  }
  const tableData = computeTableData()

  const positionLabels = buildMenuPositionLabels(tableData, positionDirection)

  const feedback = bulkTrashFeedback('menu', queryKeys.menus.all)
  const singleDelete = useMenuBulkDeleteMutation(
    singleTrashFeedback('menu', queryKeys.menus.all).remove(),
  )
  const bulkTrash = useMenuBulkTrashMutation(feedback.trash)
  const bulkRestore = useMenuBulkRestoreMutation(feedback.restore)
  const bulkDelete = useMenuBulkDeleteMutation(feedback.remove)

  const columns = buildColumns({
    canTrash,
    isMaster: master,
    getPositionLabel: (menu) =>
      positionLabels.get(menu._id) ?? String(menu.order ?? 0),
    onPermanentDelete: targets.remove.request,
  })

  const table = useDataTable({
    data: tableData,
    columns,
    getRowId: (row) => row._id,
    enableRowSelection: canTrash,
    persistKey: 'admin:menus',
    // The menu actions column is called `actions` and is always visible.
    initialColumnPinning: {
      start: trashColumnPinning(canTrash).start,
      end: ['actions'],
    },
  })

  return (
    <>
      <ListShellColumnToggle table={table} />
      <DataTable
        data-testid="menus-table"
        table={table}
        onRowClick={(menu) => {
          void router.navigate({
            to: '/menus/$menuId',
            params: { menuId: menu._id },
          })
        }}
        onRowIntent={(menu) => {
          void queryClient
            .query({
              ...menuQueryOptions(menu._id),
              staleTime: 'static',
            })
            .catch(noop)
        }}
        emptyMessage={m.menus_table_menus_no_menu_item_found_create()}
      />

      <BulkTrashActions
        table={table}
        isTrashView={isTrashView}
        canDelete={master}
        noun="menus"
        testIdNoun="menus"
        trash={bulkTrash}
        restore={bulkRestore}
        remove={bulkDelete}
      />

      <TrashConfirmsDelete
        target={targets.remove}
        isPending={singleDelete.isPending}
        onConfirm={(menu, close) => {
          singleDelete.mutate({ ids: [menu._id] }, { onSuccess: close })
        }}
        testId="delete-menu-dialog"
      >
        {(menu) => (
          <PermanentDeleteHeader>
            <PermanentDeleteTitle>
              {m.menus_table_menus_delete_menu_permanently({ name: menu.name })}
            </PermanentDeleteTitle>
            <PermanentDeleteDescription>
              {m.menus_table_menus_action_irreversible_menu_permanently_deleted()}
            </PermanentDeleteDescription>
          </PermanentDeleteHeader>
        )}
      </TrashConfirmsDelete>
    </>
  )
}
