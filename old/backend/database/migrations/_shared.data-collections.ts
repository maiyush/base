/**
 * Sweep of the data collections through the table registry: the dynamic
 * database also holds the relationship pivots, so whoever touches rows
 * starts from `tables`, not from `listCollections`. Runs as a standalone script.
 */

import type { Db, Document, Filter, WithId } from 'mongodb'

export class DataCollections {
  /**
   * For each table with a non-empty text slug whose collection exists in the
   * database `resolveDb` returns, calls `visit`. The tables are read at
   * once before the loop. `resolveDb` decides the plane: `dataDbOf` (the table's
   * workspace) or the installation's fixed `dataDb` (07, 08). `null` skips the table.
   */
  static async forEachDataCollection<T extends Document = Document>(
    db: Db,
    resolveDb: (table: WithId<T>) => Promise<Db | null> | Db | null,
    query: { filter?: Filter<T>; projection?: Document },
    visit: (table: WithId<T>, dataDb: Db, slug: string) => Promise<void>,
  ): Promise<void> {
    let options: { projection: Document } | undefined = undefined
    if (query.projection) options = { projection: query.projection }

    const tables = await db
      .collection<T>('tables')
      .find(query.filter ?? {}, options)
      .toArray()

    for (const table of tables) {
      const slug: unknown = table.slug
      if (typeof slug !== 'string' || slug.length === 0) continue

      const dataDb = await resolveDb(table)
      if (!dataDb) continue

      const exists = await dataDb.listCollections({ name: slug }).hasNext()
      if (!exists) continue

      await visit(table, dataDb, slug)
    }
  }
}
