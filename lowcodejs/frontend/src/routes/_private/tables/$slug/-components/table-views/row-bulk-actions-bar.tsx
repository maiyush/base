import {
  ArchiveBoxIcon,
  PencilIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react'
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
} from '#/components/common/confirm-dialog'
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
import { Button } from '#/components/ui/button'
import {
  useFieldVisibility,
  useTablePermission,
} from '#/hooks/use-table-permission'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useTableRowsBulkDeleteMutation,
  useTableRowsBulkRestoreMutation,
  useTableRowsBulkTrashMutation,
} from '#/integrations/tanstack-query/mutations/row'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

import {
  BulkEditFieldDialog,
  getBulkEditableFields,
} from './bulk-edit-field-dialog'
import { useRowSelection } from './row-selection'

type RowBulkActionsBarProps = {
  readonly slug: string
  readonly table?: WorkspaceTableShowResponse
  readonly isTrashView: boolean
}

/**
 * Bulk actions bar, shown when there are selected records in any
 * view that supports selection (list, gallery, card, mosaic). Centralizes the
 * trash actions (send/restore/delete) and the mass editing of a field.
 */
export function RowBulkActionsBar({
  slug,
  table,
  isTrashView,
}: RowBulkActionsBarProps): React.JSX.Element | null {
  const selection = useRowSelection()
  const permission = useTablePermission(table)
  const { isFieldVisible } = useFieldVisibility()
  const canUpdateRow = permission.can('UPDATE_ROW')
  // Deleting for good is MASTER only, like the API; REMOVE_ROW only trashes.
  const canRemoveRow = permission.canPurgeRow

  const selectedIds = selection?.selectedIds ?? []
  const selectedCount = selectedIds.length

  const bulkTrash = useTableRowsBulkTrashMutation({
    async onSuccess(result, _variables, _onMutateResult, { client }) {
      selection?.clear()
      await invalidateResources(client, [['rows', slug]])
      toast.success(
        m.views_row_bulk_actions_bar_moved_to_trash({ count: result.modified }),
        {
          description: m.views_row_bulk_actions_bar_records_were_moved_trash(),
        },
      )
    },
  })

  const bulkRestore = useTableRowsBulkRestoreMutation({
    async onSuccess(result, _variables, _onMutateResult, { client }) {
      selection?.clear()
      await invalidateResources(client, [['rows', slug]])
      toast.success(
        m.views_row_bulk_actions_bar_restored({ count: result.modified }),
        {
          description:
            m.views_row_bulk_actions_bar_records_were_restored_trash(),
        },
      )
    },
  })

  const bulkDelete = useTableRowsBulkDeleteMutation({
    async onSuccess(result, _variables, _onMutateResult, { client }) {
      selection?.clear()
      await invalidateResources(client, [['rows', slug]])
      toast.success(
        m.views_row_bulk_actions_bar_deleted_permanently({
          count: result.deleted,
        }),
      )
    },
  })

  if (!selection || selectedCount === 0 || !canUpdateRow) return null

  const hasEditableFields =
    getBulkEditableFields(table, isFieldVisible).length > 0

  return (
    <div className="sticky bottom-4 mx-auto flex w-fit items-center gap-3 rounded-lg border bg-background px-4 py-2 shadow-lg">
      <span className="text-sm font-medium">
        {m.views_row_bulk_actions_bar_selected({ count: selectedCount })}
      </span>

      {isTrashView && (
        <React.Fragment>
          <ConfirmDialog
            render={
              <Button
                variant="outline"
                size="sm"
              >
                <ArchiveBoxIcon data-icon="inline-start" />
                <span>{m.common_restore()}</span>
              </Button>
            }
            isPending={bulkRestore.status === 'pending'}
            onConfirm={(close) => {
              bulkRestore.mutate(
                { slug, ids: selectedIds },
                { onSuccess: close },
              )
            }}
          >
            <ConfirmDialogHeader>
              <ConfirmDialogTitle>
                {m.views_row_bulk_actions_bar_restore_title({
                  count: selectedCount,
                })}
              </ConfirmDialogTitle>
              <ConfirmDialogDescription>
                {m.views_row_bulk_actions_bar_restore_description({
                  count: selectedCount,
                })}
              </ConfirmDialogDescription>
            </ConfirmDialogHeader>
            <ConfirmDialogFooter>
              <ConfirmDialogCancel />
              <ConfirmDialogConfirm>{m.common_confirm()}</ConfirmDialogConfirm>
            </ConfirmDialogFooter>
          </ConfirmDialog>
          {canRemoveRow && (
            <PermanentDeleteConfirmDialog
              render={
                <Button
                  variant="destructive"
                  size="sm"
                >
                  <TrashIcon data-icon="inline-start" />
                  <span>{m.common_delete_permanently()}</span>
                </Button>
              }
              itemsCount={selectedCount}
              isPending={bulkDelete.status === 'pending'}
              onConfirm={(close) => {
                bulkDelete.mutate(
                  { slug, ids: selectedIds },
                  { onSuccess: close },
                )
              }}
              testId="bulk-delete-rows-dialog"
            >
              <PermanentDeleteHeader>
                <PermanentDeleteTitle>
                  {m.views_row_bulk_actions_bar_delete_title({
                    count: selectedCount,
                  })}
                </PermanentDeleteTitle>
                <PermanentDeleteDescription>
                  {m.views_row_bulk_actions_bar_action_irreversible_selected()}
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
      {!isTrashView && (
        <React.Fragment>
          {hasEditableFields && (
            <BulkEditFieldDialog
              render={
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="bulk-edit-field-btn"
                />
              }
              slug={slug}
              table={table}
              selectedIds={selectedIds}
              onSuccess={() => selection.clear()}
            >
              <PencilIcon data-icon="inline-start" />
              <span>{m.views_row_bulk_actions_bar_edit_field()}</span>
            </BulkEditFieldDialog>
          )}
          <ConfirmDialog
            render={
              <Button
                variant="destructive"
                size="sm"
              >
                <TrashIcon data-icon="inline-start" />
                <span>{m.common_move_to_trash()}</span>
              </Button>
            }
            isPending={bulkTrash.status === 'pending'}
            onConfirm={(close) => {
              bulkTrash.mutate({ slug, ids: selectedIds }, { onSuccess: close })
            }}
          >
            <ConfirmDialogHeader>
              <ConfirmDialogTitle>
                {m.views_row_bulk_actions_bar_trash_title({
                  count: selectedCount,
                })}
              </ConfirmDialogTitle>
              <ConfirmDialogDescription>
                {m.views_row_bulk_actions_bar_trash_description({
                  count: selectedCount,
                })}
              </ConfirmDialogDescription>
            </ConfirmDialogHeader>
            <ConfirmDialogFooter>
              <ConfirmDialogCancel />
              <ConfirmDialogConfirm>{m.common_confirm()}</ConfirmDialogConfirm>
            </ConfirmDialogFooter>
          </ConfirmDialog>
        </React.Fragment>
      )}

      <Button
        aria-label={m.common_clear_selection()}
        variant="ghost"
        size="icon-sm"
        onClick={() => selection.clear()}
      >
        <XIcon />
      </Button>
    </div>
  )
}
