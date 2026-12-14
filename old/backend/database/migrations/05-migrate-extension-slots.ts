/**
 * Migration: rename `slot: string | null` -> `slots: string[]` in every
 * document of the `extensions` collection.
 *
 * Idempotent via a marker in the Setting singleton:
 *   - MIGRATION_EXTENSION_SLOTS_AT (set after renaming)
 *
 * Behavior:
 *   - If `slot` is a non-empty string, it becomes `slots = [slot]`
 *   - If `slot` is null/missing, it becomes `slots = []`
 *   - Removes the `slot` field in every case
 *
 * Safe to run on every container boot: the second run is a no-op.
 *
 * Usage:
 *   node --import @swc-node/register/esm-register database/migrations/05-migrate-extension-slots.ts            # runs (skips if already migrated)
 *   node --import @swc-node/register/esm-register database/migrations/05-migrate-extension-slots.ts -- --force # re-runs ignoring the marker
 *   (on Docker boot it runs through scripts/migrations/05-migrate-extension-slots.sh)
 */

import type { Db } from 'mongodb'

import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Renomear slot para slots (extensões)'

class MigrateExtensionSlots {
  static async renameSlotField(
    db: Db,
  ): Promise<{ withSlot: number; withoutSlot: number; total: number }> {
    const collection = db.collection('extensions')
    const total = await collection.countDocuments()

    if (total === 0) return { withSlot: 0, withoutSlot: 0, total: 0 }

    // 1) a string slot becomes slots = [slot] (and removes slot)
    const cursorWithString = collection.find({
      slot: { $type: 'string', $ne: '' },
    })
    let withSlot = 0
    for await (const doc of cursorWithString) {
      await collection.updateOne(
        { _id: doc._id },
        {
          $set: { slots: [doc.slot] },
          $unset: { slot: '' },
        },
      )
      withSlot += 1
    }

    // 2) null/missing/empty slot becomes slots = [] (and removes slot)
    const resultRest = await collection.updateMany(
      {
        $or: [
          { slot: null },
          { slot: '' },
          { slot: { $exists: false }, slots: { $exists: false } },
        ],
      },
      {
        $set: { slots: [] },
        $unset: { slot: '' },
      },
    )

    return {
      withSlot,
      withoutSlot: resultRest.modifiedCount,
      total,
    }
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_EXTENSION_SLOTS_AT',
  async run({ db }): Promise<string> {
    const result = await MigrateExtensionSlots.renameSlotField(db)

    return `${result.total} extensões: ${result.withSlot} com slot, ${result.withoutSlot} sem`
  },
})
