/**
 * Migration: one live slug per environment for menus and user groups
 * (`backend.md` §4.11, decision #242).
 *
 * The use-cases checked the slug with a read before the insert, so two
 * simultaneous creates could leave the same slug twice. The models now declare a
 * partial unique index `{ workspace, slug }` (`trashed: false`), the same one
 * `tables` already has. A database that already holds a live duplicate cannot
 * create it, and the boot only logs that.
 *
 * This migration **detects and reports, it deletes nothing**: it groups the live
 * documents by environment and slug and, with any duplicate, lists each one
 * (collection, slug, ids) and stays pending. Someone renames or trashes the extra
 * item and the migration runs again on the next deploy. Clean, it creates the
 * indexes and writes the marker.
 *
 * The collections live in the system database on both data drivers, so only the raw
 * Mongo driver is used. Idempotent: `createIndex` of an existing index is a no-op.
 * Marker in the instance Setting:
 *   - MIGRATION_SLUG_UNIQUE_INDEXES_AT
 *
 *   Docker: runs in the post-deploy command (`scripts/migrate.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/91-migrate-slug-unique-indexes.ts
 */

import type { Db } from 'mongodb'

import type { MigrationOutcome } from '../runners/migration-runner'
import { MigrationRunner } from '../runners/migration-runner'

// A migration is a snapshot: the index is written out, the same one the models declare.
const COLLECTIONS = ['menus', 'user-groups'] as const
const LISTED_PER_COLLECTION = 20

type Duplicate = {
  readonly _id: { readonly workspace: unknown; readonly slug: string }
  readonly ids: ReadonlyArray<unknown>
}

async function duplicatesOf(db: Db, collection: string): Promise<Duplicate[]> {
  return db
    .collection(collection)
    .aggregate<Duplicate>([
      { $match: { trashed: false } },
      {
        $group: {
          _id: { workspace: '$workspace', slug: '$slug' },
          ids: { $push: '$_id' },
          total: { $sum: 1 },
        },
      },
      { $match: { total: { $gt: 1 } } },
      { $limit: LISTED_PER_COLLECTION },
    ])
    .toArray()
}

await MigrationRunner.runMigration({
  title: 'Slug único de menus e grupos de usuário',
  marker: 'MIGRATION_SLUG_UNIQUE_INDEXES_AT',
  async run({ db, logger }): Promise<MigrationOutcome> {
    let found = 0
    for (const collection of COLLECTIONS) {
      for (const duplicate of await duplicatesOf(db, collection)) {
        found += 1
        logger.item(
          `${collection}: slug "${duplicate._id.slug}" repetido (ambiente ${String(duplicate._id.workspace)}), ids ${duplicate.ids.map(String).join(', ')}`,
        )
      }
    }

    if (found > 0) {
      return {
        summary: `${found} slug(s) repetido(s), nada apagado e nenhum índice criado: renomeie ou apague o item a mais (lista acima)`,
        keepPending: true,
      }
    }

    for (const collection of COLLECTIONS) {
      await db.collection(collection).createIndex(
        { workspace: 1, slug: 1 },
        {
          unique: true,
          partialFilterExpression: { trashed: false },
          name: 'uniq_workspace_slug',
        },
      )
    }
    return `índice único de slug criado em ${COLLECTIONS.join(' e ')}`
  },
})
