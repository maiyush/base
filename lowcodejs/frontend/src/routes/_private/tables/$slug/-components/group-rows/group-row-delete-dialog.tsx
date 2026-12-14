import type * as React from 'react'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogTitle,
} from '#/components/common/confirm-dialog'
import type { AlertDialogTrigger } from '#/components/ui/alert-dialog'
import { useGroupRowDeleteMutation } from '#/integrations/tanstack-query/mutations/row'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

import { groupRowWriteOptions } from './group-row-form-helpers'

type GroupRowDeleteDialogProps = Merge<
  React.ComponentProps<typeof AlertDialogTrigger>,
  {
    readonly tableSlug: string
    readonly rowId: string
    readonly groupSlug: string
    readonly itemId: string
  }
>

/**
 * Remove a field group item. It is an `AlertDialog` (through `ConfirmDialog`), not a
 * `Dialog`: the alert does not close on outside click, and the removal cannot be undone.
 */
export function GroupRowDeleteDialog({
  ref,
  tableSlug,
  rowId,
  groupSlug,
  itemId,
  ...rest
}: GroupRowDeleteDialogProps): React.JSX.Element {
  const removeItem = useGroupRowDeleteMutation(
    groupRowWriteOptions(m.rows_group_row_remove_error(), {
      toast: [
        m.rows_group_row_removed(),
        m.rows_group_row_removed_description(),
      ],
    }),
  )

  return (
    <ConfirmDialog
      {...rest}
      ref={ref}
      isPending={removeItem.status === 'pending'}
      testId="group-row-delete-dialog"
      onConfirm={(close) => {
        removeItem.mutate(
          { tableSlug, rowId, groupSlug, itemId },
          { onSuccess: close },
        )
      }}
    >
      <ConfirmDialogHeader>
        <ConfirmDialogTitle>
          {m.rows_group_row_delete_dialog_remove_item()}
        </ConfirmDialogTitle>
        <ConfirmDialogDescription>
          {m.rows_group_row_delete_dialog_item_leaves_field_group_action()}
        </ConfirmDialogDescription>
      </ConfirmDialogHeader>
      <ConfirmDialogFooter>
        <ConfirmDialogCancel />
        <ConfirmDialogConfirm data-testid="group-row-delete-btn">
          {m.common_remove()}
        </ConfirmDialogConfirm>
      </ConfirmDialogFooter>
    </ConfirmDialog>
  )
}
