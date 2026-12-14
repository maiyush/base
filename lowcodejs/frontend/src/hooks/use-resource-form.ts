import type { QueryKey } from '@tanstack/react-query'
import type { NavigateOptions } from '@tanstack/react-router'
import type React from 'react'
import type { FieldValues, UseFormReturn } from 'react-hook-form'
import { toast } from 'sonner'

import { useFormShellBack } from '#/components/common/form-shell'
import { useMutationForm } from '#/hooks/use-mutation-form'
import type { UseMutationFormOptions } from '#/hooks/use-mutation-form'
import type { Merge } from '@lowcodejs/shared'

export type UseResourceFormOptions<
  TValues extends FieldValues,
  TData,
  TPayload,
  TOutput = TValues,
> = Merge<
  Omit<UseMutationFormOptions<TValues, TData, TPayload, TOutput>, 'onSuccess'>,
  {
    readonly formId: string
    /** Cache families the write brings down. */
    readonly invalidate: ReadonlyArray<QueryKey>
    /** Where to go back after saving; absent, the screen stays. */
    readonly backTo?: NavigateOptions
    readonly success: { readonly title: string; readonly description?: string }
    readonly onSaved?: (data: TData, values: TValues) => void
  }
>

export type ResourceForm<TValues extends FieldValues, TOutput = TValues> = {
  readonly form: UseFormReturn<TValues, unknown, TOutput>
  readonly formId: string
  readonly isPending: boolean
  readonly onSubmit: (event?: React.BaseSyntheticEvent) => Promise<void>
  /**
   * Drops the changes and leaves for `backTo`: the cancel of an edit screen,
   * which used to swap back to the detail in place and never asked. The reset
   * comes first so the leave guard sees a clean form.
   */
  readonly discard: () => void
}

/**
 * The create or edit form of a resource (`_standards/frontend.md` §4):
 * `useMutationForm` (validator, mutation, error returned to the field) plus
 * invalidation, the success toast and going back. It was the same
 * ~25-line block rewritten in each `form-create`/`form-edit`.
 */
export function useResourceForm<
  TValues extends FieldValues,
  TData,
  TPayload,
  TOutput = TValues,
>(
  options: UseResourceFormOptions<TValues, TData, TPayload, TOutput>,
): ResourceForm<TValues, TOutput> {
  const goBack = useFormShellBack(options.backTo ?? {})

  const { form, isPending, onSubmit } = useMutationForm({
    ...options,
    async onSuccess(data, values, { client }) {
      await Promise.all(
        options.invalidate.map((queryKey) =>
          client.invalidateQueries({ queryKey }),
        ),
      )
      toast.success(options.success.title, {
        description: options.success.description,
      })
      // What was saved is the new baseline: the leave guard no longer asks on
      // the way out (`onSaved` or `backTo`), nor later if the screen stays.
      form.reset(values)
      options.onSaved?.(data, values)
      if (!options.backTo) return
      goBack()
    },
  })

  const discard = (): void => {
    form.reset()
    if (!options.backTo) return
    goBack()
  }

  return { form, formId: options.formId, isPending, onSubmit, discard }
}
