import { NumberField as NumberFieldPrimitive } from '@base-ui/react/number-field'
import * as React from 'react'

import { useFieldInvalid } from '#/components/ui/field'
import { cn } from '#/lib/cn'

// Base UI number field: the value comes out as `number | null` in
// `onValueChange`, not as the string `<input type="number">` gives
// (which still accepts `e` and `+`). Same look as `Input`.
function NumberField({
  className,
  ...props
}: NumberFieldPrimitive.Root.Props): React.JSX.Element {
  return (
    <NumberFieldPrimitive.Root
      data-slot="number-field"
      className={cn('w-full', className)}
      {...props}
    />
  )
}

function NumberFieldInput({
  className,
  ...props
}: NumberFieldPrimitive.Input.Props): React.JSX.Element {
  const fieldInvalid = useFieldInvalid()
  return (
    <NumberFieldPrimitive.Input
      data-slot="number-field-input"
      className={cn(
        'placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground dark:bg-input/30 border-input h-8 w-full min-w-0 rounded-lg border bg-transparent px-2.5 py-1 text-base tabular-nums transition-colors outline-none disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 dark:disabled:bg-input/80 md:text-sm',
        'focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-3',
        'aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50',
        className,
      )}
      {...props}
      aria-invalid={props['aria-invalid'] ?? (fieldInvalid || undefined)}
    />
  )
}

export { NumberField, NumberFieldInput }
