import { TrashIcon } from '@phosphor-icons/react'
import * as React from 'react'

import type {
  ConfirmDialogProps,
  ConfirmHandle,
} from '#/components/common/confirm-dialog'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTrigger,
} from '#/components/ui/alert-dialog'
import { Button } from '#/components/ui/button'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

import type { PermanentDeleteContextValue } from './permanent-delete-context'
import { PermanentDeleteProvider } from './permanent-delete-context'
import {
  PermanentDeleteCancel,
  PermanentDeleteChallenge,
  PermanentDeleteConfirm,
  PermanentDeleteDescription,
  PermanentDeleteFooter,
  PermanentDeleteHeader,
  PermanentDeleteTitle,
  PermanentDeleteWarning,
} from './permanent-delete-parts'
import { useMathCaptcha } from './use-math-captcha'

export type PermanentDeleteConfirmDialogProps = Merge<
  React.ComponentProps<typeof AlertDialogTrigger>,
  {
    /** How many items go away; feeds `PermanentDeleteWarning`. */
    readonly itemsCount: number
    readonly isPending: boolean
    readonly onConfirm: (close: () => void) => void
    readonly testId?: string
    /**
     * Who opens it when there is no click. Same reason as the `ConfirmDialog`
     * `handle`: a trigger mounted in the same commit has no `onClick` yet, and
     * the caller's `ref.click()` opens nothing.
     */
    readonly handle?: ConfirmHandle
    /** Where focus goes on close; see `useMenuDialog` for the menu case. */
    readonly finalFocus?: ConfirmDialogProps['finalFocus']
    /** The alert parts. */
    readonly children: React.ReactNode
  }
>

/**
 * Permanent deletion confirmation, with a sum to answer first.
 *
 * It is an **AlertDialog** and not a Dialog (dialog-pattern, rule 18): it does
 * not close on outside click. Esc closes (cancels), as in the Base UI pattern. What sets it apart from `ConfirmDialog` is the captcha, and
 * that is why it has its own context instead of reusing that one.
 *
 * Composed: the text is markup and goes through a slot. What stays in props is
 * what the whole confirmation shares: the count, the pending state and the action.
 */
export function PermanentDeleteConfirmDialog({
  ref,
  handle,
  itemsCount,
  isPending,
  onConfirm,
  testId,
  finalFocus,
  children,
  ...rest
}: PermanentDeleteConfirmDialogProps): React.JSX.Element {
  return (
    <AlertDialog handle={handle}>
      {/* With `handle` and without `render` there is no trigger: the bare button
          stayed in the DOM of every row as an invisible, nameless focus stop (67 on /tables). */}
      {(!handle || rest.render) && (
        <AlertDialogTrigger
          {...rest}
          ref={ref}
        />
      )}
      <AlertDialogContent
        data-testid={testId}
        finalFocus={finalFocus}
      >
        {/*
          The captcha state lives in a component **internal** to the content, not
          in the root: the primitive only mounts the content when the alert opens, so
          the question renews itself on every open, without a `useEffect` keyed on
          `open`.
        */}
        <PermanentDeleteBody
          itemsCount={itemsCount}
          isPending={isPending}
          onConfirm={onConfirm}
        >
          {children}
        </PermanentDeleteBody>
      </AlertDialogContent>
    </AlertDialog>
  )
}

type PermanentDeleteBodyProps = {
  readonly itemsCount: number
  readonly isPending: boolean
  readonly onConfirm: (close: () => void) => void
  readonly children: React.ReactNode
}

function PermanentDeleteBody({
  itemsCount,
  isPending,
  onConfirm,
  children,
}: PermanentDeleteBodyProps): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const captcha = useMathCaptcha()
  const [answer, setAnswer] = React.useState('')

  const trimmed = answer.trim()
  const isCaptchaValid =
    trimmed.length > 0 && Number(trimmed) === captcha.expected

  // The dependency is `regenerate`, not `captcha`: `useMathCaptcha` returns a
  // new object literal on every render, so depending on it made this
  // `useCallback` (and the context `useMemo` right below) renew every time,
  // which is the same as having no memo at all. `regenerate` is a
  // `useCallback` with empty deps, and that one is stable.
  const { regenerate } = captcha
  const onRegenerate = (): void => {
    regenerate()
    setAnswer('')
  }

  const confirm = (): void => {
    if (!isCaptchaValid) return
    if (isPending) return
    onConfirm(close)
  }

  const value: PermanentDeleteContextValue = {
    itemsCount,
    isPending,
    question: captcha.question,
    answer,
    onAnswerChange: setAnswer,
    onRegenerate,
    isCaptchaValid,
    closeRef,
    confirm,
  }

  return (
    <PermanentDeleteProvider value={value}>{children}</PermanentDeleteProvider>
  )
}

type EmptyTrashDialogProps = {
  /** O titulo do dialog. */
  readonly title: string
  /** The description of what goes away; goes in `PermanentDeleteDescription`. */
  readonly children: React.ReactNode
  readonly testId: string
  readonly buttonTestId?: string
  /** Empty trash: the button is disabled, there is nothing to delete. */
  readonly disabled?: boolean
  readonly itemsCount?: number
  readonly isPending: boolean
  readonly onConfirm: (close: () => void) => void
}

/**
 * The lists' "Esvaziar lixeira": destructive button + the confirmation with
 * captcha. It was the same block in users, groups, menus, tables and rows,
 * changing only the text and the mutation.
 */
export function EmptyTrashDialog({
  title,
  children,
  testId,
  buttonTestId,
  disabled,
  itemsCount = 0,
  isPending,
  onConfirm,
}: EmptyTrashDialogProps): React.JSX.Element {
  return (
    <PermanentDeleteConfirmDialog
      render={
        <Button
          size="sm"
          data-testid={buttonTestId}
          variant="destructive"
          disabled={disabled}
        >
          <TrashIcon data-icon="inline-start" />
          <span>{m.kit_permanent_delete_confirm_dialog_empty_trash()}</span>
        </Button>
      }
      itemsCount={itemsCount}
      isPending={isPending}
      onConfirm={onConfirm}
      testId={testId}
    >
      <PermanentDeleteHeader>
        <PermanentDeleteTitle>{title}</PermanentDeleteTitle>
        <PermanentDeleteDescription>{children}</PermanentDeleteDescription>
      </PermanentDeleteHeader>
      <PermanentDeleteWarning />
      <PermanentDeleteChallenge />
      <PermanentDeleteFooter>
        <PermanentDeleteCancel />
        <PermanentDeleteConfirm>
          {m.common_delete_permanently()}
        </PermanentDeleteConfirm>
      </PermanentDeleteFooter>
    </PermanentDeleteConfirmDialog>
  )
}
