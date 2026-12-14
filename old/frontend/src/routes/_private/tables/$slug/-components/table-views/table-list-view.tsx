import {
  ArchiveBoxIcon,
  ArrowRightIcon,
  PlusIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import type { UseMutationOptions } from '@tanstack/react-query'
import { Link, getRouteApi, useRouter } from '@tanstack/react-router'
import type { ColumnDef } from '@tanstack/react-table'
import React from 'react'
import { toast } from 'sonner'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogTitle,
  createConfirmHandle,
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
import { DataTable } from '#/components/common/table'
import { buttonVariants } from '#/components/ui/button'
import { DropdownMenuItem } from '#/components/ui/dropdown-menu'
import { useDataTable } from '#/hooks/use-data-table'
import { useFitColumns } from '#/hooks/use-fit-columns'
import { useTablePermission } from '#/hooks/use-table-permission'
import type { HTTPError } from '#/integrations/tanstack-query/http'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useRowRestoreMutation,
  useRowUpdateTrashMutation,
  useTableRowDeleteMutation,
} from '#/integrations/tanstack-query/mutations/row'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { cn } from '#/lib/cn'
import type { DataTableFeatures } from '#/lib/data-table-features'
import {
  TABLE_LIST_SELECTOR,
  focusAfterRemoval,
  neighbourRowActions,
} from '#/lib/focus-after-removal'
import { handleApiError } from '#/lib/handle-api-error'
import { rowConfirmName } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { useFieldColumns } from './field-columns'
import {
  RowSelectAllCheckbox,
  RowSelectCheckbox,
  selectRowLabel,
} from './row-selection'
import { RowsEmpty } from './rows-empty'
import { TableRowActionsMenu } from './table-row-actions-menu'
import type { LayoutTableViewProps } from './view-props'

const route = getRouteApi('/_private/tables/$slug/')

function RowActionsCell({
  row,
  slug,
  table,
  canUpdateRow,
  canRemoveRow,
}: {
  readonly row: WorkspaceRowShowResponse
  readonly slug: string
  readonly table?: WorkspaceTableShowResponse
  readonly canUpdateRow: boolean
  readonly canRemoveRow: boolean
}): React.JSX.Element {
  // Handles, not a `ref` on a bare trigger: each row left three
  // invisible unnamed buttons in the DOM. The closed dialog renders nothing.
  const [trashHandle] = React.useState(createConfirmHandle)
  const [restoreHandle] = React.useState(createConfirmHandle)
  const [deleteHandle] = React.useState(createConfirmHandle)
  const cellRef = React.useRef<HTMLDivElement | null>(null)
  // Read on "Confirmar", while the row still exists: after the action it
  // vanishes (and this component with it), and focus ended up on `<body>` (FE-163).
  const focusTargetRef = React.useRef<HTMLElement | null>(null)
  const rememberFocusTarget = (): void => {
    focusTargetRef.current = neighbourRowActions(cellRef.current)
  }
  const restoreFocus = (): void => {
    focusAfterRemoval(focusTargetRef.current, TABLE_LIST_SELECTOR)
  }

  // The three actions end the same: reread the rows, notify and return focus.
  function rowActionOptions<TData, TPayload>(
    success: string,
    context: string,
  ): Omit<UseMutationOptions<TData, HTTPError, TPayload>, 'mutationFn'> {
    return {
      async onSuccess(
        _data,
        _variables,
        _onMutateResult,
        { client },
      ): Promise<void> {
        await invalidateResources(client, [['rows', slug]])
        toast.success(success)
        // eslint-disable-next-line react-hooks/refs -- runs when the mutation succeeds, not during render
        restoreFocus()
      },
      onError(error): void {
        handleApiError(error, { context })
      },
    }
  }

  const trashMutation = useRowUpdateTrashMutation(
    rowActionOptions(
      m.feedback_table_list_view_record_moved_trash(),
      m.feedback_table_list_view_error_moving_record_trash(),
    ),
  )
  const restoreMutation = useRowRestoreMutation(
    rowActionOptions(
      m.feedback_table_list_view_record_restored(),
      m.feedback_table_list_view_error_restoring_record(),
    ),
  )
  const deleteMutation = useTableRowDeleteMutation(
    rowActionOptions(
      m.feedback_table_list_view_record_permanently_deleted(),
      m.feedback_table_list_view_error_deleting_record(),
    ),
  )

  return (
    <TableRowActionsMenu
      ref={cellRef}
      slug={slug}
      row={row}
      table={table}
      align="start"
      contentClassName="mr-10"
      items={
        <React.Fragment>
          {row.trashedAt == null && canUpdateRow && (
            <DropdownMenuItem
              className="cursor-pointer"
              onClick={() => trashHandle.open(null)}
            >
              <TrashIcon />
              <span>{m.common_move_to_trash()}</span>
            </DropdownMenuItem>
          )}

          {row.trashedAt != null && canUpdateRow && (
            <DropdownMenuItem
              className="cursor-pointer"
              onClick={() => restoreHandle.open(null)}
            >
              <ArchiveBoxIcon />
              <span>{m.common_restore()}</span>
            </DropdownMenuItem>
          )}

          {row.trashedAt != null && canRemoveRow && (
            <DropdownMenuItem
              variant="destructive"
              className="cursor-pointer"
              onClick={() => deleteHandle.open(null)}
            >
              <TrashIcon />
              <span>{m.common_delete_permanently()}</span>
            </DropdownMenuItem>
          )}
        </React.Fragment>
      }
    >
      <ConfirmDialog
        handle={trashHandle}
        isPending={trashMutation.status === 'pending'}
        onConfirm={(close) => {
          rememberFocusTarget()
          trashMutation.mutate({ slug, rowId: row._id }, { onSuccess: close })
        }}
      >
        <ConfirmDialogHeader>
          <ConfirmDialogTitle>
            {m.views_table_list_view_move_trash({
              value: rowConfirmName(table, row),
            })}
          </ConfirmDialogTitle>
          <ConfirmDialogDescription>
            {m.views_table_list_view_when_confirm_action_record_moved()}
          </ConfirmDialogDescription>
        </ConfirmDialogHeader>
        <ConfirmDialogFooter>
          <ConfirmDialogCancel />
          <ConfirmDialogConfirm>{m.common_confirm()}</ConfirmDialogConfirm>
        </ConfirmDialogFooter>
      </ConfirmDialog>

      <ConfirmDialog
        handle={restoreHandle}
        isPending={restoreMutation.status === 'pending'}
        onConfirm={(close) => {
          rememberFocusTarget()
          restoreMutation.mutate({ slug, rowId: row._id }, { onSuccess: close })
        }}
      >
        <ConfirmDialogHeader>
          <ConfirmDialogTitle>
            {m.views_table_list_view_restore_trash({
              value: rowConfirmName(table, row),
            })}
          </ConfirmDialogTitle>
          <ConfirmDialogDescription>
            {m.views_table_list_view_when_confirm_action_record_restored()}
          </ConfirmDialogDescription>
        </ConfirmDialogHeader>
        <ConfirmDialogFooter>
          <ConfirmDialogCancel />
          <ConfirmDialogConfirm>{m.common_confirm()}</ConfirmDialogConfirm>
        </ConfirmDialogFooter>
      </ConfirmDialog>

      <PermanentDeleteConfirmDialog
        handle={deleteHandle}
        itemsCount={1}
        isPending={deleteMutation.isPending}
        onConfirm={(close) => {
          rememberFocusTarget()
          deleteMutation.mutate({ slug, rowId: row._id }, { onSuccess: close })
        }}
        testId="delete-row-singular-dialog"
      >
        <PermanentDeleteHeader>
          <PermanentDeleteTitle>
            {m.views_table_list_view_delete_permanently({
              value: rowConfirmName(table, row),
            })}
          </PermanentDeleteTitle>
          <PermanentDeleteDescription>
            {m.views_table_list_view_action_irreversible_record_permanently_deleted()}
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
    </TableRowActionsMenu>
  )
}

function NewFieldLink({ slug }: { readonly slug: string }): React.JSX.Element {
  return (
    <Link
      to="/tables/$slug/field/new"
      params={{ slug }}
      className={cn(
        buttonVariants({
          variant: 'outline',
          size: 'icon-xs',
          className: 'cursor-pointer',
        }),
      )}
      data-slot="button"
      aria-label={m.views_table_list_view_new_field()}
    >
      <PlusIcon />
    </Link>
  )
}

type TableListViewProps = Omit<LayoutTableViewProps, 'layoutFields'>

/** The column pinned at the end: actions, "+ campo" or the shortcut to open. */
function endColumnId(canActOnRow: boolean, canCreateField: boolean): string {
  if (canActOnRow) return '_actions'
  if (canCreateField) return '_create_field'
  return '_navigate'
}

export function TableListView({
  data,
  headers,
  order,
}: TableListViewProps): React.ReactElement {
  const router = useRouter()
  const { slug } = route.useParams()

  const tableData = useQuery(tableQueryOptions(slug)).data
  const permission = useTablePermission(tableData)

  const canCreateField = permission.can('CREATE_FIELD')
  const canEditField = permission.can('UPDATE_FIELD')
  const canTrashRow = permission.can('UPDATE_ROW')
  // Deleting for good is MASTER only, like the API; REMOVE_ROW only trashes.
  const canRemoveRow = permission.canPurgeRow
  const canActOnRow = canTrashRow || canRemoveRow

  const fieldColumns = useFieldColumns({
    fields: headers,
    fieldOrder: order,
    tableSlug: slug,
    canEditField,
    groups: tableData?.groups,
    linkFirstColumn: true,
  })

  const columns: Array<ColumnDef<DataTableFeatures, WorkspaceRowShowResponse>> =
    []

  if (canTrashRow) {
    columns.push({
      id: '_select',
      enableHiding: false,
      enableResizing: false,
      size: 40,
      header: ({ table }) => (
        <RowSelectAllCheckbox ids={table.getRowModel().rows.map((r) => r.id)} />
      ),
      cell: ({ row }) => (
        <div
          role="presentation"
          onClick={(e) => e.stopPropagation()}
        >
          <RowSelectCheckbox
            id={row.original._id}
            label={selectRowLabel(tableData, row.original, row.index)}
          />
        </div>
      ),
    })
  }

  columns.push(...fieldColumns)

  if (canActOnRow) {
    let actionsHeader: (() => React.ReactElement) | undefined
    if (canCreateField) {
      actionsHeader = (): React.ReactElement => <NewFieldLink slug={slug} />
    }
    columns.push({
      id: '_actions',
      enableHiding: false,
      enableResizing: false,
      size: 80,
      header: actionsHeader,
      cell: ({ row }) => (
        <RowActionsCell
          row={row.original}
          slug={slug}
          table={tableData}
          canUpdateRow={canTrashRow}
          canRemoveRow={canRemoveRow}
        />
      ),
    })
  }

  if (!canActOnRow && canCreateField) {
    columns.push({
      id: '_create_field',
      enableHiding: false,
      enableResizing: false,
      size: 50,
      header: () => <NewFieldLink slug={slug} />,
      cell: () => null,
    })
  } else if (!canActOnRow) {
    columns.push({
      id: '_navigate',
      enableHiding: false,
      enableResizing: false,
      size: 50,
      cell: ({ row }) => (
        <Link
          to="/tables/$slug/row/$rowId"
          params={{ slug, rowId: row.original._id }}
          className={cn(buttonVariants({ variant: 'ghost', size: 'icon-sm' }))}
          data-slot="button"
          aria-label={m.views_table_list_view_open_record()}
          // The row also navigates on click: without stopping here, it opened twice.
          onClick={(event) => event.stopPropagation()}
        >
          <ArrowRightIcon />
        </Link>
      ),
    })
  }

  const leftPinning: Array<string> = []
  if (canTrashRow) leftPinning.push('_select')
  const rightPinId = endColumnId(canActOnRow, canCreateField)

  const persistKey = `list-view:${slug}`
  const containerRef = React.useRef<HTMLDivElement>(null)

  const table = useDataTable({
    data,
    columns,
    getRowId: (row) => row._id,
    enableColumnResizing: true,
    persistKey,
    initialColumnPinning: {
      start: leftPinning,
      end: [rightPinId],
    },
  })

  // The first screen shows only the columns that fit, with no overlapping headers.
  useFitColumns({ table, persistKey, containerRef })

  return (
    // Programmatically focusable: this is where focus goes when the confirmed action
    // takes the last row off the screen (`lib/focus-after-removal`).
    <div
      ref={containerRef}
      data-testid="table-list-view"
      tabIndex={-1}
      className="outline-none"
    >
      {/* The "Colunas" the other listings have, through the actions portal. */}
      <ListShellColumnToggle table={table} />
      <DataTable
        interactive
        table={table}
        emptyState={<RowsEmpty />}
        onRowClick={(row) => {
          void router.navigate({
            to: '/tables/$slug/row/$rowId',
            params: { slug, rowId: row._id },
          })
        }}
      />
    </div>
  )
}
