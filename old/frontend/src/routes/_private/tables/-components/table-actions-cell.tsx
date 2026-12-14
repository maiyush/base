import {
  ArchiveBoxIcon,
  EyeIcon,
  PencilIcon,
  ShareNetworkIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import React from 'react'

import { createConfirmHandle } from '#/components/common/confirm-dialog'
import { RowActions } from '#/components/common/row-actions'
import {
  DeleteTableDialog,
  RestoreTableDialog,
  TrashTableDialog,
} from '#/components/common/trash-table-dialog'
import { DropdownMenuItem } from '#/components/ui/dropdown-menu'
import { useTablePermission } from '#/hooks/use-table-permission'
import { copyTableLink } from '#/lib/share'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

export function ActionsCell({
  table,
}: {
  readonly table: WorkspaceTableShowResponse
}): React.JSX.Element {
  // Handles, not a `ref` on a bare trigger: each row left three
  // invisible unnamed buttons in the DOM (67 on /tables). The closed dialog
  // renders nothing; the menu opens through the handle.
  const [restoreHandle] = React.useState(createConfirmHandle)
  const [trashHandle] = React.useState(createConfirmHandle)
  const [hardDeleteHandle] = React.useState(createConfirmHandle)

  const permission = useTablePermission(table)

  return (
    <RowActions
      label={m.tables_table_actions_cell_table_actions()}
      rounded
      contentClassName="mr-2 sm:mr-10"
      dialogs={
        <>
          <DeleteTableDialog
            handle={hardDeleteHandle}
            table={table}
          />
          <RestoreTableDialog
            handle={restoreHandle}
            table={table}
          />
          <TrashTableDialog
            handle={trashHandle}
            table={table}
          />
        </>
      }
    >
      <DropdownMenuItem
        className="w-full cursor-pointer gap-2.5"
        render={
          <Link
            to="/tables/$slug"
            params={{ slug: table.slug }}
          />
        }
      >
        <EyeIcon data-icon="inline-start" />
        <span>{m.common_view()}</span>
      </DropdownMenuItem>

      {permission.can('UPDATE_TABLE') && (
        <DropdownMenuItem
          className="w-full cursor-pointer gap-2.5"
          render={
            <Link
              to="/tables/$slug/detail"
              params={{ slug: table.slug }}
            />
          }
        >
          <PencilIcon data-icon="inline-start" />
          <span>{m.common_edit()}</span>
        </DropdownMenuItem>
      )}

      <DropdownMenuItem
        className="w-full cursor-pointer gap-2.5"
        onClick={() => {
          void copyTableLink(table.slug)
        }}
      >
        <ShareNetworkIcon data-icon="inline-start" />
        <span>{m.common_share()}</span>
      </DropdownMenuItem>

      {table.trashed && permission.can('UPDATE_TABLE') && (
        <DropdownMenuItem
          className="w-full cursor-pointer gap-2.5"
          onClick={() => restoreHandle.open(null)}
        >
          <ArchiveBoxIcon data-icon="inline-start" />
          <span>{m.common_restore()}</span>
        </DropdownMenuItem>
      )}

      {table.trashed && permission.can('REMOVE_TABLE') && (
        <DropdownMenuItem
          variant="destructive"
          className="w-full cursor-pointer gap-2.5"
          onClick={() => hardDeleteHandle.open(null)}
        >
          <TrashIcon data-icon="inline-start" />
          <span>{m.common_delete_permanently()}</span>
        </DropdownMenuItem>
      )}

      {!table.trashed && permission.can('REMOVE_TABLE') && (
        <DropdownMenuItem
          variant="destructive"
          className="w-full cursor-pointer gap-2.5"
          onClick={() => trashHandle.open(null)}
        >
          <TrashIcon data-icon="inline-start" />
          <span>{m.common_delete()}</span>
        </DropdownMenuItem>
      )}
    </RowActions>
  )
}
