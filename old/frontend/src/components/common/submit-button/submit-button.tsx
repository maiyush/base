import type * as React from 'react'

import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import type { Merge } from '@lowcodejs/shared'

export type SubmitButtonProps = Merge<
  Omit<React.ComponentProps<typeof Button>, 'type'>,
  {
    /** The submit is in flight: the button locks and shows the spinner. */
    readonly pending: boolean
  }
>

/**
 * The submit button of a form: `type="submit"`, so Enter in a field submits
 * and the resolver validates before the mutation, and locked while the submit
 * is in flight, so a double click never sends twice. The spinner and the lock
 * were repeated by hand in every form.
 */
export function SubmitButton({
  pending,
  disabled = false,
  children,
  ...props
}: SubmitButtonProps): React.JSX.Element {
  return (
    <Button
      data-slot="submit-button"
      {...props}
      type="submit"
      disabled={pending || disabled}
    >
      {pending && <Spinner data-icon="inline-start" />}
      {children}
    </Button>
  )
}
