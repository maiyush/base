import {
  ArchiveBoxIcon,
  FlowArrowIcon,
  PencilIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import React from 'react'

import { RowActions } from '#/components/common/row-actions'
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '#/components/ui/dropdown-menu'
import type { BpmProcess } from '#/integrations/tanstack-query/queries/extensions/core'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

import { toView } from './-search'

/** What the grid knows and the cells need; the actions column passes it whole. */
export type ProcessActions = {
  isTrashView: boolean
  isPending: boolean
  onTrash: (process: BpmProcess) => void
  onRestore: (process: BpmProcess) => void
  onDelete: (process: BpmProcess) => void
}

type Props = Merge<ProcessActions, { process: BpmProcess }>

/**
 * The row `...`, in the common list shell (`RowActions`). The
 * confirmations live in the grid (dynamic target through handle + nonce), as in
 * users; here it only requests. The trigger keeps the name and the `data-testid` the
 * e2e looks for.
 */
export function ProcessActionsCell({
  process,
  isTrashView,
  isPending,
  onTrash,
  onRestore,
  onDelete,
}: Props): React.JSX.Element {
  return (
    <RowActions
      label={m.bpm_process_actions_cell_process_actions()}
      triggerLabel={m.bpm_process_actions_cell_process_actions()}
      triggerTestId={`bpm-actions-${process._id}`}
      contentClassName="w-52"
    >
      {!isTrashView && (
        <React.Fragment>
          <DropdownMenuItem render={<Link {...toView('edit', process._id)} />}>
            <PencilIcon data-icon="inline-start" />
            {m.common_edit()}
          </DropdownMenuItem>
          <DropdownMenuItem
            render={<Link {...toView('mapping', process._id)} />}
          >
            <FlowArrowIcon data-icon="inline-start" />
            {m.bpm_process_actions_cell_map()}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={isPending}
            onClick={() => onTrash(process)}
          >
            <ArchiveBoxIcon data-icon="inline-start" />
            {m.common_move_to_trash()}
          </DropdownMenuItem>
        </React.Fragment>
      )}
      {isTrashView && (
        <React.Fragment>
          <DropdownMenuItem
            disabled={isPending}
            onClick={() => onRestore(process)}
          >
            <ArchiveBoxIcon
              data-icon="inline-start"
              className="rotate-180"
            />
            {m.common_restore()}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            disabled={isPending}
            onClick={() => onDelete(process)}
          >
            <TrashIcon data-icon="inline-start" />
            {m.common_delete_permanently()}
          </DropdownMenuItem>
        </React.Fragment>
      )}
    </RowActions>
  )
}
