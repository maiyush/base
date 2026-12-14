import { useForm } from 'react-hook-form'
import type { UseFormReturn } from 'react-hook-form'

import type { RowValues } from '#/lib/table'

/**
 * A card form fed by the server row. `values` is deep-compared on each render
 * and resets the form when the row changes (refetch, another field set);
 * `keepDirtyValues` keeps what the user is typing, so no effect reseeds it
 * (_doc-lib/react-hook-form.md#docs/useform, https://react-hook-form.com/docs/useform).
 */
export function useRowDraftForm(values: RowValues): UseFormReturn<RowValues> {
  return useForm<RowValues>({
    values,
    resetOptions: { keepDirtyValues: true },
    mode: 'onTouched',
  })
}
