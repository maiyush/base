/**
 * DEV SEED: test users to validate bulk actions (bulk status).
 *
 * It is NOT executed automatically on boot (it does not end in `.seed.ts`, so
 * `main.ts` does not discover it). Run it manually:
 *
 *   pnpm seed:test-users            # creates 25 demo users
 *   pnpm seed:test-users --count=50
 *
 * Idempotent: deletes and recreates every `*@demo.com` user on each run.
 * All of them share the `DEMO_PASSWORD` password. Refuses to run in production and
 * without the password: it was a literal here (`Teste@123`), with ADMINISTRATOR in the pool,
 * and the seed deleted every `*@demo.com` without looking at the workspace.
 *
 * Status and groups vary (mixing ACTIVE/INACTIVE and
 * REGISTERED/MANAGER/ADMINISTRATOR) to exercise bulk editing.
 *
 * Required environment variables: DATABASE_URL, DB_DATABASE, DEMO_PASSWORD
 */

import { ROLE, USER_STATUS } from '@lowcodejs/shared'
import bcrypt from 'bcryptjs'
import type { ObjectId } from 'mongodb'
import { MongoClient } from 'mongodb'

import { DatabaseTarget } from '#core/database-target'
import { Env } from '#start/env'

// A CLI script writes to the terminal streams, never `console` (tooling.md §4.1).
function writeOut(text: string): void {
  process.stdout.write(`${text}\n`)
}

function writeErr(text: string): void {
  process.stderr.write(`${text}\n`)
}

const DATABASE_URL = Env.DATABASE_URL
const DB_DATABASE = Env.DB_DATABASE
const EMAIL_DOMAIN = '@demo.com'

export class SeedTestUsers {
  /** Reason not to run, or `null`. */
  static refusal(input: {
    databaseUrl: string
    password: string
  }): string | null {
    // The script forces NODE_ENV=development, so the environment says nothing:
    // the database host does (`DECISIONS.md` #242).
    const target = DatabaseTarget.refusal(input.databaseUrl, 'seed:test-users')
    if (target !== null) {
      return `${target}; cria ADMINISTRATOR e apaga *@demo.com`
    }
    if (input.password === '') {
      return 'DEMO_PASSWORD vazia: defina a senha das contas de teste no .env'
    }
    return null
  }

  static parseCount(): number {
    const arg = process.argv.find((a) => a.startsWith('--count='))
    let value = 25
    if (arg) value = Number(arg.split('=')[1])
    if (Number.isFinite(value) && value > 0) return Math.floor(value)
    return 25
  }

  static async main(client: MongoClient, password: string): Promise<void> {
    const count = SeedTestUsers.parseCount()
    const db = client.db(DB_DATABASE)

    const groups = await db
      .collection('user-groups')
      .find({}, { projection: { slug: 1 } })
      .toArray()
    const bySlug = new Map<string, ObjectId>(
      groups.map((g) => [String(g.slug), g._id]),
    )

    // Group distribution (more weight on REGISTERED), only those that exist.
    const groupPool = [
      ROLE.REGISTERED,
      ROLE.REGISTERED,
      ROLE.REGISTERED,
      ROLE.MANAGER,
      ROLE.MANAGER,
      ROLE.ADMINISTRATOR,
    ].filter((slug) => bySlug.has(slug))

    if (groupPool.length === 0) {
      throw new Error(
        'Nenhum grupo encontrado (rode `pnpm seed` antes para criar os grupos)',
      )
    }

    const hash = await bcrypt.hash(password, 10)
    const now = new Date()

    // Cleans previous runs (idempotent).
    const removed = await db.collection('users').deleteMany({
      email: { $regex: EMAIL_DOMAIN.replace('.', '\\.') + '$' },
    })

    const docs = Array.from({ length: count }, (_, i) => {
      const n = String(i + 1).padStart(2, '0')
      // `groupPool` is not empty (checked above): the index always lands on a slug.
      const slug = groupPool[i % groupPool.length] ?? ''
      // ~1/3 inactive to test bulk activate/deactivate
      let status: string = USER_STATUS.ACTIVE
      if (i % 3 === 0) status = USER_STATUS.INACTIVE
      return {
        name: `Usuário Demo ${n}`,
        email: `demo${n}${EMAIL_DOMAIN}`,
        password: hash,
        status,
        group: bySlug.get(slug),
        trashed: false,
        trashedAt: null,
        createdAt: now,
        updatedAt: now,
      }
    })

    const inserted = await db.collection('users').insertMany(docs)

    writeOut(
      `Seed dev: removidos ${removed.deletedCount} demo antigos, criados ${inserted.insertedCount} usuários ${EMAIL_DOMAIN} (senha: DEMO_PASSWORD)`,
    )
  }
}

// Only as the entry point: the unit spec imports the class without running it.
if (import.meta.main) {
  const refusal = SeedTestUsers.refusal({
    databaseUrl: DATABASE_URL,
    password: Env.DEMO_PASSWORD,
  })
  if (refusal !== null) {
    writeErr(`[seed:test-users] ${refusal}`)
    process.exit(1)
  }
  if (!DATABASE_URL) throw new Error('DATABASE_URL ausente no .env')

  const client = await MongoClient.connect(DATABASE_URL)
  try {
    await SeedTestUsers.main(client, Env.DEMO_PASSWORD)
  } catch (error) {
    let detail = String(error)
    if (error instanceof Error) detail = error.stack ?? error.message
    writeErr(`[seed:test-users][error]: ${detail}`)
    process.exit(1)
  } finally {
    await client.close()
  }
}
