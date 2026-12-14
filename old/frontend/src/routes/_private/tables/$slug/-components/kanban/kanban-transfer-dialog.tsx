import { ArrowRightIcon, WarningIcon } from '@phosphor-icons/react'
import { useQueryClient } from '@tanstack/react-query'
import * as React from 'react'
import { toast } from 'sonner'

import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import { ScrollArea } from '#/components/ui/scroll-area'
import { Spinner } from '#/components/ui/spinner'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useTableRowsBulkMoveListMutation } from '#/integrations/tanstack-query/mutations/row'
import { badgeStyleFromColor } from '#/lib/chip-color'
import { detached } from '#/lib/detached'
import type { DialogHandle } from '#/lib/dialog-handle'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

/** A candidate target column, with the count the screen already computed. */
export type TransferTarget = {
  /** `null` is the "Sem lista" lane. */
  readonly id: string | null
  readonly label: string
  readonly color: string | null
  readonly count: number
}

type TransferContentProps = {
  readonly tableSlug: string
  /** The source column, or `null` while none was chosen. */
  readonly source: TransferTarget | null
  readonly targets: ReadonlyArray<TransferTarget>
}

type KanbanTransferDialogProps = Merge<
  React.ComponentProps<typeof DialogTrigger>,
  Merge<
    TransferContentProps,
    {
      /**
       * Who opens it, when there is no user click: the column menu picks the
       * source and the board opens the dialog through an effect. See `createDialogHandle`
       * in `lib/dialog-handle`.
       */
      readonly handle?: DialogHandle
    }
  >
>

/**
 * Transfer every card of a column to another.
 *
 * Two things must be in plain sight for whoever confirms, because they cannot be
 * found out later: **automations do not run** (otherwise a column of forty
 * cards becomes forty e-mails) and the operation **does not undo itself** — the way
 * back is to transfer again, in the other direction.
 */
export function KanbanTransferDialog({
  ref,
  handle,
  tableSlug,
  source,
  targets,
  ...rest
}: KanbanTransferDialogProps): React.JSX.Element {
  return (
    <Dialog handle={handle}>
      {/* Opened through `handle`: no trigger to render. */}
      {!handle && (
        <DialogTrigger
          {...rest}
          ref={ref}
        />
      )}
      <DialogContent className="sm:max-w-md">
        <KanbanTransferContent
          tableSlug={tableSlug}
          source={source}
          targets={targets}
        />
      </DialogContent>
    </Dialog>
  )
}

function KanbanTransferContent({
  tableSlug,
  source,
  targets,
}: TransferContentProps): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const queryClient = useQueryClient()
  const move = useTableRowsBulkMoveListMutation()

  const handleTransfer = async (to: TransferTarget): Promise<void> => {
    if (!source) return

    try {
      const result = await move.mutateAsync({
        slug: tableSlug,
        from: source.id,
        to: to.id,
      })

      await invalidateResources(queryClient, [['rowLists', tableSlug]])

      close()

      // The number that comes back is what actually changed, not what the screen counted:
      // a card the user cannot write stays where it is, and saying "40
      // moved" when it was 37 hides exactly what they need to know.
      const parts = [
        m.views_kanban_transfer_dialog_moved_to({
          count: result.moved,
          list: to.label,
        }),
      ]
      if (result.skipped > 0) {
        parts.push(
          m.views_kanban_transfer_dialog_skipped({ count: result.skipped }),
        )
      }
      if (result.remaining > 0) {
        parts.push(
          m.views_kanban_transfer_dialog_remaining({ count: result.remaining }),
        )
      }

      toast.success(m.views_kanban_transfer_dialog_cards_transferred(), {
        description: parts.join(' · '),
      })
    } catch {
      toast.error(m.views_kanban_transfer_dialog_could_not_transfer(), {
        description: m.views_kanban_transfer_dialog_board_stays(),
      })
    }
  }

  return (
    <React.Fragment>
      <DialogHeader>
        <DialogTitle>
          {m.views_kanban_transfer_dialog_transfer_cards()}
        </DialogTitle>
        <DialogDescription>
          {m.views_kanban_transfer_dialog_move_from({
            count: source?.count ?? 0,
          })}{' '}
          <strong>{source?.label}</strong>{' '}
          {m.views_kanban_transfer_dialog_to_chosen_list()}
        </DialogDescription>
      </DialogHeader>

      <div className="grid flex-1 auto-rows-min gap-6">
        <Alert variant="warning">
          <WarningIcon />
          <AlertDescription>
            <p>
              {m.views_kanban_transfer_dialog_card_automations()}{' '}
              <strong>{m.views_kanban_transfer_dialog_do_not_run()}</strong>{' '}
              {m.views_kanban_transfer_dialog_operation_board_reorganization()}
            </p>
          </AlertDescription>
        </Alert>

        <ScrollArea className="max-h-[45vh]">
          <div className="grid content-start gap-1.5">
            {targets.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {m.views_kanban_transfer_dialog_there_no_other_list_transfer()}
              </p>
            )}

            {targets.map((target) => {
              const isMoving =
                move.isPending && move.variables?.to === target.id
              return (
                <Button
                  key={target.id ?? '__sem_lista__'}
                  type="button"
                  variant="outline"
                  className="h-auto w-full justify-between gap-3 whitespace-normal rounded-lg p-3 text-left font-normal hover:bg-accent"
                  disabled={move.isPending}
                  onClick={detached(() => handleTransfer(target))}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {isMoving && <Spinner data-icon="inline-start" />}
                    {!isMoving && (
                      <ArrowRightIcon
                        data-icon="inline-start"
                        className="text-muted-foreground"
                      />
                    )}
                    <Badge
                      variant="outline"
                      className="truncate"
                      style={badgeStyleFromColor(target.color)}
                    >
                      {target.label}
                    </Badge>
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums shrink-0">
                    {m.views_kanban_transfer_dialog_card_count({
                      count: target.count,
                    })}
                  </span>
                </Button>
              )
            })}
          </div>
        </ScrollArea>
      </div>

      <DialogFooter>
        <DialogClose
          render={
            <Button
              ref={closeRef}
              type="button"
              variant="outline"
            >
              {m.common_cancel()}
            </Button>
          }
        />
      </DialogFooter>
    </React.Fragment>
  )
}
