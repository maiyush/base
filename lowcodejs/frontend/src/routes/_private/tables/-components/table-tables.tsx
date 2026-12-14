import { noop, useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import type { ColumnDef } from '@tanstack/react-table'
import React from 'react'
import { toast } from 'sonner'

import {
  BulkActionBar,
  BulkActionBarDelete,
  BulkActionBarRestore,
  BulkActionBarTrash,
} from '#/components/common/bulk-archive'
import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogTitle,
} from '#/components/common/confirm-dialog'
import { ListShellColumnToggle } from '#/components/common/list-shell'
import {
  PermanentDeleteCancel,
  PermanentDeleteChallenge,
  PermanentDeleteConfirm,
  PermanentDeleteConfirmDialog,
  PermanentDeleteDescription,
  PermanentDeleteFooter,
  PermanentDeleteHeader,
  PermanentDeleteTitle,
  PermanentDeleteWarning,
} from '#/components/common/permanent-delete-confirm-dialog'
import { DataTable, selectColumn } from '#/components/common/table'
import { useDataTable } from '#/hooks/use-data-table'
import { usePermission } from '#/hooks/use-table-permission'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useTableBulkDeleteMutation,
  useTableBulkRestoreMutation,
  useTableBulkTrashMutation,
} from '#/integrations/tanstack-query/mutations/table'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import type { DataTableFeatures } from '#/lib/data-table-features'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

import { columns } from './table-columns'

type Props = {
  readonly data: Array<WorkspaceTableShowResponse>
  readonly isTrashView: boolean
}

export function TableTables({ data, isTrashView }: Props): React.ReactElement {
  const router = useRouter()
  const queryClient = useQueryClient()
  const permission = usePermission()
  const canRemoveTable = permission.can('REMOVE_TABLE')
  const canUpdateTable = permission.can('UPDATE_TABLE')
  const canSelect = canRemoveTable || canUpdateTable

  const allColumns: Array<
    ColumnDef<DataTableFeatures, WorkspaceTableShowResponse>
  > = []

  if (canSelect) {
    allColumns.push(
      selectColumn<WorkspaceTableShowResponse>({
        rowLabel: m.tables_select_row(),
        allLabel: m.tables_select_all(),
      }),
    )
  }

  allColumns.push(...columns)

  let leftPinning: Array<string> = []
  if (canSelect) leftPinning = ['_select']
  const table = useDataTable({
    data,
    columns: allColumns,
    getRowId: (row) => row._id,
    enableRowSelection: canSelect,
    enableColumnResizing: true,
    persistKey: 'admin:tables',
    initialColumnPinning: {
      start: leftPinning,
      end: ['actions'],
    },
  })

  const selectedRows = table.getSelectedRowModel().rows
  const selectedCount = selectedRows.length
  const selectedIds = selectedRows.map((r) => r.id)

  const bulkTrash = useTableBulkTrashMutation({
    async onSuccess(result, _variables, _onMutateResult, { client }) {
      table.resetRowSelection()
      await invalidateResources(client, [['tables']])
      toast.success(
        m.tables_table_tables_moved_to_trash({ count: result.modified }),
        {
          description: m.tables_table_tables_tables_were_moved_trash(),
        },
      )
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_table_tables_error_moving_tables_trash(),
      })
    },
  })

  const bulkRestore = useTableBulkRestoreMutation({
    async onSuccess(result, _variables, _onMutateResult, { client }) {
      table.resetRowSelection()
      await invalidateResources(client, [['tables']])

      if (result.modified > 0) {
        toast.success(
          m.tables_table_tables_restored({ count: result.modified }),
          {
            description: m.tables_table_tables_tables_were_restored_trash(),
          },
        )
      }

      if (result.skipped && result.skipped.length > 0) {
        const warnMessage = m.tables_restore_skipped({
          count: result.skipped.length,
        })
        toast.warning(warnMessage, {
          description: m.tables_table_tables_active_table_same_slug_already({
            value: result.skipped.join(', '),
          }),
        })
      }
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_table_tables_error_restoring_tables(),
      })
    },
  })

  const bulkDelete = useTableBulkDeleteMutation({
    async onSuccess(result, _variables, _onMutateResult, { client }) {
      table.resetRowSelection()
      await invalidateResources(client, [['tables']])
      toast.success(
        m.tables_table_tables_deleted_permanently({ count: result.deleted }),
      )
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_table_tables_error_deleting_tables(),
      })
    },
  })

  const selectedSlugs = selectedRows.map((r) => r.original.slug)

  return (
    <div data-testid="tables-table">
      <ListShellColumnToggle table={table} />
      <DataTable
        table={table}
        onRowClick={(t) => {
          void router.navigate({
            to: '/tables/$slug',
            params: { slug: t.slug },
          })
        }}
        onRowIntent={(t) => {
          void queryClient
            .query({
              ...tableQueryOptions(t.slug),
              staleTime: 'static',
            })
            .catch(noop)
        }}
      />

      {selectedCount > 0 && (
        <BulkActionBar
          selectedCount={selectedCount}
          isTrashView={isTrashView}
          canDelete={canRemoveTable}
          onClear={() => table.resetRowSelection()}
        >
          {isTrashView && (
            <React.Fragment>
              {canUpdateTable && (
                <ConfirmDialog
                  render={<BulkActionBarRestore size="sm" />}
                  isPending={bulkRestore.status === 'pending'}
                  onConfirm={(close) => {
                    bulkRestore.mutate(
                      { ids: selectedIds },
                      { onSuccess: close },
                    )
                  }}
                >
                  <ConfirmDialogHeader>
                    <ConfirmDialogTitle>
                      {m.tables_table_tables_restore_title({
                        count: selectedCount,
                      })}
                    </ConfirmDialogTitle>
                    <ConfirmDialogDescription>
                      {m.tables_table_tables_restore_description({
                        count: selectedCount,
                      })}
                    </ConfirmDialogDescription>
                  </ConfirmDialogHeader>
                  <ConfirmDialogFooter>
                    <ConfirmDialogCancel />
                    <ConfirmDialogConfirm>
                      {m.common_confirm()}
                    </ConfirmDialogConfirm>
                  </ConfirmDialogFooter>
                </ConfirmDialog>
              )}
              {canRemoveTable && (
                <PermanentDeleteConfirmDialog
                  render={<BulkActionBarDelete size="sm" />}
                  itemsCount={selectedCount}
                  isPending={bulkDelete.status === 'pending'}
                  onConfirm={(close) => {
                    bulkDelete.mutate(
                      { slugs: selectedSlugs },
                      { onSuccess: close },
                    )
                  }}
                  testId="bulk-delete-tables-dialog"
                >
                  <PermanentDeleteHeader>
                    <PermanentDeleteTitle>
                      {m.tables_table_tables_delete_title({
                        count: selectedCount,
                      })}
                    </PermanentDeleteTitle>
                    <PermanentDeleteDescription>
                      {m.tables_table_tables_action_irreversible_selected_tables_permanently()}
                    </PermanentDeleteDescription>
                  </PermanentDeleteHeader>
                  <PermanentDeleteWarning />
                  <PermanentDeleteChallenge />
                  <PermanentDeleteFooter>
                    <PermanentDeleteCancel />
                    <PermanentDeleteConfirm>
                      {m.common_delete_permanently()}
                    </PermanentDeleteConfirm>
                  </PermanentDeleteFooter>
                </PermanentDeleteConfirmDialog>
              )}
            </React.Fragment>
          )}
          {!isTrashView && canRemoveTable && (
            <ConfirmDialog
              render={<BulkActionBarTrash size="sm" />}
              isPending={bulkTrash.status === 'pending'}
              onConfirm={(close) => {
                bulkTrash.mutate({ ids: selectedIds }, { onSuccess: close })
              }}
            >
              <ConfirmDialogHeader>
                <ConfirmDialogTitle>
                  {m.tables_table_tables_trash_title({ count: selectedCount })}
                </ConfirmDialogTitle>
                <ConfirmDialogDescription>
                  {m.tables_table_tables_trash_description({
                    count: selectedCount,
                  })}
                </ConfirmDialogDescription>
              </ConfirmDialogHeader>
              <ConfirmDialogFooter>
                <ConfirmDialogCancel />
                <ConfirmDialogConfirm>
                  {m.common_confirm()}
                </ConfirmDialogConfirm>
              </ConfirmDialogFooter>
            </ConfirmDialog>
          )}
        </BulkActionBar>
      )}
    </div>
  )
}
