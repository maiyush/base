import { SpinnerIcon } from '@phosphor-icons/react'

import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'

function Spinner({
  className,
  ...props
}: React.ComponentProps<'svg'>): React.JSX.Element {
  return (
    <SpinnerIcon
      data-slot="spinner"
      // casa: `aria-hidden={false}`: the spinner is the status itself (IconContext hides icons by default)
      // Opts out of the decorative default from `IconContext`: the spinner is
      // the loading status itself.
      aria-hidden={false}
      role="status"
      // casa: translated label (`m.*()`) and `motion-reduce` (frontend.md §10.5)
      aria-label={m.kit_spinner_loading()}
      className={cn(
        'size-4 animate-spin motion-reduce:animate-none',
        className,
      )}
      {...props}
    />
  )
}

export { Spinner }
