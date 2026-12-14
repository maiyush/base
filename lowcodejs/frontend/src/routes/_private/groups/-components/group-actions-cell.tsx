import {
  ArchiveBoxIcon,
  EyeIcon,
  PencilIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import React from 'react'

import { RowActions } from '#/components/common/row-actions'
import { DropdownMenuItem } from '#/components/ui/dropdown-menu'
import { isSystemGroup } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type { AdministratorUserGroupShowResponse } from '@lowcodejs/shared'

type ActionsCellProps = {
  readonly group: AdministratorUserGroupShowResponse
  readonly isMaster: boolean
  readonly isPending: boolean
  readonly onSendToTrash: (group: AdministratorUserGroupShowResponse) => void
  readonly onRemoveFromTrash: (
    group: AdministratorUserGroupShowResponse,
  ) => void
  readonly onPermanentDelete: (
    group: AdministratorUserGroupShowResponse,
  ) => void
}

export function ActionsCell(props: ActionsCellProps): React.JSX.Element {
  const isSystem = isSystemGroup(props.group)

  return (
    <RowActions label={m.groups_group_actions_cell_group_actions()}>
      <DropdownMenuItem
        className="cursor-pointer"
        render={
          <Link
            to="/groups/$groupId"
            params={{ groupId: props.group._id }}
          />
        }
      >
        <EyeIcon data-icon="inline-start" />
        <span>{m.common_view()}</span>
      </DropdownMenuItem>

      {!props.group.trashed && !isSystem && (
        <DropdownMenuItem
          className="cursor-pointer"
          render={
            <Link
              to="/groups/$groupId/edit"
              params={{ groupId: props.group._id }}
            />
          }
        >
          <PencilIcon data-icon="inline-start" />
          <span>{m.common_edit()}</span>
        </DropdownMenuItem>
      )}

      {!props.group.trashed && !isSystem && (
        <DropdownMenuItem
          className="cursor-pointer"
          disabled={props.isPending}
          onClick={() => props.onSendToTrash(props.group)}
        >
          <TrashIcon data-icon="inline-start" />
          <span>{m.common_move_to_trash()}</span>
        </DropdownMenuItem>
      )}

      {props.group.trashed && (
        <DropdownMenuItem
          className="cursor-pointer"
          disabled={props.isPending}
          onClick={() => props.onRemoveFromTrash(props.group)}
        >
          <ArchiveBoxIcon data-icon="inline-start" />
          <span>{m.common_restore()}</span>
        </DropdownMenuItem>
      )}

      {props.group.trashed && props.isMaster && (
        <DropdownMenuItem
          variant="destructive"
          className="cursor-pointer"
          onClick={() => props.onPermanentDelete(props.group)}
        >
          <TrashIcon data-icon="inline-start" />
          <span>{m.common_delete_permanently()}</span>
        </DropdownMenuItem>
      )}
    </RowActions>
  )
}
