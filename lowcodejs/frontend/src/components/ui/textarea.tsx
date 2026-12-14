import * as React from 'react'

import { useFieldInvalid } from '#/components/ui/field'
import { cn } from '#/lib/cn'

function Textarea({
  className,
  ...props
}: React.ComponentProps<'textarea'>): React.JSX.Element {
  // casa: `aria-invalid` from the Field, so a bare Textarea inside a Field shows the error
  const fieldInvalid = useFieldInvalid()
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50 dark:bg-input/30 flex field-sizing-content min-h-16 w-full rounded-lg border bg-transparent px-2.5 py-2 text-base transition-colors outline-none focus-visible:ring-3 disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 dark:disabled:bg-input/80 md:text-sm',
        className,
      )}
      {...props}
      // casa: `aria-invalid` after the spread, from the Field
      aria-invalid={props['aria-invalid'] ?? (fieldInvalid || undefined)}
    />
  )
}

export { Textarea }
