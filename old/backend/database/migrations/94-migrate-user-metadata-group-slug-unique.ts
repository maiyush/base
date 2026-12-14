/**
 * Migration: one live slug for user metadata groups (`backend.md` §4.11,
 * decision #242).
 *
 * The create checked the slug with a read before the insert, so two
 * simultaneous creates could leave the same slug twice; the slug is the key of
 * the values in `users.metadata`, so a twin splits them. The model now declares
 * a partial unique index `{ slug }` (`trashed: false`). A database that already
 * holds a live duplicate cannot create it, and the boot only logs that.
 *
 * This migration **detects and reports, it deletes nothing**, like the 91: with
 * any duplicate it lists each one (slug, ids) and stays pending. Someone renames
 * or trashes the extra group and the migration runs again on the next deploy.
 * Clean, it creates the index and writes the marker.
 *
 * The collection lives in the system database on both data drivers, so only the
 * raw Mongo driver is used. Idempotent: `createIndex` of an existing index is a
 * no-op. Marker in the instance Setting:
 *   - MIGRATION_USER_METADATA_GROUP_SLUG_UNIQUE_AT
 *
 *   Docker: runs in the post-deploy command (`scripts/migrate.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/94-migrate-user-metadata-group-slug-unique.ts
 */

import type { MigrationOutcome } from '../runners/migration-runner'
import { MigrationRunner } from '../runners/migration-runner'

// A migration is a snapshot: the index is written out, the same one the model declares.
const COLLECTION = 'user-metadata-groups'
const LISTED = 20

type Duplicate = {
  readonly _id: string
  readonly ids: ReadonlyArray<unknown>
}

await MigrationRunner.runMigration({
  title: 'Slug único de grupos de metadados do usuário',
  marker: 'MIGRATION_USER_METADATA_GROUP_SLUG_UNIQUE_AT',
  async run({ db, logger }): Promise<MigrationOutcome> {
    const duplicates = await db
      .collection(COLLECTION)
      .aggregate<Duplicate>([
        { $match: { trashed: false } },
        {
          $group: { _id: '$slug', ids: { $push: '$_id' }, total: { $sum: 1 } },
        },
        { $match: { total: { $gt: 1 } } },
        { $limit: LISTED },
      ])
      .toArray()

    for (const duplicate of duplicates) {
      logger.item(
        `${COLLECTION}: slug "${duplicate._id}" repetido, ids ${duplicate.ids.map(String).join(', ')}`,
      )
    }

    if (duplicates.length > 0) {
      return {
        summary: `${duplicates.length} slug(s) repetido(s), nada apagado e nenhum índice criado: renomeie ou apague o grupo a mais (lista acima)`,
        keepPending: true,
      }
    }

    await db.collection(COLLECTION).createIndex(
      { slug: 1 },
      {
        unique: true,
        partialFilterExpression: { trashed: false },
        name: 'uniq_slug',
      },
    )
    return `índice único de slug criado em ${COLLECTION}`
  },
})
