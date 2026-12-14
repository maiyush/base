/**
 * Migration: converts the links (RelationshipLink) of **1:1 and 1:N**
 * relationships into a single inline FK in the row itself (FK-inline model).
 * N:N stays in the pivot (links preserved).
 *
 * For each RelationshipDefinition:
 *  1. Derives the cardinality of both fields (`multiple`). N:N is skipped.
 *  2. Determines the side that owns the FK (OWNS_FK): the non-multiple side (1:N)
 *     or the source by convention (1:1).
 *  3. Maps each link to `ownerRow[ownerFieldSlug] = otherId` (single FK).
 *     Detects conflicts (same owner pointing to >1 other = data loss): if any,
 *     **fails** the definition (keeps the links, does not write the marker).
 *  4. Writes the FKs into the owner's rows (data collation).
 *  5. Removes that definition's links (`deleteMany`).
 *  6. Adjusts the owner's `_schema` to the single FK path (the reverse side keeps a
 *     transient array). Missing owner rows (orphan links) are tolerated and logged.
 *
 * Idempotent: the 2nd run finds 0 links (already removed), no-op per definition;
 * the `_schema` is rewritten idempotently. The marker is only written if no
 * definition diverges (conflict).
 *
 * Idempotent via a marker in the Setting singleton:
 *   MIGRATION_RELATIONSHIP_LINKS_TO_FK_AT
 *
 * Usage:
 *   node --import @swc-node/register/esm-register database/migrations/17-migrate-relationship-links-to-fk.ts
 *   node --import @swc-node/register/esm-register database/migrations/17-migrate-relationship-links-to-fk.ts -- --force
 *   (on Docker boot it runs through scripts/migrations/17-migrate-relationship-links-to-fk.sh)
 *
 * Environment variables required:
 *   DATABASE_URL     - MongoDB connection string
 *   DB_DATABASE      - System database name (fields, tables, relationship-*)
 *   DB_DATA_DATABASE - Data database name (dynamic row collections)
 */

import { ObjectId, type Db } from 'mongodb'

import type { DefinitionDoc, LinkDoc } from './_shared.relationship-migration'
import { RelationshipMigration } from './_shared.relationship-migration'
import type { MigrationOutcome } from '../runners/migration-runner'
import { MigrationRunner } from '../runners/migration-runner'
import type { TaskLogger } from '../runners/task-logger'

const TITLE = 'Relacionamentos links para FK (1:1/1:N)'

type Outcome = 'migrated' | 'skipped' | 'failed'

class MigrateRelationshipLinksToFk {
  static async migrateDefinition(
    systemDb: Db,
    dataDb: Db,
    def: DefinitionDoc,
    logger: TaskLogger,
  ): Promise<Outcome> {
    const tablesCol = systemDb.collection('tables')
    const linksCol = systemDb.collection<LinkDoc>('relationship-links')

    // FK owner side: the non-multiple one (1:N); source by convention in 1:1.
    const {
      sourceMultiple,
      targetMultiple,
      manyToMany,
      ownerSide,
      ownerEndpoint,
      otherEndpoint,
    } = await RelationshipMigration.resolveOwnerSide(systemDb, def)

    // N:N (both multiple) stays in the pivot; not converted.
    if (manyToMany) {
      logger.item(`${def.name ?? def._id}: N:N, mantém pivô`)
      return 'skipped'
    }

    const ownerSlug = ownerEndpoint.table.slug
    const ownerFieldSlug = ownerEndpoint.field.slug
    const otherTableId = otherEndpoint.table._id

    const links = await linksCol.find({ relationshipId: def._id }).toArray()

    // ownerRowId -> otherId (single FK). Conflict = owner with >1 target (loss).
    const fkByOwner = new Map<string, ObjectId>()
    for (const link of links) {
      const { ownerRowId, otherId } = RelationshipMigration.linkEndsFor(
        link,
        ownerSide,
      )

      const key = ownerRowId.toString()
      const existing = fkByOwner.get(key)
      if (existing && existing.toString() !== otherId.toString()) {
        logger.item(
          `${def.name ?? def._id}: conflito, owner ${key} aponta p/ >1 alvo (mantém links)`,
        )
        return 'failed'
      }
      fkByOwner.set(key, otherId)
    }

    // Writes the single FK into the owner's rows (data collation).
    const ownerCol = dataDb.collection(ownerSlug)
    let written = 0
    let orphan = 0
    for (const [ownerRowId, otherId] of fkByOwner) {
      const result = await ownerCol.updateOne(
        { _id: new ObjectId(ownerRowId) },
        { $set: { [ownerFieldSlug]: otherId } },
      )
      if (result.matchedCount > 0) written++
      if (result.matchedCount === 0) orphan++
    }

    // Removes this definition's links (1:1/1:N no longer use the pivot).
    await linksCol.deleteMany({ relationshipId: def._id })

    // Owner's _schema: single FK path (ref to the pointed table).
    await tablesCol.updateOne(
      { _id: ownerEndpoint.table._id },
      {
        $set: {
          [`_schema.${ownerFieldSlug}`]:
            RelationshipMigration.ownerSchemaFragment(otherTableId),
        },
      },
    )

    let cardinality = '1:N'
    if (!sourceMultiple && !targetMultiple) cardinality = '1:1'
    logger.item(
      `${def.name ?? def._id} (${cardinality}): ${written} FK escritas, ${orphan} órfãs, ${links.length} links removidos`,
    )
    return 'migrated'
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_RELATIONSHIP_LINKS_TO_FK_AT',
  withDataConnection: true,
  async run({ db, dataDb: rawDataDb, logger }): Promise<MigrationOutcome> {
    const systemDb = db
    if (!rawDataDb) throw new Error('withDataConnection sem database de dados')
    const dataDb = rawDataDb

    const defsCol = systemDb.collection<DefinitionDoc>(
      'relationship-definitions',
    )
    const defs = await defsCol.find({}).toArray()

    let migrated = 0
    let skipped = 0
    let failed = 0
    for (const def of defs) {
      const result = await MigrateRelationshipLinksToFk.migrateDefinition(
        systemDb,
        dataDb,
        def,
        logger,
      )
      if (result === 'migrated') migrated++
      if (result === 'skipped') skipped++
      if (result === 'failed') failed++
    }

    return {
      summary: `${migrated} convertidos, ${skipped} N:N mantidos, ${failed} com conflito`,
      // Marker only when no definition diverged; pending ones are reprocessed.
      keepPending: failed > 0,
    }
  },
})
