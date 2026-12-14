import { CheckIcon } from '@phosphor-icons/react'
import React from 'react'

import { Button } from '#/components/ui/button'
import { Separator } from '#/components/ui/separator'
import { cn } from '#/lib/cn'
import { resolveStepState } from '#/lib/progress'
import type { StepState } from '#/lib/progress'

import { useStepperContext } from './stepper-context'

/**
 * The class of each state, in a map and not an `if` chain: they are three cases
 * discriminated by `state`, which is exactly the trigger of rule 6.
 */
const CIRCLE_BY_STATE = {
  completed: 'border-primary bg-primary text-primary-foreground',
  active: 'border-primary text-primary ring-[3px] ring-primary/20',
  pending: 'border-muted-foreground/25 text-muted-foreground/60',
} as const satisfies Record<StepState, string>

const LABEL_BY_STATE = {
  completed: 'text-muted-foreground',
  active: 'font-semibold text-foreground',
  pending: 'text-muted-foreground/60',
} as const satisfies Record<StepState, string>

export type StepperStepProps = {
  /** Step position, 0-based. Matches the `<Stepper>` `current`. */
  readonly index: number
  readonly label: string
}

export function StepperStep({
  index,
  label,
}: StepperStepProps): React.JSX.Element {
  const { current, total, onNavigate, isReachable } =
    useStepperContext('StepperStep')

  const state = resolveStepState(index, current)
  const isLast = index === total - 1

  let reachable = Boolean(onNavigate)
  if (onNavigate && isReachable) reachable = isReachable(index)

  const circle = (
    <span
      className={cn(
        'flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold transition-colors',
        CIRCLE_BY_STATE[state],
      )}
    >
      {state === 'completed' && <CheckIcon className="size-3.5 stroke-[3]" />}
      {state !== 'completed' && index + 1}
    </span>
  )

  // Below `lg` only the current step shows the name; the others keep only the
  // number on screen, but the name still goes to the screen reader (sr-only).
  let labelVisibility = 'sr-only lg:not-sr-only'
  if (state === 'active') labelVisibility = 'whitespace-nowrap'

  const text = (
    <span
      className={cn(
        'text-xs tracking-wide transition-colors',
        labelVisibility,
        LABEL_BY_STATE[state],
      )}
    >
      {label}
    </span>
  )

  return (
    <li
      data-slot="stepper-step"
      data-state={state}
      className="flex items-center gap-1 sm:gap-2"
    >
      {/* `aria-current` on the item, not on the button: the step stays the
          current step even when the stepper is just an indicator and does not navigate. */}
      {!onNavigate && (
        <span
          aria-current={(state === 'active' && 'step') || undefined}
          className="flex items-center gap-2"
        >
          {circle}
          {text}
        </span>
      )}

      {onNavigate && (
        <Button
          variant="ghost"
          disabled={!reachable}
          aria-current={(state === 'active' && 'step') || undefined}
          data-testid={'stepper-step-'.concat(String(index))}
          onClick={() => onNavigate(index)}
          className="h-auto gap-2 rounded-md px-1.5 py-1 font-normal hover:text-inherit sm:px-2"
        >
          {circle}
          {text}
        </Button>
      )}

      {!isLast && (
        // Below `sm` the numbers sit side by side without the line: with it
        // the five steps passed 360 px (`frontend.md` §10.4).
        <Separator className="max-sm:hidden sm:data-[orientation=horizontal]:w-8" />
      )}
    </li>
  )
}
