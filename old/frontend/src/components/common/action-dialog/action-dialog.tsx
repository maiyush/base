import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { QueryKey } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import type React from 'react'
import { toast } from 'sonner'

import { ConfirmDialog } from '#/components/common/confirm-dialog'
import type {
  ConfirmDialogProps,
  ConfirmHandle,
} from '#/components/common/confirm-dialog'
import { PermanentDeleteConfirmDialog } from '#/components/common/permanent-delete-confirm-dialog'
import type { AlertDialogTrigger } from '#/components/ui/alert-dialog'
import { handleApiError } from '#/lib/handle-api-error'
import type { Merge, RowRawFilters } from '@lowcodejs/shared'

export type ActionDialogConfig = {
  readonly mutationFn: () => Promise<void>
  readonly invalidateKeys: ReadonlyArray<QueryKey>
  readonly toast: { readonly title: string; readonly description: string }
  // `params` carries the destination `$workspace`. The Router docs are
  // explicit: path params are not inherited from the current match, so whoever
  // navigates must pass them even if the workspace is already in the URL.
  readonly navigation?: {
    readonly to: string
    readonly params?: Record<string, string>
    readonly search: RowRawFilters
  }
  readonly errorContext: string
  readonly testId: string
  /** `false` for a reversible action (restore, resend). Destructive by default. */
  readonly destructive?: boolean
  /**
   * Permanent deletion: the alert becomes `PermanentDeleteConfirmDialog`, with the
   * same challenge as the list, and the parts become the `PermanentDelete*` ones.
   * The detail deleted permanently with a plain alert.
   */
  readonly permanent?: boolean
}

export type ActionDialogProps = Merge<
  React.ComponentProps<typeof AlertDialogTrigger>,
  {
    readonly config: ActionDialogConfig
    /** Who opens it without a trigger in the tree. See `createConfirmHandle`. */
    readonly handle?: ConfirmHandle
    /** Where focus goes on close; see `useMenuDialog` for the menu case. */
    readonly finalFocus?: ConfirmDialogProps['finalFocus']
    /** The alert parts: `ActionDialogHeader` and `ActionDialogFooter`. */
    readonly children: React.ReactNode
  }
>

/**
 * Confirmation of an action the **dialog itself** runs; that is what
 * sets it apart from `ConfirmDialog`, where the mutation belongs to the caller.
 *
 * It is an `AlertDialog` inside (through `ConfirmDialog`), not a `Dialog`: every action
 * here archives, restores or removes, and the alert does not close on outside click (Esc
 * closes, as in `ConfirmDialog`, and equals canceling). Before it was a `Dialog`, and on top of that with "Cancelar" painted
 * `destructive` and "Confirmar" neutral, exactly the opposite of what the color
 * should say.
 *
 * The `config` keeps the **behavior** — what to mutate, what to invalidate, what to
 * say in the toast, where to navigate. The **text** is markup, and markup goes through a
 * slot: title, description and button labels are the parts below, and no longer
 * five string fields inside the config.
 *
 * The parts are the `ConfirmDialog` ones, re-exported with the name from here: the
 * context the buttons read is its own, and a context of its own just to rename
 * would be one more provider with no state at all.
 */
export function ActionDialog({
  config,
  children,
  ...props
}: ActionDialogProps): React.JSX.Element {
  const queryClient = useQueryClient()

  const navigate = useNavigate()

  const mutation = useMutation({
    mutationFn: config.mutationFn,
    async onSuccess() {
      toast.success(config.toast.title, {
        description: config.toast.description,
      })

      // Leaves the screen **before** invalidating: the keys are prefixes (`.all`)
      // that cover the detail, and with the detail screen still mounted the
      // invalidation refetched the GET of the item just permanently deleted
      // (404 "nao encontrado" in the console, GRP/MENU/USR).
      if (config.navigation) {
        await navigate({
          to: config.navigation.to,
          replace: true,
          params: config.navigation.params,
          search: config.navigation.search,
        })
      }

      for (const key of config.invalidateKeys) {
        void queryClient.invalidateQueries({ queryKey: key })
      }
    },
    onError(error) {
      handleApiError(error, { context: config.errorContext })
    },
  })

  const onConfirm = (close: () => void): void => {
    mutation.mutate(undefined, { onSuccess: close })
  }

  if (config.permanent) {
    return (
      <PermanentDeleteConfirmDialog
        {...props}
        itemsCount={1}
        isPending={mutation.status === 'pending'}
        testId={config.testId}
        onConfirm={onConfirm}
      >
        {children}
      </PermanentDeleteConfirmDialog>
    )
  }

  return (
    <ConfirmDialog
      {...props}
      destructive={config.destructive}
      isPending={mutation.status === 'pending'}
      testId={config.testId}
      onConfirm={onConfirm}
    >
      {children}
    </ConfirmDialog>
  )
}
