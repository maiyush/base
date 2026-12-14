/**
 * Migration: stamps the storage documents older than multipart upload
 * with the state they actually already had.
 *
 * Every file that exists today was written by the old path, in which the
 * binary went up with the request: the document was only born after the
 * file was at the destination. So their `status` is `UPLOADED`, and never
 * `PENDING`.
 *
 * `optimization` gets `done` for the same reason: Sharp ran inside the
 * request, before the write. Marking `skipped` would make the optimization queue
 * ignore them forever; marking `pending` would make the queue reprocess
 * a file that is already converted.
 *
 * `owner` stays null: the old record did not keep who uploaded it, and inventing an
 * owner now would give some arbitrary account authority over a file that is not
 * theirs.
 *
 * The indexes are not here — they are declared in the model itself
 * (`models/storage.ts`) and created by `ensureRegisteredIndexes` on boot.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_STORAGE_MULTIPART_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/43-migrate-storage-multipart-fields.ts
 *   Prod: node database/migrations/43-migrate-storage-multipart-fields.js
 */

import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Storage: campos do upload multipart'

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_STORAGE_MULTIPART_AT',
  async run({ db, logger }): Promise<string> {
    const result = await db.collection('storage').updateMany(
      { status: { $exists: false } },
      {
        $set: {
          status: 'UPLOADED',
          optimization: 'done',
          uploadId: null,
          partSize: null,
          owner: null,
        },
      },
      { upsert: false },
    )

    logger.item(`${result.modifiedCount} documento(s) em storage`)

    return `${result.modifiedCount} arquivo(s) marcado(s) como UPLOADED`
  },
})
