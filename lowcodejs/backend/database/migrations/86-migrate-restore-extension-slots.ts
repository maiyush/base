/**
 * Restores the `slots` that 05 erased from the extensions.
 *
 * 05's step 2 filters `{ slot: null }`, which in Mongo also matches the
 * document without the key: after writing `slots = [slot]` in step 1, it
 * wiped the list of every extension (and the already migrated one's). 05 already ran and is not
 * edited (`docs/RULES.md` §2); this one fixes the data.
 *
 * The source is the extension manifest: 05 removed the old `slot`, and the
 * catalog writes the manifest read from disk into `manifestSnapshot`, from where the
 * loader takes the `slots` (`placement.slots`, `ExtensionService.load`). The boot
 * redoes the `slots` of the extensions present on disk; this one covers the one that became
 * unavailable and the window before the first boot.
 *
 * Only the system database `extensions`, which is Mongo under both drivers.
 *
 * Idempotent: only touches an extension with empty or missing `slots` whose manifest
 * declares a slot.
 *
 *   Docker: runs in the post-deploy command (`scripts/migrate.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/86-migrate-restore-extension-slots.ts
 */
import { MigrationRunner } from '../runners/migration-runner'

await MigrationRunner.runMigration({
  title: 'Slots das extensoes devolvidos a partir do manifesto',
  marker: 'MIGRATION_RESTORE_EXTENSION_SLOTS_AT',
  async run({ db, logger }): Promise<string> {
    const result = await db.collection('extensions').updateMany(
      {
        $or: [{ slots: { $exists: false } }, { slots: { $size: 0 } }],
        'manifestSnapshot.placement.slots.0': { $type: 'string' },
      },
      [{ $set: { slots: '$manifestSnapshot.placement.slots' } }],
    )
    logger.item(`extensions: ${result.modifiedCount}`)
    return `${result.modifiedCount} extensao(oes) com os slots do manifesto`
  },
})
