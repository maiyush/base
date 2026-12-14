import type { QueryClient, UseMutationOptions } from '@tanstack/react-query'
import type React from 'react'
import { toast } from 'sonner'

import { SubmitButton } from '#/components/common/submit-button'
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
import type { HTTPError } from '#/integrations/tanstack-query/http'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import type { DialogHandle } from '#/lib/dialog-handle'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

/**
 * What the three workspace dialogs (new, import, edit) drew the same:
 * the shell with header and the Cancel + submit footer. And the end of the workspace
 * mutations, which also serves the listing actions.
 */

type WorkspaceDialogProps = Merge<
  React.ComponentProps<typeof DialogTrigger>,
  {
    readonly title: string
    readonly description: React.ReactNode
    /** Opens without a trigger in the tree (e.g. a menu item); no empty `DialogTrigger`. */
    readonly handle?: DialogHandle
    /** The form, in an inner component: it only mounts with the dialog open. */
    readonly body: React.ReactNode
  }
>

/**
 * The component **is** the trigger (the project single Dialog pattern); the content
 * lives as a sibling inside `Dialog`, and Base UI only mounts it when it opens, so
 * the form initializes itself and resets on close.
 */
export function WorkspaceDialog({
  ref,
  title,
  description,
  handle,
  body,
  ...rest
}: WorkspaceDialogProps): React.JSX.Element {
  return (
    <Dialog handle={handle}>
      {!handle && (
        <DialogTrigger
          {...rest}
          ref={ref}
        />
      )}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {body}
      </DialogContent>
    </Dialog>
  )
}

/**
 * The footer inside the dialog `<form>`: the submit is `type="submit"`, so
 * Enter on a field submits and the resolver validation runs before the mutation.
 */
export function WorkspaceDialogFooter({
  closeRef,
  isPending,
  disabled,
  testId,
  children,
}: {
  readonly closeRef: React.RefObject<HTMLButtonElement | null>
  readonly isPending: boolean
  readonly disabled: boolean
  readonly testId: string
  /** The submit label. */
  readonly children: React.ReactNode
}): React.JSX.Element {
  return (
    <DialogFooter>
      <DialogClose
        render={
          <Button
            type="button"
            variant="outline"
            ref={closeRef}
          />
        }
      >
        {m.common_cancel()}
      </DialogClose>
      <SubmitButton
        pending={isPending}
        disabled={disabled}
        data-testid={testId}
      >
        {children}
      </SubmitButton>
    </DialogFooter>
  )
}

/**
 * Saved: the workspaces list is read again and the toast notifies; failed, the
 * `handleApiError` with the context. The dialogs pass `close`; the row actions
 * have nothing to close.
 */
export function workspacesChanged<TData, TPayload>(
  message: (data: TData) => string,
  errorContext: string,
  close?: () => void,
): Pick<
  UseMutationOptions<TData, HTTPError, TPayload>,
  'onSuccess' | 'onError'
> {
  return {
    async onSuccess(
      data,
      _variables,
      _onMutateResult,
      { client },
    ): Promise<void> {
      await workspaceSaved(client, message(data), close)
    },
    onError(error): void {
      handleApiError(error, { context: errorContext })
    },
  }
}

/** A workspace was written: the list is read again and the toast says so. */
export async function workspaceSaved(
  client: QueryClient,
  message: string,
  close?: () => void,
): Promise<void> {
  await invalidateResources(client, [['workspaceLists']])
  toast.success(message)
  close?.()
}
