import { randomBytes } from 'node:crypto'
import { format } from 'node:util'

import { z } from '@lowcodejs/shared'
import { config } from 'dotenv'

// In test, the versioned `.env.test` (test values only) and the `.env.test.local`
// outside git, with the generated keys; with a list, the first defined value
// wins. dotenv README, `path` option:
// https://raw.githubusercontent.com/motdotla/dotenv/master/README.md
let envFiles = ['.env']
if (process.env.NODE_ENV === 'test') envFiles = ['.env.test.local', '.env.test']
config({ path: envFiles, quiet: true })

/**
 * The environment variables, checked on boot.
 *
 * With Zod, in a **synchronous** `safeParse` (`backend-fastify.md` §7,
 * _doc-lib/zod.md#basics): this module is evaluated on import -- before the
 * kernel, before the DI container, and at a point where there is no `await`.
 * `safeParse` accumulates every failure, and the error lists everything that is
 * wrong at once (`z.prettifyError`, _doc-lib/zod.md#error-formatting), instead of
 * dying on the first one. The value shapes are few: text, optional text, secret,
 * number with a range, enum, boolean, list separated by `;`.
 */

/**
 * The example values of `.env.example` (`GENERATE_YOUR_OWN_...`) are
 * public: a key with one of them signs nothing.
 */
const PUBLISHED_PLACEHOLDER_PREFIX = 'GENERATE_YOUR_OWN'

/**
 * Minimum length of a signing secret, in characters.
 *
 * 32 is what `backend/scripts/credential-generator.sh` itself already delivers, with room to spare:
 * `openssl rand -hex 32` is 64 characters. The floor exists for the secret
 * **written by hand** — and that is where it usually becomes `troque-isso`, `secret` or the
 * company name.
 */
const SECRET_MIN_LENGTH = 32

const GENERATE_HINT =
  'gere uma com `openssl rand -hex 32` (ou rode backend/scripts/credential-generator.sh)'

/** How each variable is read: the source of the schema and the rules its fields share. */
export class EnvReader {
  /**
   * The process environment as the schema reads it: trimmed, and a blank value is a
   * missing one.
   */
  static readonly source = (): Record<string, string> => {
    const source: Record<string, string> = {}
    for (const [name, value] of Object.entries(process.env)) {
      const trimmed = value?.trim()
      if (trimmed) source[name] = trimmed
    }
    return source
  }

  /**
   * Old name of a renamed key, still honoured for one release cycle: existing
   * installations carry it in their `.env` (and in the Coolify panel), and a
   * rename that silently dropped it would reopen CORS or the proxy trust to the
   * default. The current name wins when both are set; the old one only fills the
   * gap, with a warning to rename it.
   */
  static readonly legacyAlias = (current: string, legacy: string): void => {
    if (EnvReader.source()[current] !== undefined) return

    const value = EnvReader.source()[legacy]
    if (value === undefined) return

    process.env[current] = value
    process.stderr.write(
      `${format(
        `[env] ${legacy} esta obsoleta: renomeie para ${current}. O nome ` +
          'antigo ainda e lido neste ciclo e deixa de ser no proximo.',
      )}\n`,
    )
  }

  /** Required text: without it the application does not start. */
  static readonly required = (): z.ZodString => {
    return z.string({
      error: (issue) => {
        if (issue.input === undefined) return 'e obrigatoria'
        return undefined
      },
    })
  }

  /**
   * Required text that signs something: besides existing, it must be
   * long enough not to be guessed, and it cannot be the published example
   * value.
   *
   * **Brings the boot down**, like `TRUSTED_PROXIES` with a hop count, and not a
   * warning: a warning in a container log is what nobody reads. Whoever guesses the
   * `COOKIE_SECRET` forges the session of any user; whoever guesses the
   * `STORAGE_URL_SIGNING_KEY` signs any download URL.
   */
  static readonly secret = (): z.ZodString => {
    return z
      .string({
        error: (issue) => {
          if (issue.input === undefined) {
            return `e obrigatoria: ${GENERATE_HINT}`
          }
          return undefined
        },
      })
      .superRefine((value, context) => {
        if (value.startsWith(PUBLISHED_PLACEHOLDER_PREFIX)) {
          context.addIssue({
            code: 'custom',
            input: value,
            message:
              'ainda tem o valor de exemplo do .env.example, que e publico: ' +
              GENERATE_HINT,
          })
          return
        }

        if (value.length < SECRET_MIN_LENGTH) {
          context.addIssue({
            code: 'custom',
            input: value,
            message:
              `precisa de pelo menos ${SECRET_MIN_LENGTH} caracteres ` +
              `(tem ${value.length}). ${GENERATE_HINT}.`,
          })
        }
      })
  }

  /** An integer inside a closed range, with the default of the missing variable. */
  static readonly integer = (
    fallback: number,
    range?: { min: number; max: number },
  ): z.ZodType<number> => {
    let integer = z.coerce.number({ error: 'deve ser um numero inteiro' })
    integer = integer.int({ error: 'deve ser um numero inteiro' })
    if (range) {
      integer = integer
        .min(range.min, {
          error: `deve estar entre ${range.min} e ${range.max}`,
        })
        .max(range.max, {
          error: `deve estar entre ${range.min} e ${range.max}`,
        })
    }
    return integer.default(fallback)
  }

  /** `'true'` or `'false'` in the environment, boolean in the code. */
  static readonly flag = (fallback: boolean): z.ZodType<boolean> => {
    return z
      .enum(['true', 'false'], { error: 'deve ser "true" ou "false"' })
      .optional()
      .transform((value) => {
        if (value === undefined) return fallback
        return value === 'true'
      })
  }

  /**
   * Who, in front of the application, may say what the client IP is.
   *
   * It is not tuning: `request.ip` feeds the rate limiter and the
   * `register-ip` plugin, which exists precisely as proof of origin. Without
   * `trustProxy` configured Fastify ignores `X-Forwarded-For` and uses the socket
   * peer -- correct when the application is exposed directly, and wrong behind a
   * proxy, where every client becomes the proxy's IP.
   *
   * A blind `true` is the worst of the options: it says to trust the whole header, and whoever
   * reaches the port directly picks their own IP by prefixing the list.
   *
   * **Only the list of IPs and CIDRs**, comma separated (`proxy-addr` also
   * accepts `loopback`, `linklocal` and `uniquelocal`). The hop count used to be
   * accepted and no longer is: it is the target of GHSA-3m5p-2c4r-xxw2, and `fastify`
   * 5.12.3 removed `number` from the `trustProxy` type when fixing it. Counting hops,
   * whoever reaches the port directly prefixes `X-Forwarded-For` with as much as they want and
   * picks which entry Fastify will read.
   *
   * A nonzero number here **brings the boot down** with the reason, instead of becoming
   * an address pattern that never matches: `TRUSTED_PROXIES=1` would become the list `['1']`,
   * no proxy would match, and every `request.ip` would become the proxy's IP without
   * any error — the limiter would count the whole world as a single client.
   *
   * Default `0`: no trusted proxy. An installation exposed directly is correct
   * without configuring anything, and whoever puts a proxy in front must say which ones they are.
   */
  static readonly trustProxy = (): z.ZodType<string | false> => {
    return z
      .string()
      .optional()
      .transform((raw, context): string | false => {
        if (raw === undefined) return false

        // `0` still applies, and it is not a count: it is the written default, and says "no
        // trusted proxy" — the same as the missing variable.
        if (raw === '0') return false

        if (Number.isInteger(Number(raw))) {
          context.addIssue({
            code: 'custom',
            input: raw,
            message:
              'nao aceita mais contagem de saltos (GHSA-3m5p-2c4r-xxw2): ' +
              'troque pela lista de IPs e CIDRs dos proxies desta instalacao, ' +
              'separados por virgula (ex.: 10.0.0.0/8,172.16.0.0/12)',
          })
          return false
        }

        return raw
      })
  }

  /** A list separated by `;`, with the empty ones dropped. */
  static readonly list = (fallback: string): z.ZodType<string[]> => {
    return z
      .string()
      .default(fallback)
      .transform((value) =>
        value
          .split(';')
          .map((item) => item.trim())
          .filter(Boolean),
      )
  }

  /**
   * A list of TCP ports separated by commas, each one an integer between 1 and 65535.
   * An invalid port brings the boot down instead of silently vanishing from the list.
   */
  static readonly portList = (fallback: string): z.ZodType<string[]> => {
    return z
      .string()
      .default(fallback)
      .transform((value, context) => {
        const ports = value
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)

        for (const port of ports) {
          const number = Number(port)
          if (!Number.isInteger(number) || number < 1 || number > 65535) {
            context.addIssue({
              code: 'custom',
              input: value,
              message: `tem porta invalida: ${port} (use 1 a 65535)`,
            })
          }
        }

        return ports
      })
  }
}

EnvReader.legacyAlias('CORS_ORIGINS', 'ALLOWED_ORIGINS')
EnvReader.legacyAlias('TRUSTED_PROXIES', 'TRUST_PROXY')

/**
 * The shape of the environment: every variable the application reads, with its
 * default. The key is the name of the variable, so nothing can read one name and
 * publish it under another.
 */
export const EnvSchema = z
  .object({
    /**
     * The process environment. **Default `production`**: without the variable, the
     * process is production, and whoever wants the development or test mode declares
     * it (`.env`, `backend/.env.test`, dev script). The `development` default
     * silently turned off what only applies in production -- the required bootstrap
     * secret, the `secure` cookie with the `__Host-` prefix, HSTS -- on the
     * installation that forgot the line.
     */
    NODE_ENV: z
      .enum(['development', 'test', 'production'], {
        error: 'deve ser um de: development, test, production',
      })
      .default('production'),

    DATABASE_URL: EnvReader.required(),
    DB_DATABASE: z.string().default('lowcodejs'),
    DB_DATA_DATABASE: z.string().default('lowcodejs_data'),

    /**
     * Postgres connection string for the dynamic tables.
     *
     * Optional: without it the kernel does not register `@fastify/postgres` and the wizard
     * does not offer Postgres. With it the pool opens on boot and the Setup Wizard
     * `database` step lets the operator **choose** Mongo or Postgres — the
     * choice lives in the Setting (`DATA_DRIVER`), the connection here: `.env` is infra,
     * Setting is domain. The system (users, tables, settings...) stays in Mongo
     * either way.
     */
    DATA_POSTGRES_URL: z.string().optional(),

    /**
     * The secret that opens the `/setup` wizard.
     *
     * The window between starting the instance and finishing the setup was anonymous: the first
     * visitor created the MASTER and, with it, pointed SMTP to themselves — and the
     * attacker's SMTP captures every recovery code issued from then on, which
     * survives the setup completion.
     *
     * **Required in production.** Outside it, the process draws one and prints it once
     * in the startup log: that is its only output, and it serves to start the
     * application on the machine without configuring anything.
     *
     * Drawing in production was the defect: with more than one replica each one draws its
     * own, the header only applies on the replica that answered, and the wizard only closes if the
     * balancer sends both calls to the same one — that is, by luck.
     *
     * After the setup is finished the `setup/step/*` routes answer 404 and the secret
     * is no longer valid for anything.
     */
    SETUP_BOOTSTRAP_SECRET: z.string().optional(),

    JWT_PUBLIC_KEY: EnvReader.required(),
    JWT_PRIVATE_KEY: EnvReader.required(),
    /** See `secret()` above: required **and** with a length floor. */
    COOKIE_SECRET: EnvReader.secret(),
    COOKIE_DOMAIN: z.string().optional(),

    /**
     * HMAC key of the signed storage URLs. **Required** and different from
     * `COOKIE_SECRET`: the cookie stays in the browser, the signed URL circulates in
     * links and caches, and whoever leaks one does not get the other. Rotating the cookie
     * also does not invalidate the links in circulation.
     */
    STORAGE_URL_SIGNING_KEY: EnvReader.secret(),

    /**
     * Key of the fields encrypted at rest: the six `Setting` secrets and the
     * vault of the `passwords` module. The name is from the time when only the vault encrypted, and
     * it stayed — renaming it would make everything already written unreadable.
     *
     * **Required** and different from `COOKIE_SECRET` (a secret without a default,
     * `backend.md` §6): before, when missing, the encryption fell back to the cookie, and rotating
     * the cookie made the vault and the credentials unreadable.
     */
    PASSWORDS_ENCRYPTION_KEY: EnvReader.secret(),

    /**
     * Transition: the key the fields were encrypted with before the current one (on an
     * installation that fell into the fallback, the `COOKIE_SECRET` of that time). Read
     * only: migration 81 re-encrypts everything with the current one, and after it this
     * variable leaves the `.env`.
     */
    PASSWORDS_ENCRYPTION_KEY_PREVIOUS: z.string().optional(),

    /** Byte ceiling of the test data generator; without it, 1 GiB. */
    GENERATE_TEST_DATA_MAX_BYTES: z.string().optional(),

    PORT: EnvReader.integer(3000),

    /**
     * See `trustProxy()` above. A list of proxy IPs/CIDRs, or `false`.
     * `TRUST_PROXY`, the old name, still applies (`legacyAlias`).
     */
    TRUSTED_PROXIES: EnvReader.trustProxy(),

    DEMO_MODE: EnvReader.flag(false),

    /**
     * The password of the demo accounts, required when `DEMO_MODE` is on.
     *
     * Empty by default, and the seed stops if `DEMO_MODE=true` finds it that way. The
     * passwords were literals in the seeder (`Admin@2026`, `Registered@2026`): turning on the
     * flag in an installation that serves someone created an ADMINISTRATOR with a
     * credential anyone with access to the repository knew.
     */
    DEMO_PASSWORD: z.string().default(''),

    APP_SERVER_URL: EnvReader.required(),
    APP_CLIENT_URL: EnvReader.required(),

    /**
     * Origins allowed besides `APP_CLIENT_URL` and `APP_SERVER_URL`, which already
     * always come in through `fixedOrigins()`.
     *
     * Empty by default. The default carried `https://lowcodejs.org` and the wildcard
     * `*.lowcodejs.org`: every installation that did not configure the variable inherited the
     * allowlist of another domain, and any subdomain of it -- including one that
     * changed owners -- was a trusted origin with credentials.
     *
     * Whoever serves the panel from another address declares it here. Without this, a self-hosted
     * installation trusted a list that was not its own. `ALLOWED_ORIGINS`, the old
     * name, still applies (`legacyAlias`).
     */
    CORS_ORIGINS: EnvReader.list(''),

    /**
     * Address of the Redis of the queue and the rate limiter.
     *
     * **In production it requires a password in the URL** (`redis://:<password>@host:6379`).
     * Redis without `requirepass` accepts any process on the compose network: it reads the
     * e-mail queue, deletes the limiter counter and unlocks login for brute force.
     * Both composes start Redis with `REDIS_PASSWORD`; outside production, a
     * local Redis without a password is still accepted.
     * https://nodejs.org/docs/latest-v24.x/api/url.html#urlpassword
     */
    REDIS_URL: z.string().default('redis://localhost:6379'),

    /**
     * The namespace of every key and queue in Redis. Empty, it is
     * `lowcodejs:<NODE_ENV>` (`backend.md` §5.7 item 15). The e2e suite sets one per
     * worker (`lowcodejs:test:<run>_w<id>`), so parallel workers on the same Redis
     * never share a quota (`tooling.md` §10.6).
     */
    REDIS_KEY_PREFIX: z.string().min(1).optional(),

    /**
     * The instance time zone. What a "day" is for the export (date in the field format)
     * and for the CSV import (`20/10/2026` without time). Without this the server in UTC
     * read the day's midnight as UTC midnight, and the browser in Brazil
     * showed the previous day.
     */
    APP_TIMEZONE: z.string().default('America/Sao_Paulo'),

    /**
     * The folder of the theme templates (`templates/<id>/`). Empty, the backend
     * uses `templates/` at the repository root (dev) or beside the process (image).
     * Point it at a volume to install a third-party template without a rebuild.
     */
    TEMPLATES_DIR: z.string().optional(),

    MCP_SERVER_URL: z.string().optional(),

    /**
     * Which build is live. Written as an image build arg — without them there is no
     * answer to "which version is running", and the `:latest` tags do not keep
     * that information anywhere. Optional on purpose: in `npm run dev`
     * there is no build, and `GET /version` answers `null` instead of lying.
     */
    GIT_COMMIT: z.string().optional(),
    BUILD_TIME: z.string().optional(),

    STORAGE_MIGRATION_CONCURRENCY: EnvReader.integer(5, { min: 1, max: 20 }),

    EMAIL_WORKER_CONCURRENCY: EnvReader.integer(5, { min: 1, max: 50 }),

    // ── Escapes of the outbound destination guard (`http-outbound`) ─────────
    //
    // The guard refuses loopback, link-local and private ranges. Five internal
    // destinations are legitimate (development, test, or a service in the same
    // compose), and each one has its own key: a global key would open every
    // sink at once, which is worse. Default false on all five, and whoever turns one on is
    // saying they trust that destination.

    /**
     * Destination ports accepted on the network egress (`http-outbound`), comma
     * separated. Default `80,443`: a public destination on any port (SMTP, Redis,
     * a panel of another service on the same host) is no longer reachable.
     *
     * The AI URL and the MCP one written in the Setting carry their own port
     * (`trustDeclaredPort`), only for the same origin: Ollama on `:11434` does not need
     * this list. The other destinations on their own port -- the transcription
     * API, the import source Mongo (`27017`) -- go here.
     */
    OUTBOUND_ALLOWED_PORTS: EnvReader.portList('80,443'),

    /** Local LLM (Ollama at `http://localhost:11434`). */
    LLM_ALLOW_PRIVATE_BASE_URL: EnvReader.flag(false),

    /** Test S3 storage of `backend/docker-compose.yml` (`http://localhost:9100`). */
    STORAGE_ALLOW_PRIVATE_ENDPOINT: EnvReader.flag(false),

    /** The installation-import source Mongo at `127.0.0.1`. */
    IMPORT_ALLOW_PRIVATE_SOURCE: EnvReader.flag(false),

    /**
     * Document transcription API on the internal network (another container of the
     * compose/Coolify, `http://transcricao:8000`). Without this the URL configured in the
     * tool is always refused with `API_URL_REJECTED`.
     */
    TRANSCRIPTION_ALLOW_PRIVATE_URL: EnvReader.flag(false),

    /**
     * Apps repository at an internal address: catalog and package. The real use is the
     * frontend e2e, in which the API itself publishes the catalog at
     * `http://127.0.0.1:3000`. The production central is public.
     */
    REPOSITORY_ALLOW_PRIVATE_ENDPOINT: EnvReader.flag(false),
  })
  .superRefine((env, context) => {
    // Two keys exist separately so leaking one does not hand over the other.
    for (const name of [
      'STORAGE_URL_SIGNING_KEY',
      'PASSWORDS_ENCRYPTION_KEY',
    ] as const) {
      if (env[name] !== env.COOKIE_SECRET) continue

      context.addIssue({
        code: 'custom',
        input: env[name],
        path: [name],
        message:
          'nao pode ser igual a COOKIE_SECRET: gere uma propria com ' +
          '`openssl rand -hex 32`',
      })
    }

    if (env.NODE_ENV !== 'production') return

    const redis = URL.parse(env.REDIS_URL)
    if (redis === null || redis.password === '') {
      context.addIssue({
        code: 'custom',
        input: env.REDIS_URL,
        path: ['REDIS_URL'],
        message:
          'precisa da senha do Redis em producao ' +
          '(redis://:<REDIS_PASSWORD>@redis:6379); gere uma com ' +
          '`openssl rand -hex 32` e suba o Redis com `--requirepass`',
      })
    }

    if (env.SETUP_BOOTSTRAP_SECRET === undefined) {
      context.addIssue({
        code: 'custom',
        input: env.SETUP_BOOTSTRAP_SECRET,
        path: ['SETUP_BOOTSTRAP_SECRET'],
        message:
          'e obrigatoria em producao: sorteada por execucao, ' +
          'cada replica sorteia a sua e o wizard so termina por sorte',
      })
    }
  })

/** The validated environment, or the whole list of what is wrong, and the boot dies. */
class EnvBoot {
  static readonly parse = (): z.infer<typeof EnvSchema> => {
    const result = EnvSchema.safeParse(EnvReader.source())
    if (!result.success) {
      process.stderr.write(
        `${format('Invalid environment variables\n%s', z.prettifyError(result.error))}\n`,
      )
      throw new Error('Invalid environment variables')
    }

    return result.data
  }

  /**
   * The secret of the `/setup` wizard: the configured one, or one drawn for this
   * run and printed once (production never gets here without one: the schema
   * refuses it).
   *
   * Drawn on the error path too, and not `''`: `authorizes()` compares length before
   * `timingSafeEqual`, and an empty expected value would match an empty header.
   */
  static readonly setupSecret = (configured: string | undefined): string => {
    if (configured) return configured

    const generated = randomBytes(24).toString('hex')

    process.stdout.write(
      `${format(
        `[Setup] Segredo de bootstrap desta execucao: ${generated}\n` +
          '[Setup] Mande-o no header `X-Setup-Secret` para concluir o wizard em ' +
          '/setup. Configure SETUP_BOOTSTRAP_SECRET para fixa-lo entre reinicios ' +
          'e entre replicas.',
      )}\n`,
    )

    return generated
  }
}

const parsed = EnvBoot.parse()

export const Env = {
  ...parsed,
  SETUP_BOOTSTRAP_SECRET: EnvBoot.setupSecret(parsed.SETUP_BOOTSTRAP_SECRET),

  /**
   * The one place that decides which environment the process runs in. Code
   * that branches on the environment asks here instead of comparing
   * `NODE_ENV` strings, so a typo cannot silently fall into the wrong branch.
   */
  isProduction(): boolean {
    return this.NODE_ENV === 'production'
  },
  isTest(): boolean {
    return this.NODE_ENV === 'test'
  },
  isDevelopment(): boolean {
    return this.NODE_ENV === 'development'
  },

  // # Cross-installation import test
  //
  // Only the `pnpm test:import` suite and its seed read these keys, and they
  // arrive through `.env.test.import`, loaded **after** this module (the suite
  // setup and the seed call `dotenv` in their own body). That is why they are
  // getters read on demand, and not values frozen on import.
  get IMPORT_TEST_SOURCE_URL(): string | undefined {
    return EnvReader.source().IMPORT_TEST_SOURCE_URL
  },
  get IMPORT_TEST_SOURCE_DB(): string | undefined {
    return EnvReader.source().IMPORT_TEST_SOURCE_DB
  },
  get IMPORT_TEST_SOURCE_ROOT_URL(): string | undefined {
    return EnvReader.source().IMPORT_TEST_SOURCE_ROOT_URL
  },
  get IMPORT_TEST_SOURCE_USER(): string | undefined {
    return EnvReader.source().IMPORT_TEST_SOURCE_USER
  },
  get IMPORT_TEST_SOURCE_PASSWORD(): string | undefined {
    return EnvReader.source().IMPORT_TEST_SOURCE_PASSWORD
  },

  /**
   * The whole process environment, to pass to a child process (the migration
   * spec runs the script as a subprocess). A copy: the child does not change
   * this process's `process.env`.
   */
  get PROCESS_ENVIRONMENT(): Record<string, string | undefined> {
    return { ...process.env }
  },
}
