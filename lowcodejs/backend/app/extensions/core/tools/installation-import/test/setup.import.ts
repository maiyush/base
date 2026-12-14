/**
 * Setup of the import plugin suite.
 *
 * The same as `tests/setup.e2e.ts` in everything, except one thing: it loads
 * `.env.test.import` (gitignored copy of `.env.test.import.example`) on top
 * of `.env.test`, which swaps the `DATABASE_URL`
 * to the `mongo-target` on port 27019. That way the suite does not touch the development
 * Mongo nor the database shared by the other e2e suites.
 *
 * The whole e2e setup cannot be imported: it calls `config({ override: true })`
 * on its own import, which would undo the swap. The connection life cycle, that
 * one yes, is shared -- it comes from `useIsolatedDatabases`.
 */
import 'reflect-metadata'

import { config } from 'dotenv'

import { TenantScope } from '#core/tenant-scope'
import { useIsolatedDatabases } from '#tests/database-lifecycle-fixtures'
import { sendRequestsFromTheApp } from '#tests/request-origin-fixtures'

// `override`: the last value wins, so the keys of `.env.test.local` (outside
// git) stay on top of the versioned `.env.test`.
config({ path: ['.env.test', '.env.test.local'], override: true })

// Without the file, the `DATABASE_URL` would stay the `.env.test` one and the suite
// would run on the wrong Mongo. It stops here, before connecting to anything.
const imported = config({ path: '.env.test.import', override: true })
if (imported.error) {
  throw new Error(
    'Falta o backend/.env.test.import. Crie a partir do modelo: cp .env.test.import.example .env.test.import',
  )
}

// Spec fixtures and cleanup run outside a request, and `ScopedCollection`
// throws without a plane in the context — the same fallback `tests/setup.e2e.ts` turns on.
// Without it every `stores.x.collection().deleteMany({})` of `beforeEach` fell into
// "Escopo ausente" and the whole suite was red.
TenantScope.setScopeFallbackForTests()

// Writes go out with the app's `Origin`, as in the e2e setup.
sendRequestsFromTheApp()

useIsolatedDatabases('test_import')
