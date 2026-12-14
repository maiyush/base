import type { AdministratorUserShowResponse } from '@lowcodejs/shared'

/**
 * A ref the API returns populated (the object) or raw (the id itself), by the
 * route and by whether the referenced document still exists. This is the
 * boundary that reads that union (`typescript.md` §2.1); outside here nobody
 * asks whether a ref is a string.
 */

/** The id of a ref that arrives populated (object) or raw (the id itself). */
export function refId(ref: { readonly _id: string } | string): string {
  if (typeof ref === 'string') return ref
  return ref._id
}

/** The name of a populated ref; raw, it shows the id. */
export function refName(ref: { readonly name: string } | string): string {
  if (typeof ref === 'string') return ref
  return ref.name
}

/** The populated object of a ref, or `null` when it arrived raw (or not at all). */
export function populatedRef<TRef extends object>(
  ref: TRef | string | null | undefined,
): TRef | null {
  if (typeof ref === 'string' || !ref) return null
  return ref
}

/** The name of a ref only when it arrived populated; raw, there is none. */
export function populatedName(
  ref: { readonly name: string } | string,
): string | null {
  if (typeof ref === 'string') return null
  return ref.name
}

/** The name of an optional ref: the raw id, the populated name, or `fallback`. */
export function refLabel(
  ref: { readonly name?: string } | string | null | undefined,
  fallback: string,
): string {
  if (typeof ref === 'string') return ref
  return ref?.name || fallback
}

/**
 * The initials of a member avatar: the first letter of the first two names (or
 * of the email), `U` without either. A raw ref shows the first two letters of
 * the id.
 */
export function refInitials(
  ref: Partial<AdministratorUserShowResponse> | string,
): string {
  if (typeof ref === 'string') return ref.slice(0, 2).toUpperCase()
  const name = ref.name || ref.email || ''
  if (!name) return 'U'
  const parts = name.trim().split(/\s+/)
  const initials = parts.slice(0, 2).map((p) => {
    if (p[0]) return p[0].toUpperCase()
    return ''
  })
  return initials.join('') || 'U'
}
