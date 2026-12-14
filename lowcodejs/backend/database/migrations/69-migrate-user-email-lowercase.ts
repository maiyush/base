/**
 * Migration: writes `users.email` in lower case.
 *
 * The input validator started lowercasing the e-mail (sign-up, sign-in,
 * recovery, profile, user CRUD). An account written before with an upper case letter
 * would stop matching on login, and the case-sensitive unique index let
 * `LOCAL@x` and `local@x` exist together.
 *
 * An e-mail whose lower-case form already belongs to another account is not touched: the
 * conflict is listed with both ids, the marker stays pending and the next
 * pass tries again after whoever operates resolves it.
 *
 *   Docker: runs on its own on boot (`docker-entry-point.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/69-migrate-user-email-lowercase.ts
 */
import type { ObjectId } from 'mongodb'

import type { MigrationOutcome } from '../runners/migration-runner'
import { MigrationRunner } from '../runners/migration-runner'

type UserDocument = {
  _id: ObjectId
  email?: string
}

await MigrationRunner.runMigration({
  title: 'E-mail de usuario em minusculas',
  marker: 'MIGRATION_USER_EMAIL_LOWERCASE_AT',
  async run({ db, logger }): Promise<MigrationOutcome> {
    const users = db.collection<UserDocument>('users')

    const mixed = await users
      .find({ email: { $regex: '[A-Z]' } }, { projection: { email: 1 } })
      .toArray()

    let updated = 0
    let conflicts = 0

    for (const user of mixed) {
      if (!user.email) continue
      const lower = user.email.toLowerCase()

      const owner = await users.findOne(
        { email: lower, _id: { $ne: user._id } },
        { projection: { _id: 1 } },
      )

      if (owner) {
        conflicts += 1
        logger.item(
          `${user.email}: ${String(user._id)} colide com ${String(owner._id)}`,
        )
        continue
      }

      await users.updateOne({ _id: user._id }, { $set: { email: lower } })
      updated += 1
    }

    if (conflicts > 0) {
      return {
        summary: `${updated} e-mail(s) normalizado(s); ${conflicts} conflito(s) acima, resolva e reinicie`,
        keepPending: true,
      }
    }

    return { summary: `${updated} e-mail(s) normalizado(s)` }
  },
})
