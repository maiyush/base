#!/usr/bin/env node
/**
 * env:migrate — converts the `.env` of an installation from before the "QUEBRA:" entries of
 * `docs/CHANGELOG.md` into the current one (`docs/ENV.md` §1 and §4.2).
 *
 * Usage:
 *   pnpm env:migrate antigo.env > novo.env      # self-host: one `.env` beside the compose
 *   pnpm env:migrate > novo.env                 # paste the old env, then Ctrl-D
 *   pnpm env:migrate antigo.env --split cliente # Coolify: cliente.backend.env + cliente.frontend.env
 *
 * stdout carries only the new `.env` (KEY=value); with `--split`, the two files take its place:
 * the API's and the app's, without the keys only the official compose reads. The report of what
 * changed, what was generated and what needs a human goes to stderr. Secrets are generated with
 * `crypto.randomBytes`, one per run: run it once per environment and keep the output.
 * JWT keys and `COOKIE_SECRET` are kept (valid ones), so nobody is logged out by the conversion.
 */
import { randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

export class EnvMigration {
  /**
   * The only keys the output keeps, in the order of `docs/ENV.md` §1: what `backend/start/env.ts`
   * and `frontend/src/env.ts` read, plus `COMPOSE` and `BUILD` below. Anything else is dropped.
   */
  static ORDER = [
    'NODE_ENV',
    'PORT',
    'TRUSTED_PROXIES',
    'APP_TIMEZONE',
    'GENERATE_TEST_DATA_MAX_BYTES',
    'GIT_COMMIT',
    'BUILD_TIME',
    'COOKIE_DOMAIN',
    'JWT_PRIVATE_KEY',
    'JWT_PUBLIC_KEY',
    'COOKIE_SECRET',
    'CORS_ORIGINS',
    'DB_USERNAME',
    'DB_PASSWORD',
    'DB_DATABASE',
    'DB_DATA_DATABASE',
    'DATABASE_URL',
    'DATA_POSTGRES_USER',
    'DATA_POSTGRES_PASSWORD',
    'DATA_POSTGRES_DB',
    'DATA_POSTGRES_URL',
    'STORAGE_URL_SIGNING_KEY',
    'PASSWORDS_ENCRYPTION_KEY',
    'PASSWORDS_ENCRYPTION_KEY_PREVIOUS',
    'DEMO_MODE',
    'DEMO_PASSWORD',
    'APP_SERVER_PORT',
    'APP_CLIENT_PORT',
    'APP_SERVER_URL',
    'APP_CLIENT_URL',
    'TEMPLATES_DIR',
    'REDIS_PASSWORD',
    'REDIS_URL',
    'REDIS_KEY_PREFIX',
    'STORAGE_MIGRATION_CONCURRENCY',
    'EMAIL_WORKER_CONCURRENCY',
    'MCP_SERVER_URL',
    'COMPOSE_PROFILES',
    'IMAGE_TAG',
    'OUTBOUND_ALLOWED_PORTS',
    'LLM_ALLOW_PRIVATE_BASE_URL',
    'STORAGE_ALLOW_PRIVATE_ENDPOINT',
    'IMPORT_ALLOW_PRIVATE_SOURCE',
    'TRANSCRIPTION_ALLOW_PRIVATE_URL',
    'REPOSITORY_ALLOW_PRIVATE_ENDPOINT',
    'SETUP_BOOTSTRAP_SECRET',
    'VITE_API_URL',
    'SERVER_API_URL',
    'CSP_ENFORCE',
    'CSP_STORAGE_ORIGINS',
    'CSP_GOOGLE_DRIVE',
    'SERVER_URL',
  ]

  /** Read by `docker-compose.oficial.yml` (self-host), not by the apps. */
  static COMPOSE = [
    'DB_USERNAME',
    'DB_PASSWORD',
    'DATA_POSTGRES_USER',
    'DATA_POSTGRES_PASSWORD',
    'DATA_POSTGRES_DB',
    'APP_SERVER_PORT',
    'APP_CLIENT_PORT',
    'REDIS_PASSWORD',
    'COMPOSE_PROFILES',
    'IMAGE_TAG',
  ]

  /** Build arg of the app image, read through `import.meta.env`. */
  static BUILD = ['VITE_API_URL']

  /** What `frontend/src/env.ts` reads (the build arg plus the SSR runtime); the rest is the API's. */
  static FRONTEND = [
    ...EnvMigration.BUILD,
    'SERVER_API_URL',
    'CSP_ENFORCE',
    'CSP_STORAGE_ORIGINS',
    'CSP_GOOGLE_DRIVE',
    'SERVER_URL',
  ]

  /** Old name → current name (`docs/ENV.md` §4.2). */
  static RENAMED = {
    TRUST_PROXY: 'TRUSTED_PROXIES',
    ALLOWED_ORIGINS: 'CORS_ORIGINS',
  }

  static MIN_SECRET = 32

  /** Parses KEY=value lines; comments, blanks and `export ` prefixes are ignored. */
  static parse(text) {
    const env = new Map()
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim().replace(/^export\s+/, '')
      if (!line || line.startsWith('#')) continue
      const eq = line.indexOf('=')
      if (eq < 1) continue
      const key = line.slice(0, eq).trim()
      let value = line.slice(eq + 1).trim()
      const quoted = /^(['"])(.*)\1$/.exec(value)
      if (quoted) value = quoted[2]
      env.set(key, value)
    }
    return env
  }

  static secret() {
    return randomBytes(32).toString('hex')
  }

  /** A secret the boot accepts: long enough, not a placeholder, not the cookie secret. */
  static usable(value, cookieSecret) {
    if (!value || value.length < EnvMigration.MIN_SECRET) return false
    if (value.startsWith('GENERATE_YOUR_OWN')) return false
    return value !== cookieSecret
  }

  /** Returns `{ env, notes }`: the converted map and the report lines. */
  static migrate(old) {
    const env = new Map(old)
    const notes = []

    for (const [from, to] of Object.entries(EnvMigration.RENAMED)) {
      if (!env.has(from)) continue
      if (!env.has(to)) env.set(to, env.get(from))
      env.delete(from)
      notes.push(`renomeada: ${from} -> ${to}`)
    }

    const publicApi =
      env.get('VITE_API_URL') ||
      env.get('VITE_API_BASE_URL') ||
      env.get('API_BASE_URL') ||
      env.get('APP_SERVER_URL')
    if (!env.get('VITE_API_URL') && publicApi) {
      env.set('VITE_API_URL', publicApi)
      notes.push(
        `VITE_API_URL = ${publicApi} (build arg do app; no compose oficial vem do APP_SERVER_URL)`,
      )
    }
    const nodeEnv = env.get('NODE_ENV')
    if (nodeEnv !== 'production') {
      env.set('NODE_ENV', 'production')
      notes.push(`NODE_ENV: ${nodeEnv || '(vazia)'} -> production`)
    }

    const proxies = env.get('TRUSTED_PROXIES')
    if (proxies && /^\d+$/.test(proxies)) {
      notes.push(
        `REVISAR: TRUSTED_PROXIES=${proxies} é contagem de saltos e derruba o boot; troque pelos IPs/CIDRs do proxy da frente (ex.: 10.0.0.0/8,172.16.0.0/12)`,
      )
    }

    const cors = env.get('CORS_ORIGINS')
    if (cors && /\*\.[^;]*:\d+/.test(cors)) {
      notes.push(
        'REVISAR: CORS_ORIGINS tem curinga com porta; o curinga recusa porta explícita, escreva a origem por extenso',
      )
    }

    let cookie = env.get('COOKIE_SECRET') || ''
    const oldCookie = cookie
    if (
      cookie.length < EnvMigration.MIN_SECRET ||
      cookie.startsWith('GENERATE_YOUR_OWN')
    ) {
      cookie = EnvMigration.secret()
      env.set('COOKIE_SECRET', cookie)
      notes.push(
        'gerada: COOKIE_SECRET (a antiga era curta ou de exemplo; as sessões abertas caem)',
      )
    }

    const vault = env.get('PASSWORDS_ENCRYPTION_KEY')
    if (!EnvMigration.usable(vault, cookie)) {
      // What was encrypted before used the old key, or the cookie secret when there was none.
      const previous =
        vault && !vault.startsWith('GENERATE_YOUR_OWN') ? vault : oldCookie
      env.set('PASSWORDS_ENCRYPTION_KEY', EnvMigration.secret())
      notes.push('gerada: PASSWORDS_ENCRYPTION_KEY')
      if (previous && !env.get('PASSWORDS_ENCRYPTION_KEY_PREVIOUS')) {
        env.set('PASSWORDS_ENCRYPTION_KEY_PREVIOUS', previous)
        notes.push(
          'PASSWORDS_ENCRYPTION_KEY_PREVIOUS = chave antiga; a migration 81 recifra tudo e, com "0 ilegivel(is)", ela sai do .env',
        )
      }
    }

    if (!EnvMigration.usable(env.get('STORAGE_URL_SIGNING_KEY'), cookie)) {
      env.set('STORAGE_URL_SIGNING_KEY', EnvMigration.secret())
      notes.push(
        'gerada: STORAGE_URL_SIGNING_KEY (os links assinados em circulação deixam de valer)',
      )
    }

    if (
      !env.get('SETUP_BOOTSTRAP_SECRET') ||
      env.get('SETUP_BOOTSTRAP_SECRET').startsWith('GENERATE_YOUR_OWN')
    ) {
      env.set('SETUP_BOOTSTRAP_SECRET', EnvMigration.secret())
      notes.push('gerada: SETUP_BOOTSTRAP_SECRET')
    }

    let redisPassword = env.get('REDIS_PASSWORD')
    if (!redisPassword) {
      redisPassword = EnvMigration.secret()
      env.set('REDIS_PASSWORD', redisPassword)
      notes.push(
        'gerada: REDIS_PASSWORD (o Redis precisa subir com --requirepass; o compose oficial já faz)',
      )
    }
    const redisUrl = env.get('REDIS_URL')
    if (redisUrl) {
      const url = EnvMigration.url(redisUrl)
      if (url && !url.password) {
        url.password = redisPassword
        env.set('REDIS_URL', url.toString())
        notes.push('REDIS_URL ganhou a senha do REDIS_PASSWORD')
      }
    }

    const dbUrl = env.get('DATABASE_URL')
    if (dbUrl) {
      const url = EnvMigration.url(dbUrl)
      const params = url ? url.searchParams : null
      if (
        params &&
        !params.has('replicaSet') &&
        params.get('directConnection') !== 'true'
      ) {
        params.set('replicaSet', 'rs0')
        if (!params.has('authSource')) params.set('authSource', 'admin')
        env.set('DATABASE_URL', url.toString())
        notes.push(
          'DATABASE_URL ganhou replicaSet=rs0: o Mongo precisa virar replica set antes de subir a API (docs/ENV.md §4.1); fora da rede do membro use directConnection=true',
        )
      }
    }

    if (!env.has('CSP_STORAGE_ORIGINS')) {
      env.set('CSP_STORAGE_ORIGINS', '')
      notes.push(
        'REVISAR: CSP_STORAGE_ORIGINS vazia; com storage S3/R2 preencha com a origem do bucket (Configurações › Storage), senão upload e imagem do bucket são bloqueados',
      )
    }

    for (const key of [...env.keys()]) {
      if (EnvMigration.ORDER.includes(key)) continue
      env.delete(key)
      notes.push(`removida: ${key} (o env.ts não lê)`)
    }
    return { env, notes }
  }

  static url(value) {
    try {
      return new URL(value)
    } catch {
      return null
    }
  }

  /** Serializes the kept keys in canonical order, only `keys` when given. */
  static render(env, keys = EnvMigration.ORDER) {
    return (
      EnvMigration.ORDER.filter((key) => keys.includes(key) && env.has(key))
        .map((key) => `${key}=${env.get(key)}`)
        .join('\n') + '\n'
    )
  }

  /** The API's and the app's keys; the compose-only ones belong to neither. */
  static split() {
    const backend = EnvMigration.ORDER.filter(
      (key) =>
        !EnvMigration.FRONTEND.includes(key) &&
        !EnvMigration.COMPOSE.includes(key),
    )
    return { backend, frontend: EnvMigration.FRONTEND }
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  const at = args.indexOf('--split')
  const prefix = at === -1 ? null : args.splice(at, 2)[1]
  if (at !== -1 && !prefix) {
    process.stderr.write(
      'uso: env-migrate.mjs [antigo.env] --split <prefixo>\n',
    )
    process.exit(1)
  }
  const file = args[0]
  const input = file ? readFileSync(file, 'utf8') : readFileSync(0, 'utf8')
  const { env, notes } = EnvMigration.migrate(EnvMigration.parse(input))
  if (prefix) {
    const { backend, frontend } = EnvMigration.split()
    writeFileSync(`${prefix}.backend.env`, EnvMigration.render(env, backend))
    writeFileSync(`${prefix}.frontend.env`, EnvMigration.render(env, frontend))
    notes.push(
      `escritos: ${prefix}.backend.env (ENV da API) e ${prefix}.frontend.env (ENV do app; no Coolify marque VITE_API_URL como Build Variable)`,
      `fora dos dois: ${EnvMigration.COMPOSE.filter((key) => env.has(key)).join(', ') || '(nenhuma)'} (só o docker-compose.oficial.yml lê)`,
    )
  } else {
    process.stdout.write(EnvMigration.render(env))
  }
  process.stderr.write(
    ['', '# env:migrate', ...notes.map((note) => `- ${note}`), ''].join('\n'),
  )
}
