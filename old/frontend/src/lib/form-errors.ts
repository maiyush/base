import type React from 'react'
import type { FieldValues, Path, UseFormReturn } from 'react-hook-form'
import { toast } from 'sonner'

import { HTTPError, HTTPStatus } from '#/integrations/tanstack-query/http'
import type { RowValues } from '#/lib/table'
import { m } from '#/paraglide/messages.js'

type ToastAction = {
  readonly label: string
  readonly onClick: () => void
}

type ApplyHTTPErrorToFormParams<TFieldValues extends FieldValues> = {
  /** Only `setError` is used: any form of these values, whatever it submits. */
  form: Pick<UseFormReturn<TFieldValues>, 'setError'>
  error: unknown
  /** Form fields; what the API sends outside this list becomes a root error. */
  fields: ReadonlyArray<Path<TFieldValues>>
  /** Toast title when the error is not a field error. */
  context: string
  /** Fixed toast `id`, so the retry does not stack. */
  toastId?: string
  onRetry?: () => void
}

/**
 * The form field that answers for an API error key.
 *
 * The key is a **path**, not a name: an array item arrives as
 * `permissions.1`, and a nested object as `source.table._id`. The form
 * lists the fields it draws, which are usually the root of those paths,
 * so when the whole path is not a known field, it is worth trying the
 * first segment before giving up and sending everything to `root`.
 *
 * Without this the error exists, shows up at the top of the form and does not mark the input
 * that caused it, which is exactly what the error map exists to do.
 */
function resolveField<TName extends string>(
  key: string,
  known: ReadonlyArray<TName>,
): TName | null {
  const exact = known.find((name) => name === key)
  if (exact) return exact

  const root = key.slice(0, key.indexOf('.'))
  if (!root) return null
  return known.find((name) => name === root) ?? null
}

/**
 * Returns the API error to the field that caused it.
 *
 * Returns `true` when the error was handled as a field error and there is nothing else
 * to do. Returns `false` when it was not: then `5xx` and network failure become
 * `toast.error` with a fixed `id` and a "Tentar de novo" action, and the rest becomes
 * `form.setError('root', ...)` plus a toast with the message (with the same
 * "Tentar de novo" on 409).
 */
export function applyHTTPErrorToForm<TFieldValues extends FieldValues>({
  form,
  error,
  fields,
  context,
  toastId,
  onRetry,
}: ApplyHTTPErrorToFormParams<TFieldValues>): boolean {
  // Every failure path of `request()` arrives here as `HTTPError`; what
  // is not one came from elsewhere (a bug, a `TypeError`) and has no field or
  // status to assign.
  const apiError = HTTPError.from(error)

  if (apiError?.errors) {
    let applied = false
    const leftovers: Array<string> = []

    for (const [key, message] of Object.entries(apiError.errors)) {
      const name = resolveField(key, fields)
      if (!name) {
        leftovers.push(message)
        continue
      }
      form.setError(name, { type: 'server', message })
      applied = true
    }

    if (leftovers.length > 0) {
      setRootError(form, context, leftovers.join(' '))
      applied = true
    }

    if (applied) return true
  }

  // `isServerError` already covers 5xx **and** the synthetic status 0 of a network failure.
  if (!apiError || apiError.isServerError) {
    let description: string = m.common_server_unreachable()
    if (apiError) description = apiError.message

    toast.error(context, {
      id: toastId ?? context,
      description,
      action: onRetry && { label: m.feedback_retry_action(), onClick: onRetry },
    })
    return false
  }

  // A 409 is a conflict with someone else's write (duplicate, stale version):
  // sending again can succeed once the other side settles, so it gets the
  // same retry as 5xx and keeps what was typed. 401/403/404/422 never do.
  let retry: ToastAction | undefined = undefined
  if (onRetry && apiError.status === HTTPStatus.CONFLICT) {
    retry = { label: m.feedback_retry_action(), onClick: onRetry }
  }
  setRootError(form, context, apiError.message, retry)
  return false
}

/**
 * Error without a field: it goes to `root` **and** to the toast. Almost no screen
 * draws `errors.root` (FormShell does not), so `setError` alone
 * left a 403, a 429 or an "inactive user" with nothing on screen.
 */
function setRootError<TFieldValues extends FieldValues>(
  form: Pick<UseFormReturn<TFieldValues>, 'setError'>,
  context: string,
  message: string,
  action?: ToastAction,
): void {
  form.setError('root', { type: 'server', message })
  if (action) {
    toast.error(context, { id: context, description: message, action })
    return
  }
  toast.error(context, { id: context, description: message })
}

/**
 * The `handleApiError` `onFieldErrors` in the dynamic row forms: each
 * API error goes to the field with the same slug.
 */
export function setRowFieldErrors(
  form: UseFormReturn<RowValues>,
): (errors: Record<string, string>) => void {
  return (errors): void => {
    for (const [name, message] of Object.entries(errors)) {
      form.setError(name, { type: 'server', message })
    }
  }
}

const inFlight = new WeakSet<HTMLFormElement>()

export function swallowHTTPError(error: unknown): void {
  // The mutation `onError` already showed the API error (toast or field). What
  // is not `HTTPError` is a bug, and keeps bubbling up as an unhandled rejection.
  if (HTTPError.from(error)) return
  throw error
}

/**
 * The `onSubmit` of a `<form>`: one submit at a time, and no loose promise.
 *
 * A double click on "Criar" sent two POSTs: between the click and the mutation
 * `isPending` the resolver async validation runs, and the
 * `if (isPending) return` guard reads the previous render's value. The state here belongs to the
 * `<form>` element itself, so it holds across renders without any hook.
 *
 * It is `handleSubmit` that rethrows the `mutateAsync` rejection: React ignores the
 * `onSubmit` return, and the promise was left loose (`pageerror` with the message
 * the toast had already shown).
 */
export function guardSubmit<
  TEvent extends React.SyntheticEvent<HTMLFormElement>,
>(handler: (event: TEvent) => unknown): (event: TEvent) => void {
  return (event): void => {
    const formElement = event.currentTarget
    if (inFlight.has(formElement)) {
      event.preventDefault()
      return
    }
    inFlight.add(formElement)
    let result: unknown
    try {
      // Synchronous on purpose: the `handleSubmit` `preventDefault` must
      // run before the browser actually submits the form.
      result = handler(event)
    } catch (error) {
      inFlight.delete(formElement)
      throw error
    }
    void (async (): Promise<void> => {
      try {
        await result
      } catch (error) {
        swallowHTTPError(error)
      } finally {
        inFlight.delete(formElement)
      }
    })()
  }
}
