/**
 * Migration: creates the unique index on `users.email` — after checking it can.
 *
 * The e-mail identifies the account in everything that matters: it is how login
 * finds the user, and what the recovery code is scoped by. Without
 * uniqueness in the database, `PUT /profile` wrote the MASTER's e-mail into any
 * profile and the recovery of their account started matching two documents —
 * `findOne` decides by collection order, not by owner.
 *
 * The index is **not** created blindly: an installation that already has a duplicate
 * written would make `createIndex` blow up, and in the boot's `ensureIndexes` that becomes
 * silent noise nobody reads. Here the duplicate is listed with the ids of
 * each side, the marker stays pending and the next pass tries again — whoever
 * operates resolves the conflict and restarts.
 *
 * Idempotent by construction (`createIndex` of the same index is a no-op) and via a
 * marker in the instance Setting:
 *   - MIGRATION_USER_EMAIL_UNIQUE_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/54-migrate-user-email-unique.ts
 *   Prod: node database/migrations/54-migrate-user-email-unique.js
 */

import type { ObjectId } from 'mongodb'

import type { MigrationOutcome } from '../runners/migration-runner'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Unicidade de e-mail na collection de usuarios'

type UserDocument = {
  _id: ObjectId
  email?: string
}

type DuplicateGroup = {
  _id: string | null
  count: number
  ids: ObjectId[]
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_USER_EMAIL_UNIQUE_AT',
  async run({ db, logger }): Promise<MigrationOutcome> {
    const users = db.collection<UserDocument>('users')

    const duplicates = await users
      .aggregate<DuplicateGroup>([
        {
          $group: {
            _id: '$email',
            count: { $sum: 1 },
            ids: { $push: '$_id' },
          },
        },
        { $match: { count: { $gt: 1 } } },
        { $sort: { count: -1 } },
      ])
      .toArray()

    if (duplicates.length > 0) {
      for (const group of duplicates) {
        logger.item(
          `${group._id ?? '(sem e-mail)'}: ${group.count} contas — ${group.ids
            .map((id) => String(id))
            .join(', ')}`,
        )
      }

      return {
        summary: `${duplicates.length} e-mail(s) duplicado(s); resolva os conflitos acima e reinicie — o indice nao foi criado`,
        keepPending: true,
      }
    }

    await users.createIndex(
      { email: 1 },
      { unique: true, name: 'email_unique' },
    )

    return { summary: 'indice unico `email_unique` criado' }
  },
})
