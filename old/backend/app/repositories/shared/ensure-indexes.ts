import type { Db } from 'mongodb'

import { MODEL_REGISTRY } from '#core/define-model'
import type { AnyModelDefinition } from '#core/define-model'
import { logger } from '#core/logger'

/** The indexes declared in the models, ensured in the database. */
export class ModelIndexes {
  /**
   * Ensures the indexes declared in the definition. Replaces Mongoose's
   * `autoIndex`, with the same temperament: an index that fails (a duplicate on a
   * `unique`, for example) is **logged, not thrown** — the boot does not fall because
   * of an index, and the defect stays visible in the log.
   */
  static async ensureIndexes(
    db: Db,
    definition: AnyModelDefinition,
  ): Promise<void> {
    if (definition.indexes.length === 0) return
    const collection = db.collection(definition.collection)
    for (const index of definition.indexes) {
      try {
        await collection.createIndex(index.keys, index.options)
      } catch (error) {
        logger.error(
          { err: error },
          `[indexes] ${definition.collection} ${JSON.stringify(index.keys)}:`,
        )
      }
    }
  }

  /**
   * The indexes of every already registered definition. The kernel calls it on `onReady`;
   * seeder and standalone script call it after `registerDependencies()`,
   * when the stores have already imported the models — Mongoose's `autoIndex`
   * ran on every `connect`, and without this a `pnpm seed` on a new installation
   * stored users without the `email` unique until the first kernel boot.
   */
  static async ensureRegisteredIndexes(db: Db): Promise<void> {
    for (const definition of MODEL_REGISTRY.values()) {
      await ModelIndexes.ensureIndexes(db, definition)
    }
  }
}
