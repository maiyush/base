import { CopyIcon, EyeIcon, PencilIcon, TrashIcon } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import type React from 'react'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogTitle,
} from '#/components/common/confirm-dialog'
import { Badge } from '#/components/ui/badge'
import { Button, buttonVariants } from '#/components/ui/button'
import { DialogClose } from '#/components/ui/dialog'
import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
} from '#/components/ui/progress'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { TableRowDropdownCell } from '../table-cells/table-row-dropdown-cell'

type KanbanRowSidebarProps = {
  readonly row: WorkspaceRowShowResponse
  readonly tableSlug: string
  readonly listField: WorkspaceFieldShowResponse | undefined
  readonly isEditingList: boolean
  readonly canEdit: boolean
  readonly canDelete: boolean
  readonly isMember: boolean
  readonly isTrashing: boolean
  readonly progress: number | null
  readonly creatorName: string
  readonly closeRef: React.RefObject<HTMLButtonElement | null>
  readonly onCancelSubscription: () => void
  readonly onDuplicate: () => void
  readonly onTrash: (closeConfirm: () => void) => void
}

/** The open card side column: actions, list, progress and creator. */
export function KanbanRowSidebar({
  row,
  tableSlug,
  listField,
  isEditingList,
  canEdit,
  canDelete,
  isMember,
  isTrashing,
  progress,
  creatorName,
  closeRef,
  onCancelSubscription,
  onDuplicate,
  onTrash,
}: KanbanRowSidebarProps): React.JSX.Element {
  return (
    <aside className="border-l bg-muted/30 p-4 flex flex-col gap-6 overflow-hidden">
      {/* No 'Adicionar ao card' block: it repeated the top quick bar
            buttons (Membros, Datas, Lista), which are the ones that open the editor. */}
      <div className="flex flex-col gap-3">
        <p className="text-xs uppercase text-muted-foreground">
          {m.common_actions()}
        </p>
        <Link
          to="/tables/$slug/row/$rowId"
          params={{ slug: tableSlug, rowId: row._id }}
          className={cn(
            buttonVariants({
              variant: 'outline',
              className: 'cursor-pointer',
            }),
          )}
          data-slot="button"
          data-testid="kanban-view-btn"
        >
          <EyeIcon data-icon="inline-start" />
          <span>{m.common_view()}</span>
        </Link>
        {canEdit && (
          <Link
            to="/tables/$slug/row/$rowId/edit"
            params={{ slug: tableSlug, rowId: row._id }}
            className={cn(
              buttonVariants({
                variant: 'outline',
                className: 'cursor-pointer',
              }),
            )}
            data-slot="button"
            data-testid="kanban-edit-btn"
          >
            <PencilIcon data-icon="inline-start" />
            <span>{m.common_edit()}</span>
          </Link>
        )}
        {isMember && (
          <Button
            type="button"
            variant="outline"
            onClick={onCancelSubscription}
            className="cursor-pointer"
          >
            {m.views_kanban_row_dialog_unsubscribe()}
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          data-testid="kanban-duplicate-btn"
          onClick={onDuplicate}
          className="cursor-pointer"
        >
          <CopyIcon data-icon="inline-start" />
          <span>{m.views_kanban_row_dialog_duplicate()}</span>
        </Button>
        {canDelete && (
          // With confirmation: the button sent the card to the trash on the
          // first click, with no way back from the board screen.
          <ConfirmDialog
            render={
              <Button
                type="button"
                variant="destructive"
                data-testid="kanban-delete-btn"
                className="cursor-pointer"
              >
                <TrashIcon data-icon="inline-start" />
                <span>{m.common_delete()}</span>
              </Button>
            }
            isPending={isTrashing}
            onConfirm={onTrash}
          >
            <ConfirmDialogHeader>
              <ConfirmDialogTitle>
                {m.views_kanban_row_dialog_move_card_trash()}
              </ConfirmDialogTitle>
              <ConfirmDialogDescription>
                {m.views_kanban_row_dialog_card_leaves_board_restore_tables()}
              </ConfirmDialogDescription>
            </ConfirmDialogHeader>
            <ConfirmDialogFooter>
              <ConfirmDialogCancel />
              <ConfirmDialogConfirm>{m.common_delete()}</ConfirmDialogConfirm>
            </ConfirmDialogFooter>
          </ConfirmDialog>
        )}
        {/* `closeRef` lives on the visible Fechar: it is what the programmatic
              `close()` (after delete/duplicate) triggers. */}
        <DialogClose
          render={
            <Button
              ref={closeRef}
              type="button"
              variant="outline"
              className="cursor-pointer"
            >
              {m.common_close()}
            </Button>
          }
        />
      </div>

      {listField && !isEditingList && (
        <div className="flex flex-col items-start gap-2">
          <p className="text-xs uppercase text-muted-foreground">
            {m.views_kanban_row_dialog_list()}
          </p>
          <TableRowDropdownCell
            row={row}
            field={listField}
          />
        </div>
      )}

      <div className="flex flex-col gap-2">
        <p className="text-xs uppercase text-muted-foreground">
          {m.views_kanban_row_dialog_progress()}
        </p>
        <div className="flex items-center gap-2">
          <Badge variant="outline">{progress ?? 0}%</Badge>
          <Progress
            value={progress ?? 0}
            aria-label={m.views_kanban_row_dialog_progress()}
            className="flex-1"
          >
            <ProgressTrack className="h-2">
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
        </div>
      </div>

      <div className="flex flex-col items-start gap-2">
        <p className="text-xs uppercase text-muted-foreground">
          {m.views_kanban_row_dialog_creator()}
        </p>
        <Badge variant="outline">{creatorName}</Badge>
      </div>
    </aside>
  )
}
