import { choice, text } from '#/lib/list-search'

export type RowNewSearch = {
  category?: string
}

/**
 * The create form search: the category a document starts in. Checked by hand:
 * the router's `validateSearch` is synchronous and Zod `validate()` returns
 * a promise.
 */
export const validateRowNewSearch = (
  search: Partial<RowNewSearch>,
): RowNewSearch => ({
  category: text(search.category),
})

export type LegacyRowTarget = {
  /** The record the old URL opened; none was the create form. */
  readonly rowId?: string
  /** The old mode, when the URL carried one. */
  readonly mode?: 'view' | 'edit'
  /** Every other param, carried to the new URL as it came. */
  readonly search: Record<string, unknown>
}

/**
 * Where an old record URL points. Before the record got its own URLs
 * (`row/new`, `row/$rowId`, `row/$rowId/edit`, `_standards/frontend.md` §1.2)
 * everything lived in `/tables/<slug>/row`: `?_id=` opened a record,
 * `?mode=view|edit` picked the screen, and no `_id` was the create form. Menu
 * items, e-mails and shared links still carry that shape.
 */
export function legacyRowTarget(
  search: Record<string, unknown>,
): LegacyRowTarget {
  return {
    rowId: text(search._id),
    mode: choice(search.mode, ['view', 'edit'] as const),
    search: Object.fromEntries(
      Object.entries(search).filter(([key]) => key !== '_id' && key !== 'mode'),
    ),
  }
}
