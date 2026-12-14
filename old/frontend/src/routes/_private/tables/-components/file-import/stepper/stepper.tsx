import React from 'react'

import { cn } from '#/lib/cn'
import type { Merge } from '@lowcodejs/shared'

import { StepperContext } from './stepper-context'
import type { StepperContextValue } from './stepper-context'

export type StepperProps = Merge<
  Omit<React.ComponentProps<'nav'>, 'children'>,
  Merge<
    Omit<StepperContextValue, 'total'>,
    {
      /** How many steps exist. It is what the last item uses to draw no line. */
      readonly total: number
      readonly children: React.ReactNode
    }
  >
>

/**
 * Steps bar.
 *
 * `total` comes through a prop, not from counting `children`: the child may be a
 * `map`, a fragment or come from another component, and `React.Children.count`
 * counts the wrong node in all those cases.
 */
export function Stepper({
  current,
  total,
  onNavigate,
  isReachable,
  children,
  className,
  ...rest
}: StepperProps): React.JSX.Element {
  const value: StepperContextValue = { current, total, onNavigate, isReachable }

  return (
    <StepperContext.Provider value={value}>
      <nav
        data-slot="stepper"
        className={cn('flex items-center', className)}
        {...rest}
      >
        <ol className="flex items-center gap-1 sm:gap-2">{children}</ol>
      </nav>
    </StepperContext.Provider>
  )
}
