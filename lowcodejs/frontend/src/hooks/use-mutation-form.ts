import { zodResolver } from '@hookform/resolvers/zod'
import type { QueryClient, UseMutationResult } from '@tanstack/react-query'
import type React from 'react'
import { useForm } from 'react-hook-form'
import type {
  DefaultValues,
  FieldValues,
  Path,
  Resolver,
  UseFormReturn,
} from 'react-hook-form'

import { useSingleFlightSubmit } from '#/hooks/use-single-flight-submit'
import type { HTTPError } from '#/integrations/tanstack-query/http'
import type { MutationProps } from '#/integrations/tanstack-query/mutations/_shared'
import { applyHTTPErrorToForm } from '#/lib/form-errors'
import { messages } from '#/lib/validator-messages'
import type { ScreenMessages } from '#/lib/validator-messages'
import type { z } from '@lowcodejs/shared'

/**
 * A form validator: the Zod schema of `@lowcodejs/shared` (or the screen's
 * extension of it). Its input is the `useForm` values; its output, what
 * `handleSubmit` hands the submit (React Hook Form `TTransformedValues`), so a
 * shared schema that normalizes (`blankToNull`, a default) is used as it is.
 */
export type FormValidator<TValues, TOutput = TValues> = z.ZodType<
  TOutput,
  TValues
>

export type UseMutationFormOptions<
  TValues extends FieldValues,
  TData,
  TPayload,
  TOutput = TValues,
> = {
  readonly validator: FormValidator<TValues, TOutput>
  /** Messages of this screen only, over the global ones (`screenMessages`). */
  readonly messages?: ScreenMessages
  readonly defaults: DefaultValues<NoInfer<TValues>>
  /**
   * Wraps the Zod resolver, for the part of the form the schema does not
   * know (the fields a group defines at runtime). Without it, the validator is
   * the whole validation.
   */
  readonly composeResolver?: (
    base: Resolver<TValues, unknown, TOutput>,
  ) => Resolver<TValues, unknown, TOutput>
  /** The fields the form draws; an error on any other key goes to root. */
  readonly fields: ReadonlyArray<Path<NoInfer<TValues>>>
  /** The write hook from `mutations/<module>.ts` (`useUserCreateMutation`, `useAuthenticationSignInMutation`...). */
  readonly mutation: (
    options: MutationProps<TData, TPayload>,
  ) => UseMutationResult<TData, HTTPError, TPayload>
  /** Toast title when the error does not belong to a field. */
  readonly error: string
  /** "Tentar de novo" on the server error toast; on unless `false`. */
  readonly retry?: boolean
  /** The validated values as the API takes them; `null` does not send. */
  readonly payload: (
    values: TOutput,
    form: UseFormReturn<TValues, unknown, TOutput>,
  ) => TPayload | null
  /** What the screen does once the write succeeded. */
  readonly onSuccess: (
    data: TData,
    values: TValues,
    context: { readonly client: QueryClient },
  ) => Promise<void> | void
  /**
   * An error the screen handles before the common path (a `code` that becomes
   * a message on one field); `true` stops there.
   */
  /** The submit stopped at the validator (a toast saying what is missing). */
  readonly onInvalid?: () => void
  readonly handleError?: (
    error: HTTPError,
    form: UseFormReturn<TValues, unknown, TOutput>,
  ) => boolean
}

export type MutationForm<
  TValues extends FieldValues,
  TPayload = never,
  TOutput = TValues,
> = {
  readonly form: UseFormReturn<TValues, unknown, TOutput>
  readonly isPending: boolean
  readonly onSubmit: (event?: React.BaseSyntheticEvent) => Promise<void>
  /**
   * Sends a payload without the form's values or validation: the "skip this
   * step" path, which writes nothing the user typed.
   */
  readonly send: (payload: TPayload) => void
}

/**
 * The base of every form that writes (`_standards/frontend.md` §4): `useForm`
 * with the validator and `onTouched`, the mutation, the API error sent back to
 * the field (`applyHTTPErrorToForm`) and the retry. `useResourceForm` adds the
 * create/edit screen on top (cache, toast, way back); a dialog, sign in or an
 * inline sign up uses this one and says what success means.
 */
export function useMutationForm<
  TValues extends FieldValues,
  TData,
  TPayload,
  TOutput = TValues,
>(
  options: UseMutationFormOptions<TValues, TData, TPayload, TOutput>,
): MutationForm<TValues, TPayload, TOutput> {
  const base = zodResolver<TValues, unknown, TOutput>(options.validator, {
    error: (options.messages ?? messages).error,
  })
  const form = useForm<TValues, unknown, TOutput>({
    resolver: options.composeResolver?.(base) ?? base,
    defaultValues: options.defaults,
    mode: 'onTouched',
  })

  const mutation = options.mutation({
    async onSuccess(data, _variables, _onMutateResult, { client }) {
      await options.onSuccess(data, form.getValues(), { client })
    },
    onError(error, variables) {
      if (options.handleError?.(error, form)) return
      let onRetry: (() => void) | undefined
      if (options.retry !== false) {
        onRetry = (): void => mutation.mutate(variables)
      }
      applyHTTPErrorToForm({
        form,
        error,
        fields: options.fields,
        context: options.error,
        onRetry,
      })
    },
  })

  const isPending = mutation.status === 'pending'

  const submit = form.handleSubmit(async (values) => {
    const payload = options.payload(values, form)
    if (payload === null) return
    await mutation.mutateAsync(payload)
  }, options.onInvalid)

  const onSubmit = useSingleFlightSubmit(submit, isPending)

  function send(payload: TPayload): void {
    if (isPending) return
    mutation.mutate(payload)
  }

  return { form, isPending, onSubmit, send }
}
