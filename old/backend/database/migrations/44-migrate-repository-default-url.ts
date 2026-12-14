/**
 * Migration: fixes the apps repository address that was stored
 * pointing to the **site** instead of the API.
 *
 * The original default was `https://net.lowcodejs.org`, which is the frontend. The
 * catalog is read server to server at
 * `GET <url>/tables/apps/rows/paginated`, so the call fell into the
 * TanStack Start SSR and came back 500.
 *
 * Changing the constant is not enough: the Mongoose default only applies to a document
 * that never wrote the field, and whoever opened `/settings` and saved once was left with
 * the old value persisted — the form itself sends the default when the
 * field is empty.
 *
 * The filter matches the **exact** old value: an address the operator chose
 * (internal repository, the installation itself) is never touched. And it runs without a
 * scope filter on purpose — `REPOSITORY_URL` exists in the installation's Setting and in
 * each workspace's.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_REPOSITORY_API_URL_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/44-migrate-repository-default-url.ts
 *   Prod: node database/migrations/44-migrate-repository-default-url.js
 */

import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Repositorio de apps: endereco da API'

const SITE_URL = 'https://net.lowcodejs.org'
const API_URL = 'https://api.net.lowcodejs.org'

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_REPOSITORY_API_URL_AT',
  async run({ db, logger }): Promise<string> {
    const result = await db
      .collection('settings')
      .updateMany(
        { REPOSITORY_URL: SITE_URL },
        { $set: { REPOSITORY_URL: API_URL } },
        { upsert: false },
      )

    logger.item(`${result.modifiedCount} documento(s) em settings`)

    return `${result.modifiedCount} configuracao(oes) apontando para ${API_URL}`
  },
})
