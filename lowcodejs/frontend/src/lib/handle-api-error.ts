import { toast } from 'sonner'

import { HTTPError } from '#/integrations/tanstack-query/http'
import { m } from '#/paraglide/messages.js'

type HandleApiErrorOptions = {
  readonly context: string
  readonly onFieldErrors?: (errors: Record<string, string>) => void
  readonly codeHandlers?: Record<string, (error: HTTPError) => void>
  // Toast message per `code` (a shortcut for the common case of only changing the text,
  // without needing a full handler in `codeHandlers`).
  readonly codes?: Record<string, string>
}

/** The message the API wrote for the reader, or `fallback` outside it. */
export function apiErrorMessage(error: unknown, fallback: string): string {
  return HTTPError.from(error)?.message || fallback
}

/** The toast title by `code`; outside here, the caller's `context`. */
const TITLE_BY_CODE: Readonly<Record<string, (() => string) | undefined>> = {
  TABLE_PRIVATE: m.feedback_error_title_table_private,
  ACCESS_DENIED: m.common_access_denied,
  OWNER_OR_ADMIN_REQUIRED: m.common_access_denied,
  RESTRICTED_CREATE: m.feedback_error_title_restricted_create,
}

export function handleApiError(
  caught: unknown,
  options: HandleApiErrorOptions,
): void {
  const error = HTTPError.from(caught)
  if (!error) {
    toast.error(options.context, {
      description: m.kit_handle_api_error_unexpected_error(),
    })
    return
  }

  const code = error.code

  if (error.errors && options.onFieldErrors) {
    options.onFieldErrors(error.errors)
    return
  }

  const handler = options.codeHandlers?.[code]
  if (handler) {
    handler(error)
    return
  }

  const description = options.codes?.[code]
  if (description) {
    toast.error(options.context, { description })
    return
  }

  const title = TITLE_BY_CODE[code]?.() ?? options.context
  toast.error(title, { description: error.message })
}
