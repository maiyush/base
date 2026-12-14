import { choice } from '#/lib/list-search'

/**
 * Before edit got its own URL (`$id/edit`, `_standards/frontend.md` §1.2), the
 * panel detail routes (users, groups, menus) opened in edit mode from
 * `?mode=edit`. Bookmarks and shared links still carry it, so the detail route
 * keeps reading the key only to redirect to the new URL.
 */
export type LegacyEditSearch = {
  mode?: 'edit'
}

/** Keeps `mode` only when it is the old `edit`; anything else is dropped. */
export const validateLegacyEditSearch = (
  search: Partial<LegacyEditSearch>,
): LegacyEditSearch => ({
  mode: choice(search.mode, ['edit'] as const),
})

/**
 * The search to carry to the edit URL when the detail URL asked for the old
 * edit mode: every other param stays, `mode` goes. `undefined` when there is
 * nothing to redirect.
 */
export function legacyEditRedirectSearch(
  search: Record<string, unknown>,
): Record<string, unknown> | undefined {
  if (search.mode !== 'edit') return undefined

  return Object.fromEntries(
    Object.entries(search).filter(([key]) => key !== 'mode'),
  )
}
