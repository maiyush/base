import { useNavigate } from '@tanstack/react-router'
import type { NavigateOptions } from '@tanstack/react-router'
import React from 'react'

import { PageShell } from '#/components/common/page-shell'
import type { Merge } from '@lowcodejs/shared'

import { FormShellContext } from './form-shell-context'
import type { FormShellContextValue } from './form-shell-context'

export type FormShellProps = Merge<
  React.ComponentProps<typeof PageShell>,
  {
    readonly formId: string
    /** Where the back arrow and the discard lead. */
    readonly back: NavigateOptions
    readonly isPending?: boolean
    /**
     * Leave another way. The default is navigating to `back` with `replace`, which
     * is right for whoever goes back to a listing. The screen that goes back to another
     * place (the table data view, the history) passes its own.
     */
    readonly onBack?: () => void
    /**
     * Discard without leaving the screen — the case of the detail that toggles between view and
     * edit. Without this, discarding is going back.
     */
    readonly onDiscard?: () => void
  }
>

/**
 * Leave the form: navigate to `back` without stacking the form in the history.
 *
 * Exported because the mutation `onSuccess` leaves through the same path. The sidebar
 * is no longer this module's concern: whoever collapses it is the focus route
 * (`staticData.focus`), read by `_private/layout.tsx`.
 */
export function useFormShellBack(back: NavigateOptions): () => void {
  const navigate = useNavigate()

  return () => {
    void navigate({ replace: true, ...back })
  }
}

export function FormShell({
  formId,
  back,
  isPending = false,
  onBack,
  onDiscard,
  children,
  ...props
}: FormShellProps): React.JSX.Element {
  const defaultBack = useFormShellBack(back)
  const leave = onBack ?? defaultBack

  // Without `useMemo` the value is new on every key typed in the surrounding
  // form, and all the parts re-render along with the neighboring field.
  const value: FormShellContextValue = {
    formId,
    isPending,
    onBack: leave,
    onDiscard: onDiscard ?? leave,
  }

  return (
    <FormShellContext.Provider value={value}>
      <PageShell {...props}>{children}</PageShell>
    </FormShellContext.Provider>
  )
}
