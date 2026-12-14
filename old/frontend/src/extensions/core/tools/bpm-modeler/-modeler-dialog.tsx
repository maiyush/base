import React from 'react'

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
import { Skeleton } from '#/components/ui/skeleton'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { detached } from '#/lib/detached'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

type ModelerDialogProps<TValue> = Merge<
  React.ComponentProps<typeof DialogTrigger>,
  {
    title: string
    description: React.ReactNode
    saveLabel: string
    /** The current editor value; `null` keeps the dialog open. */
    read: () => TValue | null | Promise<TValue | null>
    onSave: (value: TValue) => void
    /** The bpmn.io `React.lazy` canvas (DMN or form-js). */
    children: React.ReactNode
  }
>

/**
 * The shell of the bpmn.io editors in a dialog (DMN decision and userTask
 * form). Trigger-forward and uncontrolled (dialog-pattern); the content mounts
 * only when open, so the editor reads the value once and goes away on close.
 */
export function ModelerDialog<TValue>({
  ref,
  title,
  description,
  saveLabel,
  read,
  onSave,
  children,
  ...rest
}: ModelerDialogProps<TValue>): React.JSX.Element {
  return (
    <Dialog>
      <DialogTrigger
        {...rest}
        ref={ref}
      />
      <DialogContent className="sm:max-w-5xl">
        <ModelerDialogContent
          title={title}
          description={description}
          saveLabel={saveLabel}
          read={read}
          onSave={onSave}
        >
          {children}
        </ModelerDialogContent>
      </DialogContent>
    </Dialog>
  )
}

function ModelerDialogContent<TValue>({
  title,
  description,
  saveLabel,
  read,
  onSave,
  children,
}: Pick<
  ModelerDialogProps<TValue>,
  'title' | 'description' | 'saveLabel' | 'read' | 'onSave' | 'children'
>): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()

  async function handleSave(): Promise<void> {
    const value = await read()
    if (!value) return
    onSave(value)
    close()
  }

  return (
    <React.Fragment>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <div className="grid flex-1 auto-rows-min gap-6">
        <React.Suspense
          fallback={<Skeleton className="h-panel min-h-80 w-full" />}
        >
          {children}
        </React.Suspense>
      </div>
      <DialogFooter>
        <Button
          type="button"
          onClick={detached(handleSave)}
        >
          {saveLabel}
        </Button>
        <DialogClose
          render={
            <Button
              ref={closeRef}
              variant="outline"
              type="button"
            >
              {m.common_cancel()}
            </Button>
          }
        />
      </DialogFooter>
    </React.Fragment>
  )
}
