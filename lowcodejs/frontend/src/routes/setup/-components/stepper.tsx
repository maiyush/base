import { CheckIcon } from '@phosphor-icons/react'
import type * as React from 'react'

import { Separator } from '#/components/ui/separator'
import { SETUP_STEPS } from '#/lib/entity'
import { SETUP_STEP_LABELS } from '#/lib/labels'
import { resolveStepState } from '#/lib/progress'
import { m } from '#/paraglide/messages.js'
import type { SetupStep } from '@lowcodejs/shared'

type StepperProps = {
  readonly currentStep: SetupStep
}

export function Stepper({ currentStep }: StepperProps): React.JSX.Element {
  const currentIndex = SETUP_STEPS.indexOf(currentStep)

  return (
    <nav
      aria-label={m.setup_stepper_setup_progress()}
      className="flex items-center justify-between"
    >
      {SETUP_STEPS.map((step, index) => {
        const state = resolveStepState(index, currentIndex)
        const isLast = index === SETUP_STEPS.length - 1
        let ariaCurrent: 'step' | undefined
        if (state === 'active') ariaCurrent = 'step'

        return (
          <div
            key={step}
            data-state={state}
            aria-current={ariaCurrent}
            className="group/step flex flex-1 items-center"
          >
            <div className="flex flex-col items-center gap-1.5">
              <div className="flex size-8 sm:size-9 items-center justify-center rounded-full text-xs sm:text-sm font-semibold transition duration-300 group-data-[state=completed]/step:bg-brand-blue-dark group-data-[state=completed]/step:text-white group-data-[state=completed]/step:shadow-sm group-data-[state=active]/step:bg-brand-orange group-data-[state=active]/step:text-white group-data-[state=active]/step:ring-[3px] group-data-[state=active]/step:ring-brand-orange/30 group-data-[state=active]/step:shadow-sm group-data-[state=pending]/step:border-2 group-data-[state=pending]/step:border-muted-foreground/20 group-data-[state=pending]/step:bg-transparent group-data-[state=pending]/step:text-muted-foreground/50">
                {state === 'completed' && (
                  <CheckIcon className="size-4 stroke-[3]" />
                )}
                {state !== 'completed' && index + 1}
              </div>
              <span className="hidden text-caption font-medium tracking-wide uppercase sm:block transition-colors duration-300 group-data-[state=completed]/step:text-brand-blue-dark group-data-[state=active]/step:text-foreground group-data-[state=pending]/step:text-muted-foreground/50">
                {SETUP_STEP_LABELS[step]()}
              </span>
            </div>

            {!isLast && (
              <div className="mx-1 flex-1 sm:mx-3">
                <Separator className="transition-colors duration-500 group-data-[state=completed]/step:bg-brand-blue-dark/40" />
              </div>
            )}
          </div>
        )
      })}
    </nav>
  )
}
