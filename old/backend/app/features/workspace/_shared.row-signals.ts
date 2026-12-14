import type {
  Actor,
  Merge,
  RowRequesterSignals,
  RowViewerSignals,
} from '@lowcodejs/shared'

import type { Locale } from '#core/i18n'
import type { OptionalActor } from '#core/validator'

/** Who acts and the language, when the route carries it alongside (without a session). */
type Signals = {
  readonly actor: Actor | null
  readonly locale?: Locale
}

/**
 * Who reads the row: the session `actor` (`null` for the visitor) and the signals of
 * `TableAccessMiddleware` that decide the hidden-field projection.
 */
export type RowViewer = Merge<
  Omit<RowViewerSignals, 'actorUserId'>,
  OptionalActor
>

/** Who writes: the `actor` (`null` on the public form) and their signals. */
export type RowRequester = Merge<
  Omit<RowRequesterSignals, 'actorUserId'>,
  OptionalActor
>

/**
 * The use-case payload as the row services read it: the `actor` becomes the id
 * of whoever acts (`actorUserId`), beside the middleware signals. Explicit on
 * purpose: passing the payload directly left the id out silently, because the
 * field is optional in the service (the visitor has no session).
 */
export function rowSignals<T extends Signals>(
  payload: T,
): Merge<
  Omit<T, 'actor' | 'locale'>,
  { readonly actorUserId: string | undefined }
> {
  // The language stays out: the spread payload becomes a raw filter on the listing, and
  // `locale` would be read as the slug of a field.
  const { actor, locale: _locale, ...rest } = payload
  return { ...rest, actorUserId: actor?.id }
}
