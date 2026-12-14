import React from 'react'

import { useRequiredContext } from '#/hooks/use-required-context'

export type StepperContextValue = {
  /** Index of the step the user is on, 0-based. */
  readonly current: number
  /** How many steps `<Stepper>` got, so the last one draws no line. */
  readonly total: number
  /**
   * Go to a step. Missing when the stepper is just an indicator — it is what
   * decides whether the item becomes a `<button>` or a `<span>`.
   */
  readonly onNavigate?: (index: number) => void
  /**
   * Whether the step is reachable by click. Without this every step is clickable, and
   * skipping a step over the validation becomes one click away.
   */
  readonly isReachable?: (index: number) => boolean
}

export const StepperContext = React.createContext<StepperContextValue | null>(
  null,
)

export function useStepperContext(consumer: string): StepperContextValue {
  return useRequiredContext(StepperContext, consumer, 'Stepper')
}
