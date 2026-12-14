import React from 'react'

import { useRequiredContext } from '#/hooks/use-required-context'

/** Mode of a detail form: read-only or edit. */
export type FormMode = 'show' | 'edit'

export type FormShellContextValue = {
  /**
   * The `<form>` `id`, what the save button points to in the `form=` attribute.
   *
   * The submit lives in the footer and the `<form>` in the scrolling content: they are separate
   * branches of the tree, and `form=` is the only way for the click to reach the
   * form without handing an `onValid` back to each screen.
   */
  readonly formId: string
  readonly isPending: boolean
  /** The header arrow: leaves the screen. */
  readonly onBack: () => void
  /** The discard button: by default the same as going back. */
  readonly onDiscard: () => void
}

export const FormShellContext =
  React.createContext<FormShellContextValue | null>(null)

export function useFormShellContext(consumer: string): FormShellContextValue {
  return useRequiredContext(FormShellContext, consumer, 'FormShell')
}
