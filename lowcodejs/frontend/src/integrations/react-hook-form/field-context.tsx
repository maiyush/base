import * as React from 'react'
import type {
  Control,
  ControllerFieldState,
  ControllerRenderProps,
  FieldValues,
} from 'react-hook-form'

import { useRequiredContext } from '#/hooks/use-required-context'
import type { Merge } from '@lowcodejs/shared'

/**
 * The pair the react-hook-form `Controller` hands to render: the field binding
 * (`value`/`onChange`/`onBlur`/`name`/`ref`) and its state (`invalid`,
 * `error`, `isTouched`).
 */
export type FieldContextValue<TValue = unknown> = {
  readonly field: Merge<
    ControllerRenderProps<FieldValues, string>,
    { value: TValue }
  >
  readonly fieldState: ControllerFieldState
  /** For a field that needs to watch a sibling (cascade) via `useWatch`. */
  readonly control: Control<FieldValues>
}

export const FieldContext = React.createContext<FieldContextValue | null>(null)

/**
 * The field binding, for the field components that sit inside an
 * `AppField`.
 *
 * `consumer` goes into the message so the error says **which** component was
 * left outside the provider; without it the error only reports "missing provider"
 * and leaves the search to whoever reads the stack.
 */
export function useFieldContext<TValue = unknown>(
  consumer: string,
): FieldContextValue<TValue> {
  // The value is generic per field; the context keeps the common shape.
  return useRequiredContext(FieldContext, consumer, 'AppField')
}
