/**
 * Who can frame each app page (TASKS 2.21).
 *
 * The table embed code (`embed-code-dialog.tsx`) is an `<iframe>` that points
 * to the table's own page, `/w/<workspace>/tables/<slug>`. With
 * `X-Frame-Options: DENY` and `frame-ancestors 'none'` on every response, the dialog
 * preview stayed blank and the copied code worked on no site.
 *
 * Only the table page allows framing, for any origin (the embed is
 * pasted into the customer's site, which the app does not know, and there is no origin list
 * in the Setting). Everything else still denies: loosening the whole app would reopen
 * clickjacking on the administration screens. The sibling pages that are not tables
 * (`/tables/new`, `/tables/clone`...) are left out by name.
 *
 * `frame-ancestors` opens the `Content-Security-Policy` the browser enforces;
 * the rest of the policy and the headers are built in
 * `lib/content-security-policy.ts`.
 */
const EMBEDDABLE_TABLE_PAGE =
  /^(?:\/w\/[^/]+)?\/tables\/(?!(?:clone|create|import-file|new|schema-import)\/?$)[^/]+\/?$/

const DENY_FRAMING = {
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
} as const

const ALLOW_FRAMING = {
  'Content-Security-Policy': 'frame-ancestors *',
} as const

/** The framing headers for the page at `pathname`. */
export function framingHeadersFor(
  pathname: string,
): Readonly<Record<string, string>> {
  if (EMBEDDABLE_TABLE_PAGE.test(pathname)) return ALLOW_FRAMING
  return DENY_FRAMING
}
