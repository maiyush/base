import type React from 'react'
import type { FieldValues, Path, UseFormReturn } from 'react-hook-form'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from '#/components/ui/dialog'
import { Spinner } from '#/components/ui/spinner'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import type { DialogHandle } from '#/lib/dialog-handle'
import { applyHTTPErrorToForm } from '#/lib/form-errors'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

/**
 * The shell of the channel and password dialogs: optional trigger + content. The
 * form goes as a child and only mounts open, so it is born from the record and
 * resets on close.
 */
export function FormDialog({
  ref,
  handle,
  children,
  ...rest
}: Merge<
  React.ComponentProps<typeof DialogTrigger>,
  {
    /** Who opens it without a click (edit through the menu or the row). See `lib/dialog-handle`. */
    handle?: DialogHandle
    children: React.ReactNode
  }
>): React.JSX.Element {
  return (
    <Dialog handle={handle}>
      {/* With `handle` and without `render` there is no trigger: no bare button. */}
      {(!handle || rest.render) && (
        <DialogTrigger
          {...rest}
          ref={ref}
        />
      )}
      <DialogContent>{children}</DialogContent>
    </Dialog>
  )
}

/** Cancel + submit, with the spinner while the mutation runs. */
export function FormDialogFooter({
  closeRef,
  pending,
  submitLabel,
}: {
  closeRef: React.RefObject<HTMLButtonElement | null>
  pending: boolean
  submitLabel: string
}): React.JSX.Element {
  return (
    <DialogFooter>
      <DialogClose
        render={
          <Button
            ref={closeRef}
            type="button"
            variant="outline"
          />
        }
      >
        {m.common_cancel()}
      </DialogClose>
      <Button
        type="submit"
        disabled={pending}
      >
        {pending && <Spinner data-icon="inline-start" />}
        {submitLabel}
      </Button>
    </DialogFooter>
  )
}

/**
 * `useDismissableDialog` plus the submit callbacks: success notifies and closes,
 * an error goes back to the field that caused it. Channel and password repeated both blocks
 * in create and edit, changing only the text.
 */
export function useFormDialogSubmit<TFieldValues extends FieldValues>(
  form: UseFormReturn<TFieldValues>,
  fields: ReadonlyArray<Path<TFieldValues>>,
): {
  closeRef: React.RefObject<HTMLButtonElement | null>
  callbacks: (
    success: string,
    context: string,
  ) => { onSuccess: () => void; onError: (error: unknown) => void }
} {
  const { closeRef, close } = useDismissableDialog()
  return {
    closeRef,
    callbacks: (success, context) => ({
      onSuccess: (): void => {
        toast.success(success)
        close()
      },
      onError: (error) =>
        applyHTTPErrorToForm({ form, error, fields, context }),
    }),
  }
}
