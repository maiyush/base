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
import { m } from '#/paraglide/messages.js'
import type { AdministratorUserShowResponse } from '@lowcodejs/shared'

type ActionsCellProps = {
  readonly user: AdministratorUserShowResponse
  readonly isMaster: boolean
  readonly isPending: boolean
  readonly onSendToTrash: (user: AdministratorUserShowResponse) => void
  readonly onRemoveFromTrash: (user: AdministratorUserShowResponse) => void
  readonly onPermanentDelete: (user: AdministratorUserShowResponse) => void
}

export function ActionsCell(props: ActionsCellProps): React.JSX.Element {
  return (
    <RowActions
      label={m.users_user_actions_cell_user_actions()}
      rounded
    >
      <DropdownMenuItem
        className="cursor-pointer"
        render={
          <Link
            to="/users/$userId"
            params={{ userId: props.user._id }}
          />
        }
      >
        <EyeIcon data-icon="inline-start" />
        <span>{m.common_view()}</span>
      </DropdownMenuItem>

      {!props.user.trashed && (
        <DropdownMenuItem
          className="cursor-pointer"
          render={
            <Link
              to="/users/$userId/edit"
              params={{ userId: props.user._id }}
            />
          }
        >
          <PencilIcon data-icon="inline-start" />
          <span>{m.common_edit()}</span>
        </DropdownMenuItem>
      )}

      {!props.user.trashed && (
        <DropdownMenuItem
          className="cursor-pointer"
          disabled={props.isPending}
          onClick={() => props.onSendToTrash(props.user)}
        >
          <TrashIcon data-icon="inline-start" />
          <span>{m.common_move_to_trash()}</span>
        </DropdownMenuItem>
      )}

      {props.user.trashed && (
        <DropdownMenuItem
          className="cursor-pointer"
          disabled={props.isPending}
          onClick={() => props.onRemoveFromTrash(props.user)}
        >
          <ArchiveBoxIcon data-icon="inline-start" />
          <span>{m.common_restore()}</span>
        </DropdownMenuItem>
      )}

      {props.user.trashed && props.isMaster && (
        <DropdownMenuItem
          variant="destructive"
          className="cursor-pointer"
          onClick={() => props.onPermanentDelete(props.user)}
        >
          <TrashIcon data-icon="inline-start" />
          <span>{m.common_delete_permanently()}</span>
        </DropdownMenuItem>
      )}
    </RowActions>
  )
}
