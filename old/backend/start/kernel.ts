import 'reflect-metadata'

import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import jwt from '@fastify/jwt'
import mongodb from '@fastify/mongodb'
import multipart from '@fastify/multipart'
import postgres from '@fastify/postgres'
import rateLimit from '@fastify/rate-limit'
import swagger from '@fastify/swagger'
import scalar from '@scalar/fastify-api-reference'
import fastify, { LogController } from 'fastify'
import { bootstrap, getInstanceByToken } from 'fastify-decorators'
import fp from 'fastify-plugin'

import { OpenApiTags } from '#config/openapi'
import { ControllerLoader } from '#core/controllers'
import { DiRegistry } from '#core/di-registry'
import { BASE_LOCALE, type Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { RouteSchema } from '#core/openapi/route-schema'
import { ERROR_SCHEMAS } from '#core/openapi/schema.generated'
import { Origins } from '#core/origin'
import { ResponseEnvelope } from '#core/response'
import ExceptionHandler from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import CacheControlHookService from '#hooks/cache-control/cache-control.service'
import ContentDispositionHookService from '#hooks/content-disposition/content-disposition.service'
import CsrfOriginHookService from '#hooks/csrf-origin/csrf-origin.service'
import type { DocsGuardHookContract } from '#hooks/docs-guard/docs-guard.contract'
import DocsGuardHookService from '#hooks/docs-guard/docs-guard.service'
import type { ErrorLogHookContract } from '#hooks/error-log/error-log.contract'
import ErrorLogHookService from '#hooks/error-log/error-log.service'
import type { LoadExtensionsHookContract } from '#hooks/load-extensions/load-extensions.contract'
import LoadExtensionsHookService from '#hooks/load-extensions/load-extensions.service'
import LocaleHookService from '#hooks/locale/locale.service'
import type { LoggerHookContract } from '#hooks/logger/logger.contract'
import LoggerHookService from '#hooks/logger/logger.service'
import type { PresignedUrlHookContract } from '#hooks/presigned-url/presigned-url.contract'
import PresignedUrlHookService from '#hooks/presigned-url/presigned-url.service'
import type { SecretLeakHookContract } from '#hooks/secret-leak/secret-leak.contract'
import SecretLeakHookService from '#hooks/secret-leak/secret-leak.service'
import type { SecurityEventHookContract } from '#hooks/security-event/security-event.contract'
import SecurityEventHookService from '#hooks/security-event/security-event.service'
import type {
  SessionRequiredHookContract,
  SessionRequiredRefusal,
} from '#hooks/session-required/session-required.contract'
import SessionRequiredHookService from '#hooks/session-required/session-required.service'
import type {
  WorkspaceHookContract,
  WorkspaceHookRefusal,
} from '#hooks/workspace/workspace.contract'
import WorkspaceHookService from '#hooks/workspace/workspace.service'
import { Database } from '#repositories/shared/database'
import { ModelIndexes } from '#repositories/shared/ensure-indexes'
import I18nService from '#services/i18n/i18n.service'
import type { RedisContract } from '#services/redis/redis.contract'
import IoredisService from '#services/redis/redis.service'
import { ACCESS_TOKEN_COOKIE } from '#services/session/session.service'
import { Env } from '#start/env'

/**
 * `trustProxy` comes from the environment, and the default is "no trusted proxy".
 *
 * `request.ip` feeds the rate limiter and the `register-ip` plugin, which writes
 * the IP as proof of origin. Without this option Fastify ignores
 * `X-Forwarded-For`, which is correct for an installation exposed directly and wrong
 * behind a proxy -- there every client becomes the proxy's IP, and the limiter starts
 * counting everybody in the same bucket.
 *
 * A blind `true` would solve that and open the opposite: whoever reaches the port directly
 * picks their own IP by prefixing the header. That is why the variable is the **list of
 * proxy IPs/CIDRs** of this installation; see `TRUSTED_PROXIES` in `start/env.ts`.
 *
 * It was the hop count, and `fastify` was stuck at 5.12.0 because of
 * that. 5.12.3 fixes GHSA-3m5p-2c4r-xxw2 -- `X-Forwarded-*` spoofing
 * precisely under a count -- and the fix **removes** `number` from the
 * `trustProxy` type. An installation that used a count does not come up silently: `start/env.ts`
 * brings the boot down saying what to change. The `0` default keeps its meaning and
 * still applies, so whoever has no proxy in front configures nothing.
 */
const kernel = fastify({
  // The application's Pino (`#core/logger`), the same as the use-cases' `catch`.
  // The per-request log belongs to the audit hook (`app/hooks/logger`).
  loggerInstance: logger,
  logController: new LogController({ disableRequestLogging: true }),
  trustProxy: Env.TRUSTED_PROXIES,
  // Explicit body ceiling (`backend-fastify.md` §11 item 1), the same 1 MiB
  // Fastify's default applied silently. A route that needs more (table
  // import, `.zip`) declares its own `bodyLimit`; a multipart part has the
  // ceiling of `@fastify/multipart` and `services/multipart`.
  bodyLimit: 1024 * 1024,
  // Ceiling for receiving the whole request (`backend.md` §5.6 item 7). The
  // Fastify default is `0`, no limit, and the doc says to set it so as not to
  // be exposed to slow connections when there is no proxy in front. 300 s is the
  // default of Node's own `http.Server`, which `0` turned off: room for
  // uploading a `.zip` and a file part on a bad connection.
  requestTimeout: 300_000,
  // The default (100) answered 414 to a slug above 100 characters before
  // any validator: the "slug > 255" 400/422 were unreachable.
  // With room above 255, the route validator decides. It stays in
  // `routerOptions`: at the root of the options it is deprecated (FSTDEP022).
  routerOptions: { maxParamLength: 512 },
})

/**
 * The properties hooks and middlewares attach to the request (`_types/fastify.d.ts`)
 * are declared here, before any plugin or hook: with the shape fixed since
 * the object's creation, the assignment in the middleware does not deoptimize the request.
 *
 * The initial value is `null` on purpose. An object here would be the **same
 * reference** on every request, and the mutation of one would leak to the others --
 * Fastify refuses a reference type on boot precisely because of that
 * (https://fastify.dev/docs/latest/Reference/Decorators/). Each request's value
 * is assigned in `onRequest` (workspace) and in the route middlewares
 * (actor, membership, table, ownership, aiAccess). `user` is left out: whoever declares it
 * is `@fastify/jwt`.
 */
const REQUEST_DECORATIONS = [
  'actor',
  'workspace',
  'membership',
  'table',
  'ownership',
  'aiAccess',
  'auditTarget',
  'auditCreatedId',
] as const
for (const name of REQUEST_DECORATIONS) kernel.decorateRequest(name, null)
// The language is a string, so the initial value is pt-BR itself, and not `null`: the
// request no hook saw (route 404, plugin error) already answers in the base one.
kernel.decorateRequest('locale', BASE_LOCALE)

// The kernel refusals go out in the request language (`backend-fastify.md` §12).
const i18n = getInstanceByToken<I18nService>(I18nService)

/**
 * The request is validated by the route schema: each part (`body`, `querystring`,
 * `params`) is the Zod validator of `shared/`, run by `fastify-type-provider-zod`,
 * and the handler receives the parsed value, typed. The refusal reaches the
 * `ExceptionHandler`, which parses the part again in the request language and
 * answers the same 422 `VALIDATION_ERROR` the handlers gave when they parsed by
 * hand (_doc-lib/fastify-plugins.md#fastify-type-provider-zod, `backend-fastify.md`
 * §2, DECISIONS #241).
 *
 * The `serializerCompiler` is **not** touched: the response stays serialized
 * through the schema derived from the model definition (`defineModel`), and that is what
 * `openapi:verify` checks against a real document.
 */
kernel.setValidatorCompiler(RouteSchema.validatorCompiler)

/**
 * The database is the **first** plugin, and the kernel is the one that opens the client: a single
 * `MongoClient` in the process, closed on `onClose` by
 * `@fastify/mongodb` itself (`forceClose`). Every database access goes through it:
 * the Mongo repositories (`MongoDocuments`) and the row collections (`dataDb()`).
 *
 * An e2e suite and a script that already opened the client (`openStandaloneClient()`)
 * get here with it in `boundDatabase()`, and the plugin uses it instead
 * of opening another — that is what keeps the database isolated per suite. In that case the
 * plugin does **not** register `onClose`: whoever opened it closes it.
 *
 * The decision stays inside the plugin, and not at the module top, because the
 * `kernel` is imported before the `beforeAll` that opens the test client; only in
 * `ready()` can one know whether there is a borrowed client.
 */
kernel.register(
  fp(
    async (app) => {
      const bound = Database.boundDatabase()
      if (bound) {
        await app.register(mongodb, {
          client: bound.client,
          database: bound.systemName,
        })
      } else {
        await app.register(mongodb, {
          // The system database goes in the URL path: that is where the driver
          // reads the client's default database (see `withDatabase`).
          url: Database.withDatabase(Env.DATABASE_URL, Env.DB_DATABASE),
          database: Env.DB_DATABASE,
          forceClose: true,
          ...Database.CLIENT_OPTIONS,
        })
        Database.bindDatabase({
          client: app.mongo.client,
          systemName: Env.DB_DATABASE,
          dataName: Env.DB_DATA_DATABASE,
        })
      }

      // The indexes of every registered definition, on `onReady`: that is when every
      // model has already been imported (controllers and services pull in theirs). It is
      // Mongoose's `autoIndex` without Mongoose — idempotent, and an index
      // failure goes to the log, it does not bring the boot down.
      app.addHook('onReady', async () => {
        const { client, systemName } = Database.requireDatabase()
        await ModelIndexes.ensureRegisteredIndexes(client.db(systemName))
      })
    },
    { name: 'database' },
  ),
)

/**
 * The Postgres of the dynamic tables, **optional**: it only comes in with
 * `DATA_POSTGRES_URL`. It is the official `@fastify/postgres` — one pool for the
 * whole process, with `name: 'data'` (`app.pg.data`) to make clear that it
 * is the dynamic data database, and closed by the plugin itself on `onClose`.
 * The system stays in Mongo above; whoever chooses whether the low-code tables
 * go here is the Setup Wizard `database` step (`DATA_DRIVER`).
 *
 * A suite and a script that already opened the pool (`openStandalonePostgres()`) get
 * here with it in `boundPostgres()`, and the plugin does not open another.
 */
kernel.register(
  fp(
    async (app) => {
      if (Database.boundPostgres()) return
      if (!Env.DATA_POSTGRES_URL) return

      await app.register(postgres, {
        connectionString: Env.DATA_POSTGRES_URL,
        name: 'data',
      })
      const { data } = app.pg
      if (!data) throw new Error('Postgres registrado sem a conexao `data`')
      Database.bindPostgres(data.pool)
      app.addHook('onClose', (_instance, done) => {
        Database.bindPostgres(null)
        done()
      })
    },
    { name: 'postgres', dependencies: ['database'] },
  ),
)

/**
 * The response headers the API did not send.
 *
 * Three helmet options are turned off on purpose, and not for convenience:
 *
 * - `contentSecurityPolicy`: this API answers JSON. The CSP that matters is the
 *   document's, and it is served by the frontend (`frontend/vite.config.ts`). Here
 *   it would only reach the Scalar reference, breaking it.
 * - `crossOriginResourcePolicy`: the default (`same-origin`) would block the frontend,
 *   which lives on another origin, from **reading** this API's response. Whoever decides what
 *   a legitimate origin is here is the CORS above, with the `CORS_ORIGINS` allowlist.
 * - `crossOriginEmbedderPolicy`: requires `Cross-Origin-Resource-Policy` on every
 *   embedded resource, and there is no HTML document of ours to protect.
 *
 * What serves an API stays: `nosniff`, `X-Frame-Options: DENY`,
 * `Referrer-Policy`, `Origin-Agent-Cluster` and the HSTS below.
 */
// HSTS comes in short (one day) and only in production. The header is a promise the
// browser keeps: publishing a year right away makes any certificate error
// irreversible for the `max-age` duration, and in development `localhost` comes up
// over HTTP.
let hsts: false | { maxAge: number } = false
if (Env.isProduction()) hsts = { maxAge: 60 * 60 * 24 }

kernel.register(helmet, {
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: false,
  crossOriginEmbedderPolicy: false,
  // Explicit `deny`: helmet's default is `sameorigin`
  // (`helmet/index.cjs:292`), and the comment above already promised `DENY` without
  // anything configuring it. In an API there is no document of ours to frame, so
  // `sameorigin` does not loosen for a reason - it loosens by omission.
  frameguard: { action: 'deny' },
  hsts,
})

kernel.register(cors, {
  origin: (origin, callback) => {
    /**
     * A request without `Origin` passes: it is what curl, Postman and a mobile app
     * send, and no browser omits the header in a cross-origin call.
     *
     * It is not a hole: CORS protects the **browser** from a page of another
     * origin reading the response; a client without an origin has no such restriction to
     * bypass. What blocks a request without a session is the guard, not this — and the
     * origin hook below still checks the `Origin` on the simple content-types,
     * which are the ones that would skip the preflight.
     */
    if (!origin) return callback(null, true)

    if (Origins.isAllowedOrigin(origin)) return callback(null, true)

    // No error: answering without the CORS headers already prevents the browser from reading
    // the response, and the origin hook refuses the write with 403. An `Error` here
    // became a 500 on any route.
    return callback(null, false)
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  credentials: true,
  allowedHeaders: [
    // Without `Authorization` and `Cookie` (`backend-fastify.md` §11 #3): the session
    // is the httpOnly cookie the browser attaches on its own (`Cookie` is a header
    // forbidden to JavaScript), and the agent's (MCP) `Bearer` comes from a server,
    // without `Origin` and without a preflight.
    'Content-Type',
    'X-Requested-With',
    'Accept',
    'Origin',
    'Access-Control-Request-Method',
    'Access-Control-Request-Headers',
    'X-Timezone',
    'X-Skip-Log',
    'X-Auth-Account-Id',
    // The tab's active plane (`app/hooks/workspace/workspace.service.ts`). Without it here the
    // preflight brings down **every** request of whoever entered a workspace; the
    // frontend interceptor only sends the header when there is an active workspace, so
    // the installation kept working and the failure only showed up after the switcher.
    'X-Workspace',
    // The wizard's bootstrap secret (`middleware/setup-bootstrap.middleware`).
    // Without it here the preflight brings down every `/setup/step/*` submission made
    // by the browser, and the wizard cannot be finished in the very window it
    // should protect.
    'X-Setup-Secret',
  ],
  // `ETag` and `Content-Disposition` are read by the browser's JavaScript, and without
  // being here they arrive as `null`. In a multipart upload with the **local** driver the
  // part goes up to the API itself (not to a bucket), so whoever needs to expose
  // the ETag is this CORS, and not the bucket's `ExposeHeaders`: without it
  // `lib/multipart-upload.ts` never gets to call complete, the upload stays
  // `PENDING` forever and the interface attaches nothing. `Content-Disposition`
  // is the file name the server picks in every CSV export
  // (`services/http-response/`), in the workspace export and in the import template.
  // Without `Set-Cookie`: a forbidden response header, the browser never
  // hands it to JavaScript, exposed or not.
  exposedHeaders: ['ETag', 'Content-Disposition'],
  optionsSuccessStatus: 200,
  // Without `Access-Control-Max-Age` the browser keeps the preflight for 5 s, and
  // every PUT/PATCH/DELETE with JSON went out in pairs (OPTIONS + the method) on the same
  // URL -- in the network panel, "the same mutation 2x". 10 min covers the editing
  // session; Chrome caps it at 2 h.
  maxAge: 600,
  preflightContinue: false,
  preflight: true,
})

/**
 * The route limiter (`backend-fastify.md` §11 item 4): `@fastify/rate-limit`
 * with the counter in Redis, so it applies across replicas. `global: false` because the
 * limit is per route, through the named policies of `start/limiter.ts` that
 * `RateLimitMiddleware` applies with `createRateLimit()`.
 * _doc-lib/fastify-plugins.md#@fastify/rate-limit
 */
kernel.register(rateLimit, {
  global: false,
  redis: getInstanceByToken<RedisContract>(IoredisService).connection(),
  nameSpace: 'ratelimit:',
})

kernel.register(cookie, {
  secret: Env.COOKIE_SECRET,
})

const expiresIn = 60 * 60 * 24 * 1 // 1 day
const JWT_ISSUER = 'lowcodejs-api'
const JWT_AUDIENCE = 'lowcodejs-app'

kernel.register(jwt, {
  secret: {
    private: Buffer.from(Env.JWT_PRIVATE_KEY, 'base64'),
    public: Buffer.from(Env.JWT_PUBLIC_KEY, 'base64'),
  },
  // The token is for this API and this app only: verification pins `iss` and `aud`
  // and demands `exp`, so a token of the same key minted for another service is
  // not a session (`backend-fastify.md` §13 item 5; _doc-lib/fastify-jwt.md).
  sign: {
    expiresIn: expiresIn,
    algorithm: 'RS256',
    iss: JWT_ISSUER,
    aud: JWT_AUDIENCE,
  },
  verify: {
    algorithms: ['RS256'],
    allowedIss: JWT_ISSUER,
    allowedAud: JWT_AUDIENCE,
    // `allowedIss`/`allowedAud` only judge a claim that is present: demand them.
    requiredClaims: ['exp', 'iss', 'aud'],
  },
  cookie: {
    signed: false,
    cookieName: ACCESS_TOKEN_COOKIE,
  },
})

// Hard ceiling of the multipart parser (server protection). The platform's file
// upload **no longer goes through here**: it goes in parts straight
// to storage (`features/workspace/files/`), and its limit is the
// Setting's FILE_UPLOAD_MAX_SIZE, checked on `POST /files`. What still
// goes through this parser is what the application needs to **read byte by byte**: the chat
// attachment, the CSV import, the table import from a spreadsheet, the document
// transcription and the `.zip` of the bulk file upload.
//
// The parser bypasses `bodyLimit`, so every limit is explicit (the README
// asks for it): one file per request, as every route reads one; few small
// fields (the doc transcription sends `documentTypeId`); and a parts cap
// instead of the plugin's 1000. `fileSize` is per file; the route narrows it
// in `services/multipart`. Crossing `files`/`fields`/`parts` answers 413,
// translated in `exceptions/handler.ts`.
// _doc-lib/fastify-plugins.md#@fastify/multipart
// https://raw.githubusercontent.com/fastify/fastify-multipart/HEAD/README.md
const UPLOAD_HARD_CEILING = 200 * 1024 * 1024 // 200mb
kernel.register(multipart, {
  limits: {
    fileSize: UPLOAD_HARD_CEILING,
    files: 1,
    fields: 10,
    fieldSize: 64 * 1024,
    parts: 11,
  },
})

// A multipart upload part on the local driver: the body is raw binary and the
// handler consumes it as a stream. Without this parser Fastify would refuse the
// content-type with 415 before the route ran, and buffering the whole part
// would defeat the reason for slicing the file.
kernel.addContentTypeParser(
  'application/octet-stream',
  function rawStream(_request, payload, done) {
    done(null, payload)
  },
)

// No route receives `text/plain`, and Fastify's default parser consumed the
// body before the upload part route read the stream: the single-use URL
// was burned by an empty part with a valid eTag. Without it the type falls into
// the `*` below, which only accepts an empty body.
kernel.removeContentTypeParser('text/plain')

/**
 * A request **without a body** is valid, whatever the declared `content-type`.
 *
 * Fastify only skips the parse when there is no `content-type` at all. With a
 * declared type and no registered parser it answers **415**, and with
 * `application/json` and an empty body, **400** — without the route getting to run.
 *
 * That brought down the card trash: `PATCH /tables/:slug/rows/:_id/trash` has no
 * body by design, and a client that declares a type anyway (axios
 * sends `application/x-www-form-urlencoded` on a PATCH without data, and that is what an
 * old tab still runs) got 415 — before, 500 —, always for the same
 * reason.
 *
 * The cut is narrow on purpose: **only an empty body passes**. An unknown
 * type WITH content is still 415, so nothing the API cannot read
 * gets in. And it does not open CSRF: the origin hook above already requires an allowlisted `Origin`
 * on the simple content-types, and an empty body carries no payload at all.
 */
kernel.addContentTypeParser(
  '*',
  { parseAs: 'string', bodyLimit: 0 },
  function emptyBody(request, body: string, done) {
    if (body === '') return done(null, undefined)

    const t = i18n.translator(request.locale)
    return done(
      HTTPException.UnsupportedMediaType(
        t('http.unsupported_media_type'),
        'UNSUPPORTED_MEDIA_TYPE',
      ),
    )
  },
)

// The shared error components (`openapi.md` #erros-do-use-case):
// registered before the routes, which cite them through `$ref`.
for (const schema of ERROR_SCHEMAS) kernel.addSchema(schema)

kernel.register(swagger, {
  // The Zod request parts published as the JSON Schema the generator writes.
  transform: RouteSchema.swaggerTransform,
  // The component name is the schema's `$id` (`Error404PostNotFound`), and not the
  // positional `def-N` the plugin would give.
  refResolver: {
    buildLocalReference: (json, _baseUri, _fragment, index) => {
      if (typeof json.$id === 'string') return json.$id
      return `def-${index}`
    },
  },
  openapi: {
    // The prose of each sidebar group. Without this line the document goes out
    // without `tags` at the top and Scalar shows only the label, with the descriptions of
    // `config/openapi.ts` reaching nowhere.
    tags: OpenApiTags.documentTags(),
    info: {
      title: 'LowCodeJs API',
      version: '1.0.0',
      description: 'LowCodeJs API with JWT cookie-based authentication',
    },
    servers: [
      {
        url: Env.APP_SERVER_URL,
        description: 'Base URL',
      },
    ],
    components: {
      securitySchemes: {
        cookieAuth: {
          type: 'apiKey',
          in: 'cookie',
          name: 'accessToken',
        },
      },
    },
  },
})

kernel.register(scalar, {
  routePrefix: '/documentation',
  configuration: {
    title: 'LowCodeJs API',
    theme: 'default',
  },
})

await DiRegistry.registerDependencies()

// Hooks and error handler resolved from the container; must be after
// `registerDependencies()` above. Resolving before returns `undefined` silently (the
// `boot:check` caught that inversion).

// First hooks of the chain: they resolve the request's workspace before any
// other, so the content-disposition (which serves files by workspace
// prefix) and the route middlewares already find it in `request.workspace`.
//
// There are two on purpose. The scope's `enterWith` only reaches the handler if it runs
// before the chain's first `await`, and resolving the slug requires going to the database;
// together in a single hook, the scope was born in a child context and got lost. That is why
// the second is **not** `async` and does **not** return a promise: it must run
// inside the same context from which Fastify continues.
//
// The second uses the **callback** style (`done`), and not the promise one: a hook that
// returns `undefined` without calling `done` leaves Fastify waiting forever;
// the request hangs. And the synchronous `done()`, right after `enter`, continues the
// chain inside the same context, which is precisely what `enterWith` needs.
// The refusals of the global request hooks as HTTP answers: the hooks answer
// a fact (`backend.md` §5.3) and the status, message and `code` live here,
// where they are registered.
const HOOK_REFUSAL = {
  AUTHENTICATION_REQUIRED: (t: Translate): HTTPException =>
    HTTPException.Unauthorized(
      t('common.authentication_required'),
      'AUTHENTICATION_REQUIRED',
    ),
  WORKSPACE_NOT_FOUND: (t: Translate): HTTPException =>
    HTTPException.NotFound(
      t('common.workspace_not_found'),
      'WORKSPACE_NOT_FOUND',
    ),
  NOT_A_WORKSPACE_MEMBER: (t: Translate): HTTPException =>
    HTTPException.Forbidden(
      t('http.not_a_workspace_member'),
      'NOT_A_WORKSPACE_MEMBER',
    ),
} satisfies Record<
  (SessionRequiredRefusal | WorkspaceHookRefusal)['code'],
  (t: Translate) => HTTPException
>

// The language before everything: the refusal of the workspace hook right below already goes out in
// the request's language (`i18n.md` §3).
const localeHook = getInstanceByToken<LocaleHookService>(LocaleHookService)
kernel.addHook('onRequest', (request, _response, done) => {
  localeHook.handle(request)
  done()
})

// Every response of a request with a session is `private, no-store`
// (`backend.md` §5.7 item 8); a route that sets its own `Cache-Control` wins.
const cacheControlHook = getInstanceByToken<CacheControlHookService>(
  CacheControlHookService,
)
kernel.addHook('onRequest', (request, response, done) => {
  cacheControlHook.handle(request, response)
  done()
})

const workspaceHook =
  getInstanceByToken<WorkspaceHookContract>(WorkspaceHookService)
kernel.addHook('onRequest', async (request) => {
  const refusal = await workspaceHook.resolve(request)
  if (refusal) throw HOOK_REFUSAL[refusal.code](i18n.translator(request.locale))
})
kernel.addHook('onRequest', (request, _response, done) => {
  workspaceHook.enter(request)
  done()
})

// CSRF barrier by `Origin` on the simple content-types (multipart and
// form-urlencoded), which the browser sends without a preflight. Callback style: the
// service calls `done()` or answers 403. See `app/hooks/csrf-origin/csrf-origin.service.ts`.
const csrfOriginHook = getInstanceByToken<CsrfOriginHookService>(
  CsrfOriginHookService,
)
kernel.addHook('onRequest', (request, response, done) =>
  csrfOriginHook.handle(request, response, done),
)

// `/openapi.json` and `/documentation` only for MASTER; the others get 404.
// See `app/hooks/docs-guard/docs-guard.service.ts`.
const docsGuardHook =
  getInstanceByToken<DocsGuardHookContract>(DocsGuardHookService)
kernel.addHook('onRequest', (request, response) =>
  docsGuardHook.handle(request, response),
)

const contentDispositionHook =
  getInstanceByToken<ContentDispositionHookService>(
    ContentDispositionHookService,
  )
kernel.addHook('onRequest', (request, response) =>
  contentDispositionHook.handle(request, response),
)

// Before serialization, and not on `onSend`: here the payload is still an object, and
// on `onSend` it is already a string — signing there would require one extra parse and stringify
// on every response.
const presignedUrlHook = getInstanceByToken<PresignedUrlHookContract>(
  PresignedUrlHookService,
)
kernel.addHook('preSerialization', (request, response, payload) =>
  presignedUrlHook.handle(request, response, payload),
)

// After the URL signing, and still before serialization: the payload is the
// final object, exactly what the client will receive.
const secretLeakHook = getInstanceByToken<SecretLeakHookContract>(
  SecretLeakHookService,
)
kernel.addHook('preSerialization', (request, _response, payload) =>
  secretLeakHook.handle(request, payload),
)
// `preSerialization` does not run for an already serialized payload (string, Buffer,
// stream): the exported CSV and the hand-built JSON go through `onSend`.
kernel.addHook('onSend', (request, response, payload) =>
  secretLeakHook.handleSent(request, response, payload),
)

const loggerHook = getInstanceByToken<LoggerHookContract>(LoggerHookService)
kernel.addHook('preHandler', (request) => loggerHook.prefetch(request))
kernel.addHook('preSerialization', (request, _response, payload) =>
  loggerHook.capture(request, payload),
)
kernel.addHook('onResponse', (request, response) =>
  loggerHook.handle(request, response),
)

// `[security > <event>]` read from the final status (`backend.md` §5.5).
const securityEventHook = getInstanceByToken<SecurityEventHookContract>(
  SecurityEventHookService,
)
kernel.addHook('onSend', (request, response, payload) =>
  securityEventHook.handle(request, response, payload),
)

// Records in the "Histórico de erros" the error responses (>= 400, except 401) of
// authenticated users (best effort).
const errorLogHook =
  getInstanceByToken<ErrorLogHookContract>(ErrorLogHookService)
kernel.addHook('onSend', (request, response, payload) =>
  errorLogHook.handle(request, response, payload),
)

// Deny by default (`backend.md` §4.10): after the route guards
// (`onRequest`), before reading the body. A public route is only one that has
// `config: PUBLIC_ROUTE`; the kernel's and the plugins' get the mark on `onRoute`.
const sessionRequiredHook = getInstanceByToken<SessionRequiredHookContract>(
  SessionRequiredHookService,
)
kernel.addHook('onRoute', (route) => sessionRequiredHook.markKernelRoute(route))
// Promise, and not a sync return: a hook that neither returns one nor calls
// `done` leaves the request hanging.
kernel.addHook('preParsing', (request) => {
  const refusal = sessionRequiredHook.handle(request)
  if (refusal)
    return Promise.reject(
      HOOK_REFUSAL[refusal.code](i18n.translator(request.locale)),
    )
  return Promise.resolve()
})

const errorHandler = getInstanceByToken<ExceptionHandler>(ExceptionHandler)
kernel.setErrorHandler((error, request, response) =>
  errorHandler.handle(
    error,
    request,
    response,
    i18n.translator(request.locale),
  ),
)

kernel.register(bootstrap, {
  controllers: [...(await ControllerLoader.loadControllers())],
})

// Loads the extension registry as soon as the kernel is ready. Runs both
// on the server boot (bin/server.ts) and in the E2E tests (which call
// kernel.ready() in the suite). A scan failure is non-fatal; it only logs.
const loadExtensionsHook = getInstanceByToken<LoadExtensionsHookContract>(
  LoadExtensionsHookService,
)
kernel.addHook('onReady', () => loadExtensionsHook.handle())

/**
 * An unmatched route does not go through `setErrorHandler`: without this the 404 went out with
 * Fastify's `{ message, error, statusCode }`, and the client — which reads `status` and
 * `code` — got an error without the two fields it compares.
 *
 * `/storage/<key>` also falls here: the file is served by the `onRequest` of
 * `app/hooks/content-disposition/content-disposition.service.ts`, and Fastify only considers the response
 * sent when the stream ends (`reply.sent` is `writableEnded`). If the client
 * closes the connection in the middle of the download, the cycle goes on until this handler with the
 * headers already written, and a second `send` became ERR_HTTP_HEADERS_SENT in an
 * unhandled rejection. Whoever already started answering does not answer again.
 */
kernel.setNotFoundHandler((request, response) => {
  if (response.raw.headersSent) return

  return ResponseEnvelope.sendError(
    response,
    404,
    i18n.t(request.locale, 'http.route_not_found'),
    'ROUTE_NOT_FOUND',
  )
})

export { kernel }
