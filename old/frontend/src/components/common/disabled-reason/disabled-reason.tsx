import type React from 'react'

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'

type DisabledReasonProps = {
  /** Why the control is disabled; falsy draws only the child. */
  readonly reason?: string | false | null
  readonly children: React.ReactNode
}

/**
 * Tooltip with the reason of a disabled button.
 *
 * A disabled button gets neither hover nor focus (`pointer-events-none`), so
 * neither the `title` nor a Tooltip on it shows. The trigger is a focusable `span`
 * around it, which gets the events in place of the button.
 */
export function DisabledReason({
  reason,
  children,
}: DisabledReasonProps): React.JSX.Element {
  if (!reason) return <>{children}</>

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          // The disabled button leaves the tab order: the span takes its place
          // for the keyboard, as a disabled button that explains the reason.
          <span
            data-slot="disabled-reason"
            role="button"
            aria-disabled="true"
            tabIndex={0}
            className="inline-flex"
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{reason}</TooltipContent>
    </Tooltip>
  )
}
