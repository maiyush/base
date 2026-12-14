/**
 * Migration: aligns the table slug kept in each relationship definition with
 * the table's current slug.
 *
 * Renaming a table re-pointed the RELATIONSHIP fields but left
 * `source.table.slug` / `target.table.slug` of the definitions with the old
 * slug. The relationship routes match a definition to the route table by
 * slug, so the renamed table lost its own relationships, and a new table
 * that took the old slug passed every relationship route guard on them.
 * The rename now updates the definitions; this repairs the ones
 * written before.
 *
 * The table is found by the `_id` the definition keeps, in the system
 * database, across every workspace (definitions and tables carry the same
 * `workspace`). A definition whose table no longer exists is left alone.
 *
 * Idempotent by construction: only a slug that differs is rewritten.
 *
 *   Docker: runs by itself at boot (`docker-entry-point.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/78-migrate-relationship-definition-table-slugs.ts
 */
import type { ObjectId } from 'mongodb'

import { MigrationRunner } from '../runners/migration-runner'

type Endpoint = { table?: { _id?: ObjectId; slug?: string } }

type DefinitionDocument = {
  _id: ObjectId
  source?: Endpoint
  target?: Endpoint
}

type TableDocument = { _id: ObjectId; slug?: string }

await MigrationRunner.runMigration({
  title: 'Slug da tabela nas definicoes de relacionamento alinhado',
  marker: 'MIGRATION_RELATIONSHIP_DEFINITION_TABLE_SLUGS_AT',
  async run({ db }): Promise<{ summary: string }> {
    const definitions = db.collection<DefinitionDocument>(
      'relationship-definitions',
    )
    const tables = db.collection<TableDocument>('tables')

    let fixed = 0
    for await (const definition of definitions.find(
      {},
      { projection: { source: 1, target: 1 } },
    )) {
      for (const side of ['source', 'target'] as const) {
        const endpoint = definition[side]?.table
        if (!endpoint?._id) continue

        const table = await tables.findOne(
          { _id: endpoint._id },
          { projection: { slug: 1 } },
        )
        if (!table?.slug || table.slug === endpoint.slug) continue

        await definitions.updateOne(
          { _id: definition._id },
          { $set: { [`${side}.table.slug`]: table.slug } },
        )
        fixed++
      }
    }

    return { summary: `pontas corrigidas: ${fixed}` }
  },
})
