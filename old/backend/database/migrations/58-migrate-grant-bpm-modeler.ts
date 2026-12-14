/**
 * Migration: creates `USE_BPM_MODELER` and grants it to whoever already has `USE_CLONE_TABLE`.
 *
 * The BPM Modeler creates tables and writes code into their methods -- the same
 * population that can already clone a table through the tool. It does not inherit from
 * `MANAGE_TOOLS` on purpose: that one now only means administering the
 * extension registry (see migration 53).
 *
 * It does not depend on the seeder: the `Permission` is created here by upsert -- the
 * migrations run **before** the seeders on boot. The seeder repeats the upsert
 * afterwards, idempotently. A new installation, without `USE_CLONE_TABLE` seeded yet,
 * holds the marker and reprocesses on the next boot.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_GRANT_BPM_MODELER_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/58-migrate-grant-bpm-modeler.ts
 *   Prod: node database/migrations/58-migrate-grant-bpm-modeler.js
 */

import { Capability } from './_shared.capability'
import type { MigrationOutcome } from '../runners/migration-runner'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Capacidade do BPM Modeler'

const SOURCE_SLUG = 'USE_CLONE_TABLE'

const CAPABILITY = { slug: 'USE_BPM_MODELER' }

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_GRANT_BPM_MODELER_AT',
  async run({ db, logger }): Promise<MigrationOutcome> {
    const permissions = db.collection('permissions')
    const groups = db.collection('user-groups')
    const now = new Date()

    const source = await permissions.findOne({ slug: SOURCE_SLUG })
    if (!source) {
      return {
        summary: `permissão ${SOURCE_SLUG} ainda não semeada, nada a conceder`,
        keepPending: true,
      }
    }

    const capability = await Capability.ensureCapability(
      permissions,
      CAPABILITY.slug,
      now,
    )
    if (!capability) {
      return { summary: 'permissão não pôde ser criada', keepPending: true }
    }

    const modified = await Capability.grantCapability(
      groups,
      { permissions: source._id },
      capability._id,
      now,
    )

    logger.item(
      `${modified} grupo(s) com ${SOURCE_SLUG} receberam ${CAPABILITY.slug}`,
    )

    return `${modified} grupo(s) herdaram ${CAPABILITY.slug}`
  },
})
