import { execSync } from 'node:child_process'
import { createHmac } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { typed } from './narrow'

/**
 * Run environment (docs/USER-FLOWS.md 0.2): URLs, data driver, Setup secret and
 * the container utilities (Redis/Mongo/API log). Never touches the product.
 */
export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3000'
export const APP_URL = requiredEnv('E2E_BASE_URL')

let driver: 'mongo' | 'postgres' = 'mongo'
if (process.env.E2E_DATA_DRIVER === 'postgres') driver = 'postgres'
export const DRIVER = driver

export const PASSWORD = process.env.E2E_PASSWORD ?? 'Senha@Forte123'
export const MASTER_EMAIL = process.env.E2E_MASTER_EMAIL ?? 'master@e2e.local'
export const MASTER_PASSWORD =
  process.env.E2E_MASTER_PASSWORD ?? 'Master@E2e2026'

/** System name and default workspace name saved in SETUP-03. */
export const SYSTEM_NAME = 'LowCode E2E'
export const WORKSPACE_NAME = 'Ambiente E2E'
export const WS_A = process.env.E2E_WORKSPACE ?? 'ambiente-e2e'
export const WS_B = 'e2e-outro'

const ROOT = join(import.meta.dirname, '..', '..', '..')

/** Reads a key from a `.env` file. */
function envFileValue(file: string, key: string): string | undefined {
  if (!existsSync(file)) return undefined
  const line = readFileSync(file, 'utf8')
    .split('\n')
    .find((l) => l.startsWith(`${key}=`))
  return line?.slice(key.length + 1).trim() || undefined
}

/** Reads a key from the root .env (the same docker compose uses). */
export function dotenv(key: string): string | undefined {
  return envFileValue(join(ROOT, '.env'), key)
}

/**
 * Reads a key the way the running API reads it: the process variable beats `backend/.env` (the
 * API `dotenv` does not override the environment), so the run that starts the API with another database
 * exports the same variables to the runner.
 */
export function backendEnv(key: string): string | undefined {
  return process.env[key] ?? envFileValue(join(ROOT, 'backend', '.env'), key)
}

export function sh(cmd: string): string {
  return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

/** Required runner variable: no default, so a missing one fails the run up front. */
export function requiredEnv(key: string): string {
  const value = process.env[key]
  if (value) return value
  throw new Error(`Defina ${key} (docs/TEST-PLAN.md §1.1)`)
}

/**
 * Bootstrap secret: `E2E_SETUP_SECRET` or the .env `SETUP_BOOTSTRAP_SECRET`.
 * The API runs outside a container (`pnpm dev`, `backend/docker-compose.yml`
 * only has the infra), so there is no container log to read the printed secret from.
 */
export function setupSecret(): string {
  const fromEnv =
    process.env.E2E_SETUP_SECRET ??
    backendEnv('SETUP_BOOTSTRAP_SECRET') ??
    dotenv('SETUP_BOOTSTRAP_SECRET')
  if (fromEnv) return fromEnv
  throw new Error(
    'Defina E2E_SETUP_SECRET com o segredo de bootstrap impresso pela API no boot',
  )
}

/**
 * Resets the rate limiter counters (sign-in, sign-up, codes, setup steps). The leading `*`
 * matters: the API prefixes its Redis keys per environment (`lowcodejs:<env>:ratelimit:`),
 * and a bare `ratelimit:*` matched nothing, so the reset silently did not happen.
 */
export function resetRateLimit(): void {
  sh(
    `docker exec lowcodejs-redis sh -c "redis-cli --scan --pattern '*ratelimit:*' | xargs -r redis-cli del"`,
  )
}

/**
 * Query on the running API system Mongo (`backend/.env`); returns the `eval` JSON. Read only,
 * except `lastRecoveryCode`, which plays the e-mail inbox.
 */
export function mongoRead<T = unknown>(expr: string): T {
  const user = backendEnv('DB_USERNAME') ?? dotenv('DB_USERNAME') ?? 'lowcodejs'
  const pass = backendEnv('DB_PASSWORD') ?? dotenv('DB_PASSWORD') ?? 'lowcodejs'
  const db = backendEnv('DB_DATABASE') ?? dotenv('DB_DATABASE') ?? 'lowcodejs'
  const script = `print(EJSON.stringify(${expr}, {relaxed: true}))`
  const out = execSync(
    `docker exec lowcodejs-mongo mongosh -u ${user} -p ${pass} --authenticationDatabase admin ${db} --quiet --eval '${script.replace(/'/g, `'\\''`)}'`,
    { encoding: 'utf8' },
  )
  return typed<T>(JSON.parse(out.trim().split('\n').pop() ?? 'null'))
}

/**
 * Code of the last recovery token requested for the e-mail (AUTH-05). The database only stores the
 * code HMAC (`ValidationTokenStoreService.hashCode`), so the test plays the
 * inbox: picks a code derived from the token id, writes its HMAC in place and returns it.
 * Deterministic per token: calling again returns the same code; a resend produces another.
 */
export function lastRecoveryCode(email: string): string | null {
  const rows = mongoRead<Array<{ _id: string }>>(
    `(() => { const u = db.users.findOne({email: ${JSON.stringify(email)}}); if (!u) return [];` +
      ` return db.getCollection('validation-tokens').find({user: u._id, status: 'REQUESTED'})` +
      `.sort({_id: -1}).limit(1).toArray().map((t) => ({_id: t._id.toString()})); })()`,
  )
  const id = rows[0]?._id
  if (!id) return null
  const code = (Number.parseInt(id.slice(-7), 16) % 10 ** 8)
    .toString()
    .padStart(8, '0')
  const secret = backendEnv('COOKIE_SECRET')
  if (!secret) throw new Error('COOKIE_SECRET ausente em backend/.env')
  const key = createHmac('sha256', secret)
    .update('validation-token-code')
    .digest()
  const hash = createHmac('sha256', key).update(code).digest('hex')
  mongoRead(
    `db.getCollection('validation-tokens').updateOne({_id: ObjectId(${JSON.stringify(id)})},` +
      ` {$set: {code: ${JSON.stringify(hash)}}}).modifiedCount`,
  )
  return code
}

let seq = 0
/** Unique suffix per run (a retry does not hit 409). */
export function uniq(prefix = ''): string {
  seq += 1
  return `${prefix}${Date.now().toString(36)}${seq}`
}

/** Unique alphanumeric text (every table `nome` field is ALPHA_NUMERIC). */
export const alnum = (prefix = 'D'): string =>
  uniq(prefix).replace(/[^a-zA-Z0-9]/g, '')
