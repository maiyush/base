/**
 * Migration: the system groups get the CSV capabilities that migration 90
 * missed (decision #63).
 *
 * A `GROUP` binding on `EXPORT_ROW_CSV` / `IMPORT_ROW_CSV` only allows whoever is
 * in the group **and** whose group holds the capability. Migration 90 copied the
 * capability only to groups that had `VIEW_ROW` / `CREATE_ROW` at that moment,
 * and the system-group seeder never adds a capability to a group that already
 * exists. A REGISTERED (or MANAGER / ADMINISTRATOR) group left without it made
 * the CSV menu disappear for its members even with the table set to their group.
 *
 * Only the **system** groups (`slug` in `ROLE`) are touched: a custom group
 * whose owner revoked the capability on purpose is not given it back. Whoever
 * has `VIEW_ROW` gets `EXPORT_ROW_CSV`, and whoever has `CREATE_ROW` gets
 * `IMPORT_ROW_CSV`. Both `Permission` documents are created by upsert.
 *
 * The groups live in the system database on both data drivers, so only the raw
 * Mongo driver is used. Idempotent: `$addToSet` does not duplicate. Marker in the
 * instance Setting:
 *   - MIGRATION_SYSTEM_GROUPS_CSV_CAPABILITIES_AT
 *
 *   Docker: runs in the post-deploy command (`scripts/migrate.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/92-migrate-system-groups-csv-capabilities.ts
 */

import { ROLE, TABLE_PERMISSION } from '@lowcodejs/shared'

import { Capability } from './_shared.capability'
import type { MigrationOutcome } from '../runners/migration-runner'
import { MigrationRunner } from '../runners/migration-runner'

/** New action -> the action whose capability (group) it follows. */
const INHERITS = [
  {
    added: TABLE_PERMISSION.EXPORT_ROW_CSV,
    source: TABLE_PERMISSION.VIEW_ROW,
  },
  {
    added: TABLE_PERMISSION.IMPORT_ROW_CSV,
    source: TABLE_PERMISSION.CREATE_ROW,
  },
] as const

await MigrationRunner.runMigration({
  title: 'Capacidades de CSV nos grupos de sistema',
  marker: 'MIGRATION_SYSTEM_GROUPS_CSV_CAPABILITIES_AT',
  async run({ db, logger }): Promise<MigrationOutcome> {
    const permissions = db.collection('permissions')
    const groups = db.collection('user-groups')
    const now = new Date()
    const systemSlugs = Object.values(ROLE)

    let granted = 0
    let pending = false
    for (const { added, source } of INHERITS) {
      const sourcePermission = await permissions.findOne({ slug: source })
      if (!sourcePermission) {
        // New installation: the seeder has not created any permission yet.
        // Keeps the marker for after the seed.
        pending = true
        continue
      }

      const created = await Capability.ensureCapability(permissions, added, now)
      if (!created) continue

      granted += await Capability.grantCapability(
        groups,
        { slug: { $in: systemSlugs }, permissions: sourcePermission._id },
        created._id,
        now,
      )
    }
    logger.item(`${granted} grupo(s) de sistema atualizado(s)`)

    const summary = `${granted} grupo(s) de sistema com a capacidade nova`
    if (pending) {
      return {
        summary: `${summary}; permissão de origem ainda não semeada`,
        keepPending: true,
      }
    }
    return summary
  },
})
