import * as React from 'react'

import { useRequiredContext } from '#/hooks/use-required-context'

/**
 * What the whole confirmation shares.
 *
 * The captcha is the state that sets this dialog apart from `ConfirmDialog`: the
 * typed answer lives here because the part that asks (`PermanentDeleteChallenge`)
 * and the part that checks it (`PermanentDeleteConfirm`) are siblings, and
 * passing validity from one to the other by prop would force the screen in
 * between to carry it.
 */
export type PermanentDeleteContextValue = {
  /** How many items go away. Zero hides the count in the warning. */
  readonly itemsCount: number
  readonly isPending: boolean
  /** The question on screen, already formatted ("7 + 2"). */
  readonly question: string
  readonly answer: string
  readonly onAnswerChange: (value: string) => void
  /** Swaps the question and clears the answer. */
  readonly onRegenerate: () => void
  /** `false` keeps the confirm button disabled. */
  readonly isCaptchaValid: boolean
  /** Anchored on the visible Cancel; see `useDismissableDialog`. */
  readonly closeRef: React.RefObject<HTMLButtonElement | null>
  /** The screen's `onConfirm`, already tied to `close` and guarded by the captcha. */
  readonly confirm: () => void
}

const PermanentDeleteContext =
  React.createContext<PermanentDeleteContextValue | null>(null)

export const PermanentDeleteProvider = PermanentDeleteContext.Provider

export function usePermanentDeleteContext(
  consumer: string,
): PermanentDeleteContextValue {
  return useRequiredContext(
    PermanentDeleteContext,
    consumer,
    'PermanentDeleteConfirmDialog',
  )
}
