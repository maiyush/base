// The fastify-decorators container only passes arguments to the constructor when
// `Reflect.getMetadata` exists: without this `configureServiceTest` builds the
// service with every dependency `undefined`, silently.
import 'reflect-metadata'

/**
 * The unit suite starts neither the kernel nor the database, and CI runs it **without** `.env.test`.
 * But a good part of the specs imports, transitively, `start/env.ts` — which
 * validates the whole environment on import and throws if a variable is missing. Before this
 * file those specs died with `Invalid environment variables` without
 * `.env.test` on the machine.
 *
 * Fills only the required minimum, and only what is missing: a present `.env.test`
 * still rules. The values are inert — no unit spec opens a
 * connection or signs a token with them.
 */
const MINIMAL_ENV: Readonly<Record<string, string>> = {
  NODE_ENV: 'test',
  DATABASE_URL: 'mongodb://127.0.0.1:27017/lowcodejs_unit',
  DB_DATABASE: 'lowcodejs_unit',
  DB_DATA_DATABASE: 'lowcodejs_unit_data',
  JWT_PUBLIC_KEY: 'dW5pdA==',
  JWT_PRIVATE_KEY: 'dW5pdA==',
  // 32 characters is the floor `secret()` enforces in `start/env.ts`; the value
  // stays inert (no unit spec signs anything with it).
  COOKIE_SECRET: 'unit-cookie-secret-com-32-caracteres',
  // Required and different from `COOKIE_SECRET` (`start/env.ts`).
  STORAGE_URL_SIGNING_KEY: 'unit-storage-url-signing-key-32-caracteres',
  APP_SERVER_URL: 'http://localhost:3000',
  APP_CLIENT_URL: 'http://localhost:5173',
  // With a password: the spec that starts the reader in `production` requires the password in the URL.
  REDIS_URL: 'redis://:unit@localhost:6379',
}

// `NODE_ENV` is forced, not just filled: the dev container arrives with
// `development`, and what depends on the mode (`secret-leak` only throws in `test`)
// started failing only there.
process.env.NODE_ENV = 'test'

for (const [name, value] of Object.entries(MINIMAL_ENV)) {
  if (process.env[name] === undefined || process.env[name]?.trim() === '')
    process.env[name] = value
}
