/**
 * Migration: backfill of the table's new permission model.
 *
 * For each table still without the `permissions` map, derives:
 *   - `permissions`: per-action binding (Group|Public|Nobody) from the legacy
 *     `visibility`, following the spec's "Colaboracao" matrix.
 *   - `members`: the `owner` becomes an OWNER member and each `administrators` becomes ADMIN.
 *
 * "Logged-in user / all groups" is mapped to the Registered group (every
 * logged-in user satisfies it through the hierarchy). "Visitor" becomes PUBLIC.
 * The other actions stay NOBODY (only owner and guests, who have access through
 * their own profiles).
 *
 * Idempotent via a marker in the Setting singleton:
 *   - MIGRATION_TABLE_PERMISSIONS_AT
 *
 * Does not remove the legacy fields (visibility/collaboration/administrators).
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/09-migrate-table-permissions.ts
 *   Prod: node database/migrations/09-migrate-table-permissions.js
 */

import type { ObjectId, Db } from 'mongodb'

import { MigrationRunner } from '../runners/migration-runner'
import type { TaskLogger } from '../runners/task-logger'

const TITLE = 'Permissões de tabela'

type Binding = { kind: string; group: ObjectId | null }

const TABLE_ACTIONS = [
  'VIEW_TABLE',
  'UPDATE_TABLE',
  'CREATE_FIELD',
  'UPDATE_FIELD',
  'REMOVE_FIELD',
  'VIEW_FIELD',
  'CREATE_ROW',
  'UPDATE_ROW',
  'REMOVE_ROW',
  'VIEW_ROW',
]

class MigrateTablePermissions {
  static buildPermissions(
    visibility: string | undefined,
    registeredId: ObjectId | null,
  ): Record<string, Binding> {
    const nobody = (): Binding => ({ kind: 'NOBODY', group: null })
    const publicAll = (): Binding => ({ kind: 'PUBLIC', group: null })
    const registered = (): Binding => ({ kind: 'GROUP', group: registeredId })

    const permissions: Record<string, Binding> = {}
    for (const action of TABLE_ACTIONS) {
      permissions[action] = nobody()
    }

    if (visibility === 'RESTRICTED') {
      permissions.VIEW_TABLE = registered()
      permissions.VIEW_ROW = registered()
    }

    if (visibility === 'OPEN') {
      permissions.VIEW_TABLE = registered()
      permissions.VIEW_ROW = registered()
      permissions.CREATE_ROW = registered()
    }

    if (visibility === 'PUBLIC') {
      permissions.VIEW_TABLE = publicAll()
      permissions.VIEW_ROW = publicAll()
      permissions.CREATE_ROW = registered()
    }

    if (visibility === 'FORM') {
      permissions.CREATE_ROW = publicAll()
    }

    // PRIVATE (and anything else) -> everything NOBODY (only owner and guests).
    return permissions
  }

  static buildMembers(
    owner: ObjectId | null,
    administrators: ObjectId[],
  ): Array<{ user: ObjectId; profile: string }> {
    const members: Array<{ user: ObjectId; profile: string }> = []

    if (owner) {
      members.push({ user: owner, profile: 'OWNER' })
    }

    for (const admin of administrators ?? []) {
      if (!admin) continue
      if (owner && admin.toString() === owner.toString()) continue
      members.push({ user: admin, profile: 'ADMIN' })
    }

    return members
  }

  static async backfillTablePermissions(
    db: Db,
    logger: TaskLogger,
  ): Promise<{ updated: number; total: number }> {
    const tables = db.collection('tables')
    const total = await tables.countDocuments()

    if (total === 0) return { updated: 0, total: 0 }

    const groups = db.collection('user-groups')
    const registered = await groups.findOne({ slug: 'REGISTERED' })
    const registeredId = registered?._id ?? null

    if (!registeredId) {
      logger.item(
        'grupo Registered não encontrado: ações de usuário logado caem para NOBODY',
      )
    }

    const cursor = tables.find({
      $or: [{ permissions: { $exists: false } }, { permissions: null }],
    })

    let updated = 0
    for await (const table of cursor) {
      const permissions = MigrateTablePermissions.buildPermissions(
        table.visibility,
        registeredId,
      )
      const members = MigrateTablePermissions.buildMembers(
        table.owner,
        table.administrators ?? [],
      )

      await tables.updateOne(
        { _id: table._id },
        { $set: { permissions, members } },
      )
      updated += 1
    }

    return { updated, total }
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_TABLE_PERMISSIONS_AT',
  async run({ db, logger }): Promise<string> {
    const result = await MigrateTablePermissions.backfillTablePermissions(
      db,
      logger,
    )

    return `${result.updated} de ${result.total} tabelas atualizadas`
  },
})
