/**
 * The favorites of the current workspace (`domain.md` §5): the mark of a user
 * on a row of a table. Only a set of pairs, without a domain rule, so the port
 * speaks in ids.
 */
export abstract class RowFavoriteRepository {
  /** The ids of the rows `user` marked in `table`. */
  abstract rowIdsOf(user: string, table: string): Promise<string[]>

  /** Marks; marking again does not duplicate. */
  abstract add(user: string, table: string, row: string): Promise<void>

  /** Unmarks; unmarking what was not marked does not fail. */
  abstract remove(user: string, table: string, row: string): Promise<void>
}
