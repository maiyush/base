import { ArchiveBoxIcon, PencilIcon, TrashIcon } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import React from 'react'

import { ActionDialog } from '#/components/common/action-dialog'
import {
  PermanentDeleteCancel,
  PermanentDeleteChallenge,
  PermanentDeleteConfirm,
  PermanentDeleteDescription,
  PermanentDeleteFooter,
  PermanentDeleteHeader,
  PermanentDeleteTitle,
  PermanentDeleteWarning,
} from '#/components/common/permanent-delete-confirm-dialog'
import { Button } from '#/components/ui/button'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { usePlaneAccess } from '#/hooks/use-plane-access'
import { useMenuBulkDeleteMutation } from '#/integrations/tanstack-query/mutations/menu'
import { m } from '#/paraglide/messages.js'
import type { AdministratorMenuShowResponse } from '@lowcodejs/shared'

import { MENUS_BACK } from './form-fields'
import { MenuRestoreDialog, MenuTrashDialog } from './menu-actions-cell'

export type MenuDetailActionsProps = {
  readonly menu: AdministratorMenuShowResponse
}

/**
 * The detail actions row in read mode: send to trash and edit when
 * active; restore and delete permanently when in the trash.
 */
export function MenuDetailActions({
  menu,
}: MenuDetailActionsProps): React.JSX.Element {
  const deleteMenu = useMenuBulkDeleteMutation()

  // Only MASTER deletes permanently, as on the group and user detail.
  const { master } = usePlaneAccess()

  return (
    <div className="flex flex-row flex-wrap justify-end gap-1">
      {!menu.trashed && (
        <MenuTrashDialog
          menu={menu}
          render={
            <Button
              data-testid="menu-trash-btn"
              type="button"
              className="px-2 cursor-pointer"
              size="sm"
              variant="outline"
            >
              <TrashIcon data-icon="inline-start" />
              <span>{m.common_move_to_trash()}</span>
            </Button>
          }
          navigation={MENUS_BACK}
        />
      )}
      {menu.trashed && (
        <MenuRestoreDialog
          menu={menu}
          render={
            <Button
              type="button"
              className="px-2 cursor-pointer"
              size="sm"
              variant="outline"
            >
              <ArchiveBoxIcon data-icon="inline-start" />
              <span>{m.common_restore()}</span>
            </Button>
          }
        />
      )}
      {menu.trashed && master && (
        <ActionDialog
          render={
            <Button
              data-testid="menu-delete-btn"
              type="button"
              className="px-2 cursor-pointer"
              size="sm"
              variant="destructive"
            >
              <TrashIcon data-icon="inline-start" />
              <span>{m.common_delete_permanently()}</span>
            </Button>
          }
          config={{
            mutationFn: async function () {
              await deleteMenu.mutateAsync({ ids: [menu._id] })
            },
            invalidateKeys: [queryKeys.menus.all],
            toast: {
              title:
                m.feedback_menu_detail_actions_menu_permanently_deleted_2(),
              description:
                m.feedback_menu_detail_actions_menu_permanently_deleted(),
            },
            navigation: MENUS_BACK,
            errorContext: m.feedback_menu_detail_actions_error_deleting_menu(),
            testId: 'delete-menu-dialog',
            permanent: true,
          }}
        >
          <PermanentDeleteHeader>
            <PermanentDeleteTitle>
              {m.menus_menu_detail_actions_delete_menu_permanently({
                name: menu.name,
              })}
            </PermanentDeleteTitle>
            <PermanentDeleteDescription>
              {m.menus_menu_detail_actions_action_irreversible_menu_permanently_deleted()}
            </PermanentDeleteDescription>
          </PermanentDeleteHeader>
          <PermanentDeleteWarning />
          <PermanentDeleteChallenge />
          <PermanentDeleteFooter>
            <PermanentDeleteCancel />
            <PermanentDeleteConfirm data-testid="delete-menu-confirm-btn">
              {m.common_delete_permanently()}
            </PermanentDeleteConfirm>
          </PermanentDeleteFooter>
        </ActionDialog>
      )}
      {!menu.trashed && (
        <Button
          data-testid="menu-edit-btn"
          className="px-2 cursor-pointer max-w-40 w-full"
          size="sm"
          nativeButton={false}
          render={
            <Link
              role={undefined}
              to="/menus/$menuId/edit"
              params={{ menuId: menu._id }}
            />
          }
        >
          <PencilIcon data-icon="inline-start" />
          <span>{m.common_edit()}</span>
        </Button>
      )}
    </div>
  )
}
