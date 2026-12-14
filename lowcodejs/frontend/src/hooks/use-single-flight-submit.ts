import React from 'react'

/**
 * A form submit that runs one at a time. A double click starts both submits
 * before the render that turns `isPending` on (validation is async), so a guard
 * on the rendered value let the second POST through (GRP-01, MENU-01, USR-01,
 * FLD-01e). The ref closes the gate on the first call, synchronously, until it
 * settles; a blocked call still prevents the native form submission.
 */
export function useSingleFlightSubmit(
  submit: (event?: React.BaseSyntheticEvent) => Promise<void>,
  busy = false,
): (event?: React.BaseSyntheticEvent) => Promise<void> {
  const inFlightRef = React.useRef(false)

  return async function guarded(event) {
    if (inFlightRef.current || busy) {
      event?.preventDefault()
      return
    }
    inFlightRef.current = true
    try {
      await submit(event)
    } finally {
      inFlightRef.current = false
    }
  }
}
