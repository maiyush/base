import { useNavigate } from '@tanstack/react-router'
import type * as React from 'react'

import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { SETUP_STEP_LABELS } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'

/**
 * `blocked` comes from the query string, so the key is any string — and the
 * `SETUP_STEP_LABELS` `as const` literal does not accept a `string` index.
 * The widened view solves that once, at module level, instead of spreading the
 * copy on every render.
 */
const STEP_LABELS: Readonly<Record<string, () => string>> = SETUP_STEP_LABELS

type BlockedDialogProps = {
  readonly blocked?: string
}

export function BlockedDialog({
  blocked,
}: BlockedDialogProps): React.JSX.Element | null {
  const navigate = useNavigate()

  if (!blocked) return null

  const label = STEP_LABELS[blocked]?.() ?? blocked

  function handleClose(): void {
    void navigate({ to: '.', search: {} })
  }

  return (
    // Base UI concentrates closing in the Root `onOpenChange`: Esc, outside
    // click and the button arrive here as `reason`, in place of the separate handlers
    // Radix exposed on Content.
    <Dialog
      defaultOpen
      onOpenChange={(open) => {
        if (!open) handleClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {m.setup_blocked_dialog_step_not_available()}
          </DialogTitle>
          <DialogDescription>
            {m.setup_blocked_dialog_step_cannot_accessed_yet_complete({
              label,
            })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button />}>
            {m.setup_blocked_dialog_got()}
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
