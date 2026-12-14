import * as React from 'react'

import { useFieldInvalid } from '#/components/ui/field'
import { cn } from '#/lib/cn'

function Input({
  className,
  type,
  ...props
}: React.ComponentProps<'input'>): React.JSX.Element {
  // casa: `aria-invalid` from the Field, so a bare Input inside a Field shows the error
  const fieldInvalid = useFieldInvalid()
  return (
    // casa: native `input` from the older registry, not the Base UI `Input`; resync needs a browser check
    <input
      type={type}
      data-slot="input"
      className={cn(
        // casa: older registry classes (`selection:` colors); resync needs a browser check
        // casa: `pointer-coarse:h-11`: 44 px on a touch screen, the drawing stays 32 px
        // with a mouse (`_standards/frontend.md` §10.2; _doc-lib/tailwindcss.md#hover-focus-and-other-states)
        'file:text-foreground placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground dark:bg-input/30 border-input h-8 pointer-coarse:h-11 w-full min-w-0 rounded-lg border bg-transparent px-2.5 py-1 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 dark:disabled:bg-input/80 md:text-sm',
        'focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-3',
        'aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50',
        className,
      )}
      {...props}
      // After the spread: Base UI forwards `aria-invalid: undefined` through
      // `render`, and that would erase the Field state.
      // casa: `aria-invalid` after the spread, from the Field
      aria-invalid={props['aria-invalid'] ?? (fieldInvalid || undefined)}
    />
  )
}

export { Input }
