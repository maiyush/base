import type { CollationOptions } from 'mongodb'

/**
 * "Human" text order: no case or accent difference (`strength: 2`
 * still separates accents; what goes is case), and numbers by value ("Item 2" before
 * "Item 10").
 *
 * Without it Mongo compares byte by byte: uppercase comes before lowercase, and the
 * table list ended in "...Todos, cloneCategorias".
 */
export const TEXT_SORT_COLLATION: CollationOptions = {
  locale: 'pt',
  numericOrdering: true,
  strength: 2,
}

// Sort keys that are not text: date, id and position follow the natural order
// and the collection index, which a different collation would stop using.
const NON_TEXT_SORT_KEYS: ReadonlySet<string> = new Set([
  '_id',
  'createdAt',
  'updatedAt',
  'trashedAt',
  'order',
])

/** The collation of text sorting. */
export class TextCollation {
  /**
   * The collation of a sort: `TEXT_SORT_COLLATION` when some key is
   * user text (name, email, slug), `undefined` when there is only date, id or
   * position. A fixed-value key (`status`, `type`) takes the collation along, which
   * does not change its order.
   *
   * Value only: whoever executes is the collection (`find(where, { sort, collation })`
   * or `aggregate(pipeline, { collation })`).
   */
  static textSortCollation(
    sort: Readonly<Record<string, unknown>>,
  ): CollationOptions | undefined {
    const byText = Object.keys(sort).some((key) => !NON_TEXT_SORT_KEYS.has(key))
    if (!byText) return undefined
    return TEXT_SORT_COLLATION
  }
}
