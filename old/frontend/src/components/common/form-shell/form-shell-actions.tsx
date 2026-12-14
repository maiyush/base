import React from 'react'

import { PageShellFooter } from '#/components/common/page-shell'
import { SubmitButton } from '#/components/common/submit-button'
import { Button } from '#/components/ui/button'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

import { useFormShellContext } from './form-shell-context'

/** The width and the cursor of the two footer buttons. */
const ACTION_CLASS =
  'disabled:cursor-not-allowed px-2 cursor-pointer max-w-40 w-full'

export type FormShellFooterProps = Merge<
  React.ComponentProps<typeof PageShellFooter>,
  {
    /** Default: discard and save. The off-pattern screen writes its own. */
    readonly children?: React.ReactNode
  }
>

export function FormShellFooter({
  children,
  className,
  ...props
}: FormShellFooterProps): React.JSX.Element {
  let content = children
  if (!children) {
    content = (
      <>
        <FormShellDiscard />
        <FormShellSubmit />
      </>
    )
  }

  return (
    <PageShellFooter
      data-slot="form-shell-footer"
      // `justify-end` stays in the same `className` on purpose: the screen that
      // needs to align left writes `justify-start` and twMerge resolves it,
      // without a second class prop for the inner div.
      className={cn('bg-sidebar flex justify-end gap-2', className)}
      {...props}
    >
      {content}
    </PageShellFooter>
  )
}

/**
 * `Omit` before `Merge`: `Merge` is a mapped type over `A & B`, and
 * `children: X` with `children?: X` intersect back into required.
 */
export type FormShellDiscardProps = Merge<
  Omit<React.ComponentProps<typeof Button>, 'children'>,
  {
    readonly children?: React.ReactNode
    /**
     * Adds to the context `isPending`.
     *
     * It exists for the screen whose form lives in a component **below** the
     * provider: the `FormShell` above has no way to know the mutation is in
     * flight, and without this the button does not disable.
     */
    readonly pending?: boolean
  }
>

export function FormShellDiscard({
  children = m.common_cancel(),
  className,
  pending = false,
  ...props
}: FormShellDiscardProps): React.JSX.Element {
  const { isPending, onDiscard } = useFormShellContext('FormShellDiscard')

  return (
    <Button
      data-slot="form-shell-discard"
      type="button"
      variant="outline"
      size="sm"
      className={cn(ACTION_CLASS, className)}
      disabled={isPending || pending}
      onClick={onDiscard}
      {...props}
    >
      <span>{children}</span>
    </Button>
  )
}

export type FormShellSubmitProps = FormShellDiscardProps

export function FormShellSubmit({
  children = m.common_save(),
  className,
  disabled = false,
  pending = false,
  onPointerDown,
  ...props
}: FormShellSubmitProps): React.JSX.Element {
  const { formId, isPending } = useFormShellContext('FormShellSubmit')
  const inFlight = isPending || pending

  // The field being edited hands over its value before the submit: the rich
  // editor only emits on blur or after a 300 ms debounce, and the click did not
  // take the focus from it, so "Criar" right after typing validated an empty
  // value and the error flashed and vanished with nothing sent (MENU-01).
  function handlePointerDown(
    event: Parameters<NonNullable<FormShellSubmitProps['onPointerDown']>>[0],
  ): void {
    const active = document.activeElement
    if (active instanceof HTMLElement) active.blur()
    onPointerDown?.(event)
  }

  return (
    <SubmitButton
      data-slot="form-shell-submit"
      // `form=` is what makes the click reach the content `<form>`, which lives
      // on another branch of the tree. Without it the button would need an `onValid`.
      form={formId}
      size="sm"
      className={cn(ACTION_CLASS, className)}
      pending={inFlight}
      disabled={disabled}
      onPointerDown={handlePointerDown}
      {...props}
    >
      <span>{children}</span>
    </SubmitButton>
  )
}
