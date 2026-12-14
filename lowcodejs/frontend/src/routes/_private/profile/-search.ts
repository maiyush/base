import { text } from '#/lib/list-search'

/**
 * The profile URL carries the code of the link sent to the new mailbox of an
 * e-mail change (`?confirm-email=<code>`). Checked by hand: `validateSearch` is
 * synchronous. The cap is the API's (`AccountProfileConfirmEmailValidator`).
 */
export function validateProfileSearch(params: Record<string, unknown>): {
  'confirm-email'?: string
} {
  const code = text(params['confirm-email'], 200)
  if (code === undefined) return {}

  return { 'confirm-email': code }
}
