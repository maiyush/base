import { ArchiveBoxIcon, PencilIcon, TrashIcon } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import type React from 'react'

import {
  DeleteTableDialog,
  RestoreTableDialog,
  TrashTableDialog,
} from '#/components/common/trash-table-dialog'
import { Button } from '#/components/ui/button'
import type { useTablePermission } from '#/hooks/use-table-permission'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

export type TableDetailActionsProps = {
  readonly table: WorkspaceTableShowResponse
  readonly permission: ReturnType<typeof useTablePermission>
}

/**
 * The detail actions row in read mode: trash, restore, delete permanently and
 * edit, each behind its permission.
 */
export function TableDetailActions({
  table,
  permission,
}: TableDetailActionsProps): React.JSX.Element {
  return (
    <div className="flex flex-row flex-wrap justify-end gap-1">
      {!table.trashed && permission.can('REMOVE_TABLE') && (
        <TrashTableDialog
          render={
            <Button
              type="button"
              variant="outline"
              size="sm"
            >
              <TrashIcon data-icon="inline-start" />
              <span>{m.common_move_to_trash()}</span>
            </Button>
          }
          table={table}
        />
      )}
      {table.trashed && permission.can('UPDATE_TABLE') && (
        <RestoreTableDialog
          render={
            <Button
              type="button"
              variant="outline"
              size="sm"
            >
              <ArchiveBoxIcon data-icon="inline-start" />
              <span>{m.common_restore()}</span>
            </Button>
          }
          table={table}
        />
      )}
      {table.trashed && permission.can('REMOVE_TABLE') && (
        // The same challenge as deleting from the list: from the detail the table vanished
        // with one click on "Confirmar".
        <DeleteTableDialog
          render={
            <Button
              type="button"
              variant="destructive"
              size="sm"
            >
              <TrashIcon data-icon="inline-start" />
              <span>{m.common_delete_permanently()}</span>
            </Button>
          }
          table={table}
        />
      )}
      {!table.trashed && permission.can('UPDATE_TABLE') && (
        <Button
          className="px-2 cursor-pointer max-w-40 w-full"
          size="sm"
          data-testid="table-edit-btn"
          nativeButton={false}
          render={
            <Link
              role={undefined}
              to="/tables/$slug/edit"
              params={{ slug: table.slug }}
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
