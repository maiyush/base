import {
  ArchiveBoxIcon,
  EyeIcon,
  HouseIcon,
  PencilIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import React from 'react'
import { toast } from 'sonner'

import {
  ActionDialog,
  ActionDialogCancel,
  ActionDialogConfirm,
  ActionDialogDescription,
  ActionDialogFooter,
  ActionDialogHeader,
  ActionDialogTitle,
} from '#/components/common/action-dialog'
import type {
  ActionDialogConfig,
  ActionDialogProps,
} from '#/components/common/action-dialog'
import { createConfirmHandle } from '#/components/common/confirm-dialog'
import { RowActions } from '#/components/common/row-actions'
import { DropdownMenuItem } from '#/components/ui/dropdown-menu'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useMenuDialog } from '#/hooks/use-menu-return-focus'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useMenuRestoreMutation,
  useMenuTrashMutation,
  useMenuUpdateMutation,
} from '#/integrations/tanstack-query/mutations/menu'
import { MENU_ITEM_TYPE } from '#/lib/entity'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'
import type { AdministratorMenuShowResponse, Merge } from '@lowcodejs/shared'

type ActionsCellProps = {
  readonly menu: AdministratorMenuShowResponse
  readonly isMaster: boolean
  readonly onPermanentDelete: (menu: AdministratorMenuShowResponse) => void
}

export function ActionsCell(props: ActionsCellProps): React.JSX.Element {
  const restoreDialog = useMenuDialog(createConfirmHandle)
  const trashDialog = useMenuDialog(createConfirmHandle)

  const setInitialMutation = useMenuUpdateMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      await invalidateResources(client, [['menus']])
      toast.success(m.menus_menu_actions_cell_home_page_updated(), {
        description:
          m.menus_menu_actions_cell_menu_loaded_when_opening_system(),
      })
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_menu_actions_cell_error_setting_menu_home_page(),
      })
    },
  })

  const setAsInitial = (): void => {
    if (
      props.menu.isInitial ||
      props.menu.type === MENU_ITEM_TYPE.SEPARATOR ||
      setInitialMutation.status === 'pending'
    )
      return

    // Only what the action changes. Resending the rest from the list row
    // triggered reordering of the siblings (the `order`) and, on a PAGE whose `html`
    // does not come in the listing, sent `html: null` -- 422 or the page erased.
    setInitialMutation.mutate({ _id: props.menu._id, isInitial: true })
  }

  return (
    <RowActions
      label={m.menus_menu_actions_cell_menu_actions()}
      dialogs={
        <>
          <MenuRestoreDialog
            handle={restoreDialog.handle}
            finalFocus={restoreDialog.finalFocus}
            menu={props.menu}
          />
          {/* No navigation: the row is already in the list, and going to
          `/menus?page=1&perPage=50` lost the filter and the page. */}
          <MenuTrashDialog
            handle={trashDialog.handle}
            finalFocus={trashDialog.finalFocus}
            menu={props.menu}
          />
        </>
      }
    >
      <DropdownMenuItem
        className="cursor-pointer"
        render={
          <Link
            to="/menus/$menuId"
            params={{ menuId: props.menu._id }}
          />
        }
      >
        <EyeIcon data-icon="inline-start" />
        <span>{m.common_view()}</span>
      </DropdownMenuItem>

      {!props.menu.trashed && (
        <DropdownMenuItem
          className="cursor-pointer"
          render={
            <Link
              to="/menus/$menuId/edit"
              params={{ menuId: props.menu._id }}
            />
          }
        >
          <PencilIcon data-icon="inline-start" />
          <span>{m.common_edit()}</span>
        </DropdownMenuItem>
      )}

      {!props.menu.trashed && props.menu.type !== MENU_ITEM_TYPE.SEPARATOR && (
        <DropdownMenuItem
          disabled={
            props.menu.isInitial || setInitialMutation.status === 'pending'
          }
          className="cursor-pointer"
          onClick={setAsInitial}
        >
          <HouseIcon data-icon="inline-start" />
          <span>
            {props.menu.isInitial &&
              m.menus_menu_actions_cell_current_home_page()}
            {!props.menu.isInitial && m.menus_menu_actions_cell_set_home_page()}
          </span>
        </DropdownMenuItem>
      )}

      {props.menu.trashed && props.isMaster && (
        <DropdownMenuItem
          variant="destructive"
          className="cursor-pointer"
          onClick={() => props.onPermanentDelete(props.menu)}
        >
          <TrashIcon data-icon="inline-start" />
          <span>{m.common_delete_permanently()}</span>
        </DropdownMenuItem>
      )}

      {props.menu.trashed && (
        <DropdownMenuItem
          className="cursor-pointer"
          onClick={restoreDialog.open}
        >
          <ArchiveBoxIcon data-icon="inline-start" />
          <span>{m.common_restore()}</span>
        </DropdownMenuItem>
      )}

      {!props.menu.trashed && (
        <DropdownMenuItem
          className="cursor-pointer"
          onClick={trashDialog.open}
        >
          <TrashIcon data-icon="inline-start" />
          <span>{m.common_move_to_trash()}</span>
        </DropdownMenuItem>
      )}
    </RowActions>
  )
}

type MenuDialogProps = Merge<
  Omit<ActionDialogProps, 'config' | 'children'>,
  { readonly menu: AdministratorMenuShowResponse }
>

/** Restore the menu from the trash: the same dialog on the list row and on the detail. */
export function MenuRestoreDialog({
  menu,
  ...props
}: MenuDialogProps): React.JSX.Element {
  const restoreMenu = useMenuRestoreMutation()

  return (
    <ActionDialog
      {...props}
      config={{
        mutationFn: async function () {
          await restoreMenu.mutateAsync({ _id: menu._id })
        },
        invalidateKeys: [queryKeys.menus.all],
        toast: {
          title: m.feedback_menu_actions_cell_menu_restored(),
          description: m.feedback_menu_actions_cell_menu_restored_trash(),
        },
        errorContext: m.feedback_menu_actions_cell_error_restoring_menu_trash(),
        destructive: false,
        testId: 'restore-menu-dialog',
      }}
    >
      <ActionDialogHeader>
        <ActionDialogTitle>
          {m.menus_menu_actions_cell_restore_menu_trash({ name: menu.name })}
        </ActionDialogTitle>
        <ActionDialogDescription>
          {m.menus_menu_actions_cell_when_confirm_action_menu_restored()}
        </ActionDialogDescription>
      </ActionDialogHeader>
      <ActionDialogFooter>
        <ActionDialogCancel />
        <ActionDialogConfirm data-testid="restore-menu-confirm-btn">
          {m.common_confirm()}
        </ActionDialogConfirm>
      </ActionDialogFooter>
    </ActionDialog>
  )
}

/** Send the menu to the trash; the detail goes back to the list (`navigation`). */
export function MenuTrashDialog({
  menu,
  navigation,
  ...props
}: Merge<
  MenuDialogProps,
  { readonly navigation?: ActionDialogConfig['navigation'] }
>): React.JSX.Element {
  const trashMenu = useMenuTrashMutation()

  return (
    <ActionDialog
      {...props}
      config={{
        mutationFn: async function () {
          await trashMenu.mutateAsync({ _id: menu._id })
        },
        invalidateKeys: [queryKeys.menus.all],
        toast: {
          title: m.feedback_menu_actions_cell_menu_moved_trash_2(),
          description: m.feedback_menu_actions_cell_menu_moved_trash(),
        },
        navigation,
        errorContext: m.feedback_menu_actions_cell_error_moving_menu_trash(),
        testId: 'trash-menu-dialog',
      }}
    >
      <ActionDialogHeader>
        <ActionDialogTitle>
          {m.menus_menu_actions_cell_move_menu_trash({ name: menu.name })}
        </ActionDialogTitle>
        <ActionDialogDescription>
          {m.menus_menu_actions_cell_when_confirm_action_menu_moved()}
        </ActionDialogDescription>
      </ActionDialogHeader>
      <ActionDialogFooter>
        <ActionDialogCancel />
        <ActionDialogConfirm data-testid="trash-menu-confirm-btn">
          {m.common_confirm()}
        </ActionDialogConfirm>
      </ActionDialogFooter>
    </ActionDialog>
  )
}
