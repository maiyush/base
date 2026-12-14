/**
 * Migration: grants the per-tool capabilities to whoever already had
 * `MANAGE_TOOLS`.
 *
 * `MANAGE_TOOLS` was effectively root: the **same** capability exported the whole
 * table ignoring the row guard, imported a script executed on the server,
 * cloned someone else's data, connected to an arbitrary Mongo and turned off the row
 * guard. The five tools now require their own capability, and
 * `MANAGE_TOOLS` kept what its name says: administering the extension
 * registry.
 *
 * Without this migration the update breaks access for whoever already used the
 * tools: the new capability is in no group, and the route answers
 * 403 to everyone who is not MASTER (who bypasses through `isMaster`, and so
 * does not notice).
 *
 * It does not depend on the seeder: the four `Permission` are created here by
 * upsert -- migrations run **before** the seeders on boot, and without the
 * documents there would be no id to put in the group. The seeder does the same upsert
 * afterwards, idempotently.
 *
 * The `$addToSet` reaches the groups of both planes (installation and workspace): the
 * collection is scoped, but here access is through the raw driver, without the plugin.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_GRANT_TOOL_CAPABILITIES_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/53-migrate-grant-tool-capabilities.ts
 *   Prod: node database/migrations/53-migrate-grant-tool-capabilities.js
 */

import { Capability } from './_shared.capability'
import type { MigrationOutcome } from '../runners/migration-runner'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Capacidades por ferramenta'

const SOURCE_SLUG = 'MANAGE_TOOLS'

const TOOL_CAPABILITIES = [
  'USE_CLONE_TABLE',
  'USE_TABLE_IMPORT_EXPORT',
  'USE_TEST_DATA_GENERATOR',
  'USE_INSTALLATION_IMPORT',
] as const

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_GRANT_TOOL_CAPABILITIES_AT',
  async run({ db, logger }): Promise<MigrationOutcome> {
    const permissions = db.collection('permissions')
    const groups = db.collection('user-groups')
    const now = new Date()

    const source = await permissions.findOne({ slug: SOURCE_SLUG })
    if (!source) {
      // New installation: the seeder has not created any permission yet, and there is no
      // group with `MANAGE_TOOLS` to inherit from. Holds the marker to reprocess.
      return {
        summary: `permissão ${SOURCE_SLUG} ainda não semeada, nada a conceder`,
        keepPending: true,
      }
    }

    const grantedIds: unknown[] = []

    for (const slug of TOOL_CAPABILITIES) {
      const created = await Capability.ensureCapability(permissions, slug, now)
      if (created) grantedIds.push(created._id)
    }

    const modified = await Capability.grantCapability(
      groups,
      { permissions: source._id },
      { $each: grantedIds },
      now,
    )

    logger.item(
      `${grantedIds.length} capacidade(s) criada(s), ${modified} grupo(s) com ${SOURCE_SLUG} atualizado(s)`,
    )

    return `${modified} grupo(s) herdaram as capacidades por ferramenta`
  },
})
