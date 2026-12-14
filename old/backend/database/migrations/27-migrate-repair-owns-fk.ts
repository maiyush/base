/**
 * Migration: repairs the inline FKs of OWNS_FK relationships removed by migration 23.
 *
 * Migration 23 (`backfillExistingDefinitions`) processed *every*
 * definition, including those migration 17 had already converted from links to
 * inline FK. For each row with `row[fieldSlug]` set, 23 created a
 * link and ran `$unset { [fieldSlug]: '' }`, erasing the FK.
 *
 * This migration reverts that effect for OWNS_FK definitions (not N:N):
 *   1. For each non-trashed definition that has links AND is OWNS_FK:
 *      a. Determines the owner side (non-multiple side; source by convention in 1:1).
 *      b. For each link: if the owner's row has no FK, restores
 *         `$set: { [ownerFieldSlug]: otherId }`.
 *      c. After restoring: deletes the definition's links
 *         (OWNS_FK does not use links; the FK is the single source of truth).
 *   2. N:N (both multiple) is skipped, since its links are correct.
 *
 * Idempotent: if the links were already deleted or the FK already restored, the
 * loop is a no-op per definition. The marker is written at the end if no
 * definition diverged.
 *
 * Idempotent via a marker in the Setting singleton:
 *   MIGRATION_REPAIR_OWNS_FK_AT
 *
 * Usage:
 *   node --import @swc-node/register/esm-register database/migrations/27-migrate-repair-owns-fk.ts
 *   (on Docker boot it runs through scripts/migrations/27-migrate-repair-owns-fk.sh)
 *
 * Environment variables required:
 *   DATABASE_URL     - MongoDB connection string
 *   DB_DATABASE      - System database name (fields, tables, relationship-*)
 *   DB_DATA_DATABASE - Data database name (dynamic row collections)
 */

import type { Db } from 'mongodb'

import type { DefinitionDoc, LinkDoc } from './_shared.relationship-migration'
import { RelationshipMigration } from './_shared.relationship-migration'
import { MigrationRunner } from '../runners/migration-runner'
import type { TaskLogger } from '../runners/task-logger'

const TITLE = 'Reparo de FKs inline (OWNS_FK) apagadas pela migration 23'

class MigrateRepairOwnsFk {
  static async repairDefinition(
    systemDb: Db,
    dataDb: Db,
    def: DefinitionDoc,
    logger: TaskLogger,
  ): Promise<'repaired' | 'skipped' | 'noop'> {
    const linksCol = systemDb.collection<LinkDoc>('relationship-links')

    // Owner side: non-multiple (1:N); source by convention in 1:1
    const { manyToMany, ownerSide, ownerEndpoint } =
      await RelationshipMigration.resolveOwnerSide(systemDb, def)

    // N:N: the links are correct, skip
    if (manyToMany) return 'skipped'

    // Counts the links before deciding any write: no link, nothing to do.
    const linkCount = await linksCol.countDocuments({
      relationshipId: def._id,
    })
    if (linkCount === 0) return 'noop'
    const ownerFieldSlug = ownerEndpoint.field.slug
    const ownerCol = dataDb.collection(ownerEndpoint.table.slug)

    const links = await linksCol.find({ relationshipId: def._id }).toArray()
    let restored = 0

    for (const link of links) {
      const { ownerRowId, otherId } = RelationshipMigration.linkEndsFor(
        link,
        ownerSide,
      )

      const ownerRow = await ownerCol.findOne(
        { _id: ownerRowId },
        { projection: { [ownerFieldSlug]: 1 } },
      )
      if (!ownerRow) continue
      if (ownerRow[ownerFieldSlug]) continue // FK already exists

      await ownerCol.updateOne(
        { _id: ownerRowId },
        { $set: { [ownerFieldSlug]: otherId } },
      )
      restored++
    }

    await linksCol.deleteMany({ relationshipId: def._id })

    logger.item(
      `${ownerEndpoint.table.slug}.${ownerFieldSlug}: ${restored} FKs restauradas, ${links.length} links removidos`,
    )
    return 'repaired'
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_REPAIR_OWNS_FK_AT',
  withDataConnection: true,
  async run({ db, dataDb: rawDataDb, logger }): Promise<string> {
    const systemDb = db
    if (!rawDataDb) throw new Error('withDataConnection sem database de dados')
    const dataDb = rawDataDb

    const defsCol = systemDb.collection<DefinitionDoc>(
      'relationship-definitions',
    )
    const defs = await defsCol.find({ trashed: { $ne: true } }).toArray()

    let repaired = 0
    let skipped = 0
    let noop = 0

    for (const def of defs) {
      const result = await MigrateRepairOwnsFk.repairDefinition(
        systemDb,
        dataDb,
        def,
        logger,
      )
      if (result === 'repaired') repaired++
      if (result === 'skipped') skipped++
      if (result === 'noop') noop++
    }

    return `${repaired} definitions reparadas, ${skipped} N:N mantidas, ${noop} sem links (já ok)`
  },
})
