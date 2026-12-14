/**
 * Migration: writes `users.locale` = `pt-BR` on the account that has no language yet.
 *
 * The account language goes in the token claims and is the one of the e-mail and the job
 * (`i18n.md` §3). Expand, migrate, contract (`backend.md` §4.13):
 *
 *   - expand: the model reads the account without the field as `pt-BR` (default), and the
 *     one created by the previous image during the deploy too;
 *   - migrate: this migration writes `pt-BR`, the base language, which was the one of
 *     every account until now;
 *   - contract: the field becomes required in the next deploy, after
 *     this one ran on every installation.
 *
 * Idempotent: only touches the account without `locale`.
 *
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/82-migrate-backfill-user-locale.ts
 */
import type { ObjectId } from 'mongodb'

import type { MigrationOutcome } from '../runners/migration-runner'
import { MigrationRunner } from '../runners/migration-runner'

type UserDocument = {
  _id: ObjectId
  locale?: string
}

await MigrationRunner.runMigration({
  title: 'Idioma da conta (users.locale)',
  marker: 'MIGRATION_USER_LOCALE_AT',
  async run({ db }): Promise<MigrationOutcome> {
    const result = await db
      .collection<UserDocument>('users')
      .updateMany({ locale: { $exists: false } }, { $set: { locale: 'pt-BR' } })

    return { summary: `${result.modifiedCount} conta(s) com idioma pt-BR` }
  },
})
