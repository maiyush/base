/**
 * Migration: trims the spaces at the ends of `name` in `users`, `user-groups`,
 * `tables` and `menus`.
 *
 * The input validators already `trim()`, but accounts and tables written before
 * (or through import) kept the space: the user " registered" showed up at the
 * top of the list sorted by name, before "A".
 *
 * Idempotent by construction: only touches a document whose `name` starts or ends
 * with a space. A name that is only spaces is not touched (it would become empty, and `name` is
 * required) — it is listed for whoever operates.
 *
 *   Docker: runs on its own on boot (`docker-entry-point.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/73-migrate-trim-entity-names.ts
 */
import type { ObjectId } from 'mongodb'

import { MigrationRunner } from '../runners/migration-runner'

type NamedDocument = {
  _id: ObjectId
  name?: string
}

const COLLECTIONS = ['users', 'user-groups', 'tables', 'menus'] as const

// A space (including the non-breaking one) at either end.
const PADDED_NAME = /^\s|\s$/

await MigrationRunner.runMigration({
  title: 'Nome sem espaco nas pontas (usuarios, grupos, tabelas e menus)',
  marker: 'MIGRATION_TRIM_ENTITY_NAMES_AT',
  async run({ db, logger }): Promise<{ summary: string }> {
    const parts: string[] = []

    for (const name of COLLECTIONS) {
      const collection = db.collection<NamedDocument>(name)
      const padded = await collection
        .find({ name: { $regex: PADDED_NAME } }, { projection: { name: 1 } })
        .toArray()

      let updated = 0
      for (const document of padded) {
        if (typeof document.name !== 'string') continue
        const trimmed = document.name.trim()

        if (trimmed.length === 0) {
          logger.item(`${name}: ${String(document._id)} tem nome so de espacos`)
          continue
        }

        await collection.updateOne(
          { _id: document._id },
          { $set: { name: trimmed } },
        )
        updated += 1
      }

      parts.push(`${name}: ${updated}`)
    }

    return { summary: `nomes ajustados — ${parts.join(', ')}` }
  },
})
