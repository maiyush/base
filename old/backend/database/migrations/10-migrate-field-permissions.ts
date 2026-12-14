/**
 * Migration: backfill of the per-context field visibility.
 *
 * For each field still without the `permissions` map, derives `list`/`form`/`detail`
 * from the legacy showIn* booleans: true -> PUBLIC (visible to everyone), false ->
 * NOBODY (hidden). Keeps the showIn* booleans intact.
 *
 * Idempotent via a marker in the Setting singleton:
 *   - MIGRATION_FIELD_PERMISSIONS_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/10-migrate-field-permissions.ts
 *   Prod: node database/migrations/10-migrate-field-permissions.js
 */

import type { Db } from 'mongodb'

import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Permissões de campo'

class MigrateFieldPermissions {
  static binding(visible: boolean): { kind: string; group: null } {
    if (visible) return { kind: 'PUBLIC', group: null }
    return { kind: 'NOBODY', group: null }
  }

  static async backfillFieldPermissions(
    db: Db,
  ): Promise<{ updated: number; total: number }> {
    const fields = db.collection('fields')
    const total = await fields.countDocuments()

    if (total === 0) return { updated: 0, total: 0 }

    const cursor = fields.find({
      $or: [{ permissions: { $exists: false } }, { permissions: null }],
    })

    let updated = 0
    for await (const field of cursor) {
      const permissions = {
        list: MigrateFieldPermissions.binding(Boolean(field.showInList)),
        form: MigrateFieldPermissions.binding(Boolean(field.showInForm)),
        detail: MigrateFieldPermissions.binding(Boolean(field.showInDetail)),
      }

      await fields.updateOne({ _id: field._id }, { $set: { permissions } })
      updated += 1
    }

    return { updated, total }
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_FIELD_PERMISSIONS_AT',
  async run({ db }): Promise<string> {
    const result = await MigrateFieldPermissions.backfillFieldPermissions(db)

    return `${result.updated} de ${result.total} campos atualizados`
  },
})
