import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { EnvMigration } from './env-migrate.mjs'

const OLD = [
  '# instalação de 2026-09',
  'NODE_ENV=development',
  'TRUST_PROXY=10.0.0.0/8',
  'ALLOWED_ORIGINS=https://app.exemplo.com',
  'COOKIE_SECRET=cookie-secret-antigo-com-mais-de-32-caracteres',
  'JWT_PRIVATE_KEY=priv',
  'JWT_PUBLIC_KEY=pub',
  'DATABASE_URL=mongodb://u:p@mongo:27017/lowcodejs?authSource=admin',
  'REDIS_URL=redis://redis:6379',
  'API_BASE_URL=https://api.exemplo.com',
  'SCHEDULER_ENABLED=true',
  'APP_SERVER_URL=https://api.exemplo.com',
  'FOO=bar',
].join('\n')

describe('EnvMigration', () => {
  const { env, notes } = EnvMigration.migrate(EnvMigration.parse(OLD))

  it('renames, drops and points the app at the public API', () => {
    expect(env.get('TRUSTED_PROXIES')).toBe('10.0.0.0/8')
    expect(env.get('CORS_ORIGINS')).toBe('https://app.exemplo.com')
    expect(env.has('TRUST_PROXY')).toBe(false)
    expect(env.has('API_BASE_URL')).toBe(false)
    expect(env.has('SCHEDULER_ENABLED')).toBe(false)
    expect(env.get('VITE_API_URL')).toBe('https://api.exemplo.com')
    expect(env.get('NODE_ENV')).toBe('production')
  })

  it('keeps the session secrets and generates the dedicated ones', () => {
    const cookie = 'cookie-secret-antigo-com-mais-de-32-caracteres'
    expect(env.get('COOKIE_SECRET')).toBe(cookie)
    expect(env.get('JWT_PRIVATE_KEY')).toBe('priv')
    expect(env.get('PASSWORDS_ENCRYPTION_KEY')).toMatch(/^[0-9a-f]{64}$/)
    expect(env.get('PASSWORDS_ENCRYPTION_KEY_PREVIOUS')).toBe(cookie)
    expect(env.get('STORAGE_URL_SIGNING_KEY')).toMatch(/^[0-9a-f]{64}$/)
    expect(env.get('STORAGE_URL_SIGNING_KEY')).not.toBe(
      env.get('PASSWORDS_ENCRYPTION_KEY'),
    )
    expect(env.get('SETUP_BOOTSTRAP_SECRET')).toMatch(/^[0-9a-f]{64}$/)
  })

  it('puts the password in Redis and the replica set in Mongo', () => {
    const password = env.get('REDIS_PASSWORD')
    expect(env.get('REDIS_URL')).toBe(`redis://:${password}@redis:6379`)
    expect(env.get('DATABASE_URL')).toContain('replicaSet=rs0')
  })

  it('keeps an existing dedicated vault key without a transition key', () => {
    const vault = 'a'.repeat(64)
    const result = EnvMigration.migrate(
      EnvMigration.parse(
        `COOKIE_SECRET=${'c'.repeat(40)}\nPASSWORDS_ENCRYPTION_KEY=${vault}`,
      ),
    )
    expect(result.env.get('PASSWORDS_ENCRYPTION_KEY')).toBe(vault)
    expect(result.env.has('PASSWORDS_ENCRYPTION_KEY_PREVIOUS')).toBe(false)
  })

  it('drops every key the apps and the compose do not read', () => {
    expect(env.has('FOO')).toBe(false)
    expect(notes).toContain('removida: FOO (o env.ts não lê)')
    expect(
      notes.some((note) => note.startsWith('REVISAR: CSP_STORAGE_ORIGINS')),
    ).toBe(true)
    const out = EnvMigration.render(env).trim().split('\n')
    expect(out[0]).toBe('NODE_ENV=production')
    expect(out.every((line) => !line.startsWith('FOO='))).toBe(true)
  })

  it('keeps exactly what env.ts reads, plus compose and build keys', () => {
    const root = join(import.meta.dirname, '..', '..')
    const backend = readFileSync(join(root, 'backend/start/env.ts'), 'utf8')
    const frontend = readFileSync(join(root, 'frontend/src/env.ts'), 'utf8')
    const read = new Set([
      ...[...backend.matchAll(/^\s+([A-Z][A-Z0-9_]+):/gm)].map((m) => m[1]),
      ...[...frontend.matchAll(/get ([A-Z][A-Z0-9_]+)\(/g)].map((m) => m[1]),
      ...EnvMigration.COMPOSE,
      ...EnvMigration.BUILD,
    ])
    expect(new Set(EnvMigration.ORDER)).toEqual(read)
  })

  it('splits the API and the app keys, without the compose-only ones', () => {
    const { backend, frontend } = EnvMigration.split()
    const api = EnvMigration.render(env, backend)
    const app = EnvMigration.render(env, frontend)
    expect(app).toContain('VITE_API_URL=https://api.exemplo.com')
    expect(app).not.toContain('COOKIE_SECRET=')
    expect(api).toContain('COOKIE_SECRET=')
    expect(api).not.toContain('VITE_API_URL=')
    expect(api).not.toContain('REDIS_PASSWORD=')
    expect(app).not.toContain('REDIS_PASSWORD=')
    expect(api).toContain(`REDIS_URL=${env.get('REDIS_URL')}`)
  })

  it('warns on a hop count in TRUSTED_PROXIES', () => {
    const result = EnvMigration.migrate(EnvMigration.parse('TRUST_PROXY=1'))
    expect(
      result.notes.some((note) =>
        note.startsWith('REVISAR: TRUSTED_PROXIES=1'),
      ),
    ).toBe(true)
  })
})
