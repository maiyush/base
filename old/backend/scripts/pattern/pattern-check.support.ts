import { posix } from 'node:path'

/**
 * The `pattern:check` rules (`_standards/backend.md` §10): what ESLint does not
 * reach because it depends on *where* the file is.
 *
 * Works over the already read file list (path relative to the backend
 * root, `/` separator, and the content). Does not touch disk: the spec builds the tree
 * in memory and checks each rule in isolation.
 */

export type SourceFile = {
  readonly path: string
  readonly content: string
}

/**
 * The guard-rails' single finding format (`backend.md` §10): English keys, like
 * every identifier (`typescript.md` §12, régua #258).
 */
export type Finding = {
  readonly file: string
  readonly line: number
  readonly rule: string
  readonly section: string
  readonly message: string
}

export type PatternConfig = {
  /**
   * Queries that see the archived on purpose (`backend.md` §4.8), with the
   * why in the code of each one.
   */
  readonly softDeleteExempt: ReadonlyArray<string>
  /**
   * ENV reader keys that no `Env.<KEY>` reads because whoever reads them is the
   * framework or the runtime, straight from `process.env` (`backend.md` §6).
   */
  readonly envOutsideReader: ReadonlyArray<string>
  /**
   * Backend root entries outside the `architecture.md` §3 tree, each
   * one with the reason for staying where it is.
   */
  readonly rootExceptions: ReadonlyArray<{
    readonly entry: string
    readonly reason: string
  }>
  /**
   * A rule the code does not meet yet → the reason, with the task that zeroes it.
   * The counts live in `scripts/pattern-check.baseline.json` and only shrink
   * (`pattern-check.baseline.ts`).
   */
  readonly baseline: Readonly<Record<string, string>>
  /**
   * The type boundaries (`typescript.md` §2.1): the file of the class that
   * receives outside data (driver, external API, raw body, header, caught
   * error) and converts it once. Only there `typeof`, `in`, `instanceof` and
   * `Array.isArray` are allowed; each one with its reason.
   */
  readonly typeBoundaries: ReadonlyArray<{
    readonly file: string
    readonly reason: string
  }>
}

export type ActionPath = {
  readonly module: string
  readonly resource: string
  readonly action: string
  readonly file: string
}

export const FEATURES = 'app/features/'
export const ENV_READER = 'start/env.ts'
/** The configured `z`: the only file that imports `zod` (`architecture.md` §3, `DECISIONS.md` #241). */
export const ZOD_HOME = '../shared/src/validator.ts'
/** Where the schema-import rule applies: the backend, the `shared/` package and the frontend. */
export const SCHEMA_SCOPE = ['../shared/src/', '../frontend/src/'] as const
export const SHARED_SRC = '../shared/src/'
/** A `shared/` unit spec (`<x>.test.ts`, `architecture.md` §8). */
export const SHARED_TEST = /\.test\.ts$/
/**
 * The rich-text extension list: the only `shared/` file that imports `@tiptap/*`
 * and `lowlight` (plus the `hast` type of its output; decision #59, a
 * divergence of `architecture.md` §2).
 */
export const RICH_TEXT_HOME = '../shared/src/rich-text-schema.ts'
export const RICH_TEXT_PACKAGE = /^(?:@tiptap\/|lowlight(?:\/|$)|hast$)/
/**
 * A package import (an npm name, optionally scoped, with a subpath): neither
 * relative, nor a `#` alias, nor a `from "..."` that only sits inside a string.
 */
export const BARE_PACKAGE =
  /^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(?:\/[\w./-]*)?$/

/**
 * Directories required even when empty (`backend.md` §1.1): the
 * cross-cutting ones are born empty-but-present (`policies/`, `repositories/`,
 * `domain/`).
 */
export const REQUIRED_DIRECTORIES = [
  'app/core',
  'app/core/openapi',
  'app/domain',
  'app/repositories',
  'app/features',
  'app/exceptions',
  'app/models',
  'app/services',
  'app/middleware',
  'app/policies',
] as const

/**
 * The file floor (`backend.md` §1.1, `architecture.md` §3 and §7): the
 * `Either` comes from `shared/`; `exceptions/` closed; and the two floor
 * services, `storage` and `mail`, with contract, implementation and double. Each
 * entry accepts any one of the listed paths.
 */
export const REQUIRED_FILES: ReadonlyArray<{
  readonly anyOf: readonly [string, ...string[]]
  readonly section: string
}> = [
  { anyOf: ['../shared/src/either.ts'], section: 'backend.md §1.1' },
  { anyOf: ['app/core/response.ts'], section: 'architecture.md §3' },
  { anyOf: ['app/core/validator.ts'], section: 'architecture.md §3' },
  { anyOf: ['app/core/validator.unit.spec.ts'], section: 'architecture.md §3' },
  { anyOf: ['app/exceptions/http.exception.ts'], section: 'backend.md §1.1' },
  { anyOf: ['app/exceptions/handler.ts'], section: 'backend.md §1.1' },
  {
    anyOf: ['app/features/health-check.controller.ts'],
    section: 'architecture.md §7',
  },
  { anyOf: ['start/kernel.ts'], section: 'architecture.md §3' },
  {
    anyOf: ['app/services/storage/storage.contract.ts'],
    section: 'backend.md §1.1',
  },
  {
    anyOf: ['app/services/storage/storage.service.ts'],
    section: 'backend.md §1.1',
  },
  {
    anyOf: ['app/services/storage/storage.fake.ts'],
    section: 'backend.md §1.1',
  },
  {
    anyOf: ['app/services/mail/mail.contract.ts'],
    section: 'backend.md §1.1',
  },
  { anyOf: ['app/services/mail/mail.service.ts'], section: 'backend.md §1.1' },
  { anyOf: ['app/services/mail/mail.fake.ts'], section: 'backend.md §1.1' },
]

/**
 * What the backend root holds by `architecture.md` §3 and §3.3, plus the
 * repository files every package carries (§9). Anything else is a registered
 * exception in `pattern-check.config.ts`.
 */
export const ROOT_TREE = new Set([
  'AGENTS.md',
  'CLAUDE.md',
  '.gitignore',
  'package.json',
  'tsconfig.json',
  'eslint.config.js',
  'prettier.config.js',
  'Dockerfile-production',
  '.dockerignore',
  'docker-compose.yml',
  '.env.example',
  '.env.test',
  'openapi.json',
  'app',
  'bin',
  'commands',
  'config',
  'database',
  'resources',
  'scripts',
  'start',
  'tests',
  'tsup.config.ts',
  'vitest.unit.config.ts',
  'vitest.e2e.config.ts',
])

export const EXCEPTION_FILES = new Set(['http.exception.ts', 'handler.ts'])

/** Code folders where the import and ENV rules apply. */
export const CODE_ROOTS = [
  'app/',
  'start/',
  'config/',
  'database/',
  'bin/',
  'commands/',
] as const

export const KEBAB_SEGMENT = /^_?[a-z0-9]+(?:-[a-z0-9]+)*$/
export const KEBAB_FILE =
  /^_?[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)*\.ts$/
export const SPEC = /\.spec\.ts$/

/**
 * Runtime type check (`typescript.md` §2.1): `typeof x
 * ===`, `'k' in x`, `instanceof` and `Array.isArray(`.
 */
export const RUNTIME_TYPE_CHECK =
  /\btypeof\s+[\w.?[\]'"]+\s*[!=]==?|['"`][\w$.-]+['"`]\s+in\s+\w|\binstanceof\b|\bArray\.isArray\(/g

/**
 * The trash filter as a query: the ruler's `deletedAt` or this project's `trashed`
 * (`docs/ARCHITECTURE.md`, "Lixeira"), with a literal value or an operator
 * (`{ trashed: false }`, `{ deletedAt: { $exists: ... } }`) and the qualified
 * `whereNull('posts.deleted_at')`; not the response field
 * (`trashed: row.trashed`).
 */
export const SOFT_DELETE_FILTER =
  /\b(?:deletedAt|trashed)['"]?\s*:\s*(?:null\b|true\b|false\b|\{\s*\$(?:exists|ne|eq|in|type)\b)|where(?:Not)?Null\(\s*['"](?:\w+\.)?(?:deletedAt|deleted_at)/

/**
 * Where the trash filter lives (`backend.md` §4.8): the model, the
 * repository implementation (in a driver without an ODM there is no scope; the filter stays
 * inside it, and the feature never sees it) and the domain, which keeps the state.
 */
export const SOFT_DELETE_HOMES = [
  'app/models/',
  'app/repositories/',
  'app/domain/',
] as const
/**
 * MinIO is test storage: only the local compose, the compiled image and the
 * CI check workflows cite it (`tooling.md` §7 step 7 and §8.4,
 * `docs/DECISIONS.md` #11). Production is S3 or R2: image and
 * deploy workflows stay barred.
 */
export const MINIO = /\bminio\b/i
export const MINIO_HOMES = [
  'docker-compose.yml',
  'infra/minio/',
  '../.github/workflows/main-check-',
] as const

// Relation by `$in` through the referenced collection, never `$lookup`. The
// one home is the scoped collection, which still puts the plane filter inside
// a join as a second barrier.
export const LOOKUP = /\$lookup\b/
export const LOOKUP_HOME = 'app/repositories/shared/scoped-collection.ts'

/**
 * `architecture.md` §3 (+ §3.1 and §3.3): the role suffix each layer of
 * `app/` accepts; `''` is the name without a role (`core/response.ts`, `models/user.ts`,
 * the extension's `boot.ts`, `_shared.<tema>.ts`). `features/` is left out: the
 * `featureTree` already closes its tree file by file. The contract is
 * `.contract.ts` (`backend-fastify.md` §3); `-contract.service.ts` fails.
 */
export const LAYER_SUFFIXES: Readonly<Record<string, ReadonlyArray<string>>> = {
  core: ['', 'generated'],
  domain: ['entity', 'errors', 'value-object'],
  // `''`, `mongo` and `memory`: only the unit of work (`domain.md` §6), which
  // `expectedRole` pins to `repositories/unit-of-work/`.
  repositories: [
    'repository',
    'mongo.repository',
    'memory.repository',
    'base',
    '',
    'mongo',
    'memory',
  ],
  models: [''],
  services: ['contract', 'service', 'fake', 'base'],
  policies: ['policy', 'base'],
  middleware: ['middleware'],
  exceptions: ['', 'exception'],
  hooks: ['contract', 'service'],
  extensions: [
    '',
    'controller',
    'use-case',
    'validator',
    'presenter',
    'base',
    'contract',
    'service',
    'fake',
    'middleware',
  ],
}

/** A repository inside an extension: it may read the core models it joins. */
export const EXTENSION_REPOSITORY =
  /^app\/extensions\/[^/]+\/[^/]+\/[^/]+\/repositories\//

/** A model inside an extension; group 1 is the extension's root. */
export const EXTENSION_MODEL =
  /^(app\/extensions\/[^/]+\/[^/]+\/[^/]+)\/models\//

/** The layers an extension repeats under its own root (`architecture.md` §3.1). */
export const EXTENSION_INNER_LAYERS: ReadonlyArray<string> = [
  'repositories',
  'models',
]

/** The shared package, the only outside one `domain/` imports (`architecture.md` §2). */
export const SHARED_PACKAGE = '@lowcodejs/shared'

export const FRONTEND = '../frontend/'
export const FRONTEND_HEALTH = '../frontend/src/routes/health-check.ts'
export const BACKEND_HEALTH = 'app/features/health-check.controller.ts'
export const HEALTH_PATH = '/health-check'
/** `architecture.md` §7: the probe route, in Fastify, in the decorator. */
export const BACKEND_HEALTH_ROUTE =
  /@GET\(\s*(?:\{[^}]*?\burl:\s*)?['"`]\/health-check['"`]/
/** The probe aliases the ruler refuses (`/health`, `/healthz`, `/status`, `/ping`). */
export const PROBE_ALIAS = '\\/(?:health|healthz|livez|readyz|status|ping)'
/**
 * A route with a probe name. `/status` only stays on the probe line: as a route it is
 * the end of a business path under the controller prefix (`/setup/status`).
 */
export const ROUTE_ALIAS =
  /(?:\burl:\s*|@(?:GET|HEAD)\(\s*|createFileRoute\(\s*)['"`]\/(?:health|healthz|livez|readyz|ping)['"`]/
/** Probe line: the Dockerfile `HEALTHCHECK`, the compose `test:`, `curl`/`wget`. */
export const PROBE_LINE = /\bHEALTHCHECK\b|^\s*test:|\bcurl\b|\bwget\b/
export const PROBE_URL = new RegExp(
  `https?:\\/\\/[^\\s'"/]+(?:${PROBE_ALIAS}|\\/)?(?=['"\\s]|$)`,
)

/**
 * What `_shared` does not import as a value (`backend.md` §4.9): model,
 * repository, service, ENV reader, config, and a database, disk, network
 * or process driver.
 */
export const SHARED_IO =
  /^(?:#(?:models|repositories|services|start|config)\/|(?:mongodb|pg|ioredis|undici|axios)(?:\/|$)|node:(?:fs|child_process|net|http|https|dgram|worker_threads)(?:\/|$))/

/** The session scope under a name other than `actor` (`backend.md` §4.3). */
export const SESSION_ALIASES =
  /(?:^|[{;,])\s*(userId|ownerId|createdBy|actorId|actorUserId|user)\??\s*:\s*string\b/

/** The raw JWT and the old session scope type: `actor` goes through the schema. */
export const LEGACY_ACTOR = /\bActorScope\b|\brequest\.user\b/

/**
 * The state and helpers of the rules: the read tree, the indexes and the checks
 * more than one rule uses. The rules live in `pattern-check.tree.ts` and
 * `pattern-check.rules.ts`, which extend this class.
 */
export abstract class PatternCheckSupport {
  protected readonly byPath: ReadonlyMap<string, SourceFile>
  protected readonly directories: ReadonlySet<string>

  constructor(
    protected readonly files: ReadonlyArray<SourceFile>,
    protected readonly config: PatternConfig,
    protected readonly rootEntries: ReadonlyArray<string> = [],
  ) {
    this.byPath = new Map(files.map((file) => [file.path, file]))
    const directories = new Set<string>()
    for (const file of files) {
      let dir = posix.dirname(file.path)
      while (dir !== '.' && !directories.has(dir)) {
        directories.add(dir)
        dir = posix.dirname(dir)
      }
    }
    this.directories = directories
  }

  /** As chaves declaradas no `export const Env = {...}` do leitor. */
  protected envKeys(): Set<string> {
    const reader = this.byPath.get(ENV_READER)
    if (!reader) return new Set()
    const schemaStart = reader.content.search(
      /export const EnvSchema\s*=\s*z\s*\.object\(\{/,
    )
    const schema = reader.content.slice(Math.max(schemaStart, 0))
    return new Set(
      [...schema.matchAll(/^ {4}([A-Z][A-Z0-9_]*):/gm)].map(
        (match) => match[1] ?? '',
      ),
    )
  }

  /** The keys the code reads as `Env.<KEY>` outside the reader. */
  protected envReads(): Set<string> {
    const used = new Set<string>()
    for (const file of this.codeFiles()) {
      if (file.path === ENV_READER) continue
      for (const match of file.content.matchAll(
        /\bEnv\.([A-Z][A-Z0-9_]*)\b/g,
      )) {
        if (match[1]) used.add(match[1])
      }
    }
    return used
  }

  /**
   * The layer a file belongs to. An extension repeats the tree with its own
   * root (`architecture.md` §3.1): `extensions/<pkg>/<type>/<id>/repositories/`
   * and `.../models/` follow the rules of `app/repositories/` and `app/models/`.
   */
  protected layerOf(parts: ReadonlyArray<string>): string {
    const layer = parts[1] ?? ''
    const inner = parts[5] ?? ''
    if (
      layer === 'extensions' &&
      parts.length > 6 &&
      EXTENSION_INNER_LAYERS.includes(inner)
    )
      return inner
    return layer
  }

  /**
   * `architecture.md` §3 and §6: the layer's suffix whitelist. Specs stay
   * out (their place belongs to other rules); `features/` too (`featureTree`).
   */
  protected suffixProblem(
    parts: ReadonlyArray<string>,
    name: string,
  ): string | null {
    if (SPEC.test(name)) return null
    const layer = this.layerOf(parts)
    if (layer === 'features') return null
    const allowed = LAYER_SUFFIXES[layer]
    if (parts.length < 3 || allowed === undefined)
      return `app/${layer} fora da arvore de architecture.md §3`
    const suffix = name
      .replace(/^_shared\./, '')
      .replace(/\.ts$/, '')
      .split('.')
      .slice(1)
      .join('.')
    if (allowed.includes(suffix)) return null
    return `".${suffix}" nao e papel de ${layer}/; aceitos: ${allowed.map((item) => `.${item}`).join(', ')}`
  }

  // ------------------------------------------------------------- apoio

  protected finding(
    file: string,
    line: number,
    rule: string,
    section: string,
    message: string,
  ): Finding {
    return { file, line, rule, section, message }
  }

  protected misplaced(file: SourceFile, name: string): Finding {
    if (name.endsWith('.validator.ts')) {
      return this.finding(
        file.path,
        1,
        'validator-per-resource',
        'backend.md §4.4',
        'validator fica em <modulo>/<recurso>/<recurso>.validator.ts',
      )
    }
    return this.finding(
      file.path,
      1,
      'action-in-folder',
      'backend.md §1.2',
      'em features/ so entram <modulo>/<recurso>/<acao>/<acao>.<papel>.ts, <recurso>.validator.ts, _shared.<tema>.ts e _shared.<tema>.base.ts',
    )
  }

  /**
   * `_shared.<tema>.ts` (pure) or `_shared.<tema>.base.ts` (the template
   * method base shared by 2+ resources, `backend.md` §3).
   */
  /**
   * `<recurso>.presenter.ts`, the `_shared.<recurso>-refusal.ts` translator of
   * domain facts and their unit specs (`architecture.md` §3, `domain.md` §2).
   */
  protected isResourcePiece(resource: string, name: string): boolean {
    return (
      name === `${resource}.presenter.ts` ||
      name === `${resource}.presenter.unit.spec.ts` ||
      /^_shared\.[a-z0-9]+(?:-[a-z0-9]+)*-refusal(?:\.unit\.spec)?\.ts$/.test(
        name,
      )
    )
  }

  protected isShared(name: string): boolean {
    return /^_shared\.[a-z0-9]+(?:-[a-z0-9]+)*(?:\.base)?\.ts$/.test(name)
  }

  /**
   * The pure `_shared` and its unit spec, which lives beside it
   * (`architecture.md` §8: pure `_shared` always has a unit test).
   */
  protected isSharedOrItsSpec(name: string): boolean {
    return /^_shared\.[a-z0-9]+(?:-[a-z0-9]+)*(?:\.base)?(?:\.unit\.spec)?\.ts$/.test(
      name,
    )
  }

  /** `app/features/<module>/<resource>/<action>/<file>`, or `null`. */
  protected actionOf(path: string): ActionPath | null {
    if (!path.startsWith(FEATURES)) return null
    const parts = path.slice(FEATURES.length).split('/')
    if (parts.length !== 4) return null
    const [module, resource, action, file] = parts
    if (!module || !resource || !action || !file) return null
    return { module, resource, action, file }
  }

  protected roleOf(action: ActionPath): 'Controller' | 'UseCase' | null {
    if (action.file === `${action.action}.controller.ts`) return 'Controller'
    if (action.file === `${action.action}.use-case.ts`) return 'UseCase'
    return null
  }

  /** What is wrong with the file suffix, or `null`. */
  protected expectedRole(
    parts: ReadonlyArray<string>,
    name: string,
  ): string | null {
    if (SPEC.test(name)) return null
    const layer = parts[1]
    const parent = parts[parts.length - 2] ?? ''

    // `backend-fastify.md` §3: the contract is `<nome>.contract.ts`, in any
    // layer; the old `<nome>-contract.service.ts` form is gone (6.1).
    if (name.endsWith('-contract.service.ts') && layer !== 'middleware')
      return `contrato e <nome>.contract.ts, nao "${name}"`

    if (layer === 'middleware' && parts.length === 3) {
      // One class with a static `hook()` per guard (`backend-fastify.md` §1):
      // no contract and no service beside it.
      if (/^[a-z0-9-]+\.middleware\.ts$/.test(name)) return null
      return 'middleware e <nome>.middleware.ts'
    }
    if (layer === 'policies') {
      if (name.endsWith('.policy.ts')) return null
      return 'policy e <entidade>.policy.ts'
    }
    if (layer === 'domain') {
      // `architecture.md` §3: `domain/<entidade>/` holds the entity and its
      // facts; `domain/shared/` holds the backend-only value objects.
      if (parts.length === 4 && parent === 'shared') {
        if (name.endsWith('.value-object.ts')) return null
        return 'em domain/shared/ so entra <nome>.value-object.ts'
      }
      if (
        parts.length === 4 &&
        (name === `${parent}.entity.ts` || name === `${parent}.errors.ts`)
      )
        return null
      return 'em domain/<entidade>/ so entram <entidade>.entity.ts e <entidade>.errors.ts'
    }
    if (layer === 'repositories') {
      // `architecture.md` §3 and `backend-fastify.md` §4: contract, Mongo and
      // memory implementations per entity; the mechanics 2+ repositories share
      // live in `repositories/shared/<nome>.ts` (régua #256), never loose at the root.
      if (parts.length === 4 && parent === 'shared') return null
      // `domain.md` §6: the unit of work and its two implementations.
      if (
        parts.length === 4 &&
        parent === 'unit-of-work' &&
        /^unit-of-work(\.mongo|\.memory)?\.ts$/.test(name)
      )
        return null
      const repository =
        /^([a-z0-9-]+?)(\.mongo|\.memory)?\.repository\.ts$/.exec(name)
      if (parts.length === 4 && repository && repository[1] === parent)
        return null
      return 'em repositories/<entidade>/ so entram <entidade>.repository.ts, <entidade>.mongo.repository.ts e <entidade>.memory.repository.ts (e unit-of-work/unit-of-work{,.mongo,.memory}.ts e shared/<nome>.ts)'
    }
    if (layer === 'services' || layer === 'hooks') {
      // `architecture.md` §3 and §3.1: `services/<name>/` and, inside it, only
      // `internal/<sub>/` (repeatable); a public sub-service is `services/<name>/`.
      const nested = parts.slice(3, -1)
      const pairs = nested.length % 2 === 0
      const onlyInternal = nested.every(
        (part, index) => index % 2 === 1 || part === 'internal',
      )
      if (layer === 'services' && (!pairs || !onlyInternal))
        return `sub-service e services/<nome>/ (publico) ou services/<nome>/internal/<sub>/; "${parts.slice(1, -1).join('/')}/" fora da arvore`
      const service = /^([a-z0-9-]+?)\.service\.ts$/.exec(name)
      if (service) {
        if (service[1] === parent) return null
        return `service e <nome>/<nome>.service.ts; "${name}" esta em "${parent}/"`
      }
      if (name.endsWith('.base.ts')) return null
      // `architecture.md` §3: the contract and the in-memory double for unit specs.
      if (name === `${parent}.fake.ts`) return null
      if (name === `${parent}.contract.ts`) return null
      return 'em services/ so entram <nome>.contract.ts, <nome>.service.ts, <nome>.fake.ts e <nome>.base.ts'
    }
    return null
  }

  protected layerProblem(
    from: string,
    specifier: string,
    target: string | null,
  ): { rule: string; message: string } | null {
    if (from.startsWith('app/domain/')) {
      // `architecture.md` §2 e §6: the domain imports core, itself and the
      // shared package, nothing else (no database, HTTP, framework, ENV).
      if (target === null) {
        if (SPEC.test(from) || specifier === SHARED_PACKAGE) return null
        return {
          rule: 'domain-imports-outside',
          message: `app/domain importa o pacote ${specifier}; so core, domain e ${SHARED_PACKAGE}`,
        }
      }
      if (target.startsWith('app/core/') || target.startsWith('app/domain/'))
        return null
      // The test factory (`architecture.md` §3, `database/factories/`) builds
      // the spec input; the domain code stays without it.
      if (SPEC.test(from) && target.startsWith('database/factories/'))
        return null
      return {
        rule: 'domain-imports-outside',
        message: `app/domain importa ${target}; so core, domain e ${SHARED_PACKAGE}`,
      }
    }
    if (target === null) return null

    // `architecture.md` §2 and §6: the model is only imported by repositories/.
    if (
      target.startsWith('app/models/') &&
      !SPEC.test(from) &&
      !from.startsWith('app/models/') &&
      !from.startsWith('app/repositories/') &&
      !EXTENSION_REPOSITORY.test(from)
    ) {
      return {
        rule: 'model-outside-repository',
        message: `importa ${target}; o model so e importado por repositories/`,
      }
    }

    // The same inside an extension (`architecture.md` §3.1): its model is read
    // by its own `repositories/`, and by its `openapi.ts`, the registry that
    // publishes the stored shape (the role of `core/openapi/response.ts`).
    const extensionModel = EXTENSION_MODEL.exec(target)
    if (extensionModel && !SPEC.test(from)) {
      const root = extensionModel[1] ?? ''
      const reads =
        from.startsWith(`${root}/models/`) ||
        from.startsWith(`${root}/repositories/`) ||
        from === `${root}/openapi.ts`
      if (!reads) {
        return {
          rule: 'model-outside-repository',
          message: `importa ${target}; o model da extensao so e importado pelos repositories/ dela`,
        }
      }
    }

    if (!from.startsWith('app/') || !target.startsWith('app/')) return null

    if (from.startsWith('app/core/')) {
      if (target.startsWith(FEATURES) || target.startsWith('app/services/')) {
        return {
          rule: 'core-imports-above',
          message: `app/core importa ${target}`,
        }
      }
      return null
    }

    if (from.startsWith('app/repositories/')) {
      if (
        target.startsWith('app/core/') ||
        target.startsWith('app/domain/') ||
        target.startsWith('app/models/') ||
        target.startsWith('app/repositories/')
      )
        return null
      return {
        rule: 'repository-imports-outside',
        message: `app/repositories importa ${target}; so core, domain, models e repositories`,
      }
    }

    if (
      !SPEC.test(from) &&
      !from.startsWith('app/repositories/') &&
      /\.(mongo|memory)\.repository\.ts$/.test(target)
    ) {
      return {
        rule: 'imports-repository-implementation',
        message: `importe o contrato ${target.replace(/\.(mongo|memory)\.repository\.ts$/, '.repository.ts')}, nao a implementacao`,
      }
    }

    // `architecture.md` §3.1, `solid.md` §2: `internal/` is not injected from outside
    // the owning module.
    const internal = /^app\/services\/([^/]+)\/internal\//.exec(target)
    if (
      internal &&
      !SPEC.test(from) &&
      !from.startsWith(`app/services/${internal[1]}/`)
    ) {
      return {
        rule: 'internal-outside-module',
        message: `importa ${target}; internal/ so e usado por services/${internal[1]}/`,
      }
    }

    if (from.startsWith('app/services/')) {
      if (target.startsWith(FEATURES)) {
        return {
          rule: 'service-imports-feature',
          message: `service importa ${target}`,
        }
      }
      return null
    }

    const implementation = this.contractedImplementation(from, target)
    if (implementation !== null) return implementation

    if (!from.startsWith(FEATURES) || !target.startsWith(FEATURES)) return null
    if (this.sameFeature(from, target)) return null
    return {
      rule: 'feature-imports-feature',
      message: `feature importa ${target}`,
    }
  }

  /**
   * `architecture.md` §2 and §6: features and extensions depend on the service
   * contract, and the container injects the implementation by the parameter type. The
   * extension's `boot.ts` is a composition root and may name the implementation;
   * `HttpResponseService` as the controller's field initializer is the exception
   * written in `backend-fastify.md` §2.
   */
  protected contractedImplementation(
    from: string,
    target: string,
  ): { rule: string; message: string } | null {
    const consumer =
      from.startsWith(FEATURES) ||
      (from.startsWith('app/extensions/') && posix.basename(from) !== 'boot.ts')
    // The spec resolves the implementation from the container on purpose
    // (`backend-fastify.md` §8).
    if (!consumer || SPEC.test(from)) return null
    if (!target.startsWith('app/services/')) return null
    if (!target.endsWith('.service.ts')) return null
    if (target === 'app/services/http-response/http-response.service.ts')
      return null
    // A service without a contract is concrete (`solid.md` §2): the class is imported.
    const contract = target.replace(/\.service\.ts$/, '.contract.ts')
    if (!this.byPath.has(contract)) return null
    return {
      rule: 'feature-imports-implementation',
      message: `importe o contrato ${contract}, nao a implementacao`,
    }
  }

  /**
   * What a feature may import from `features/`: its own action folder,
   * its own resource's validator, its own module's `_shared` and the
   * root `_shared`.
   */
  protected sameFeature(from: string, target: string): boolean {
    if (posix.dirname(from) === posix.dirname(target)) return true
    const own = from.slice(FEATURES.length).split('/')
    const other = target.slice(FEATURES.length).split('/')
    const name = other[other.length - 1] ?? ''

    if (other.length === 1) return this.isShared(name)
    if (other.length === 2) return other[0] === own[0] && this.isShared(name)
    if (other.length === 3) {
      return (
        other[0] === own[0] &&
        other[1] === own[1] &&
        (name === `${other[1]}.validator.ts` ||
          this.isResourcePiece(other[1] ?? '', name))
      )
    }
    return false
  }

  /** Path (relative to the root) the import reaches, or `null` if it is a package. */
  protected resolve(from: string, specifier: string): string | null {
    const aliases: ReadonlyArray<readonly [string, string]> = [
      ['#core/', 'app/core/'],
      ['#domain/', 'app/domain/'],
      ['#repositories/', 'app/repositories/'],
      ['#policies/', 'app/policies/'],
      ['#features/', 'app/features/'],
      ['#services/', 'app/services/'],
      ['#models/', 'app/models/'],
      ['#middleware/', 'app/middleware/'],
      ['#hooks/', 'app/hooks/'],
      ['#extensions/', 'app/extensions/'],
      ['#exceptions/', 'app/exceptions/'],
      ['#start/', 'start/'],
      ['#config/', 'config/'],
      ['#database/', 'database/'],
    ]
    for (const [alias, dir] of aliases) {
      if (specifier.startsWith(alias))
        return this.withExtension(dir + specifier.slice(alias.length))
    }
    if (specifier.startsWith('.')) {
      return this.withExtension(
        posix.normalize(posix.join(posix.dirname(from), specifier)),
      )
    }
    return null
  }

  protected withExtension(path: string): string {
    if (path.endsWith('.ts')) return path
    if (path.endsWith('.js')) return `${path.slice(0, -3)}.ts`
    return `${path}.ts`
  }

  protected imports(
    file: SourceFile,
  ): Array<{ specifier: string; line: number }> {
    const code = this.stripComments(file.content)
    const found: Array<{ specifier: string; line: number }> = []
    const pattern = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g
    for (const match of code.matchAll(pattern)) {
      if (match[1])
        found.push({
          specifier: match[1],
          line: this.lineOf(code, match.index ?? 0),
        })
    }
    return found
  }

  /** `type Payload` fields that carry the session scope under another name. */
  protected payloadSessionAliases(
    code: string,
  ): Array<{ name: string; line: number }> {
    const start = code.search(/\btype\s+Payload\b/)
    if (start < 0) return []

    // The type ends at the `;` or, without a semicolon (`tooling.md` §5), at the
    // line break with the parentheses closed, if the next line does not
    // continue the union or the intersection (`| ...`, `& ...`).
    let depth = 0
    let seen = false
    let end = code.length
    for (
      let index = code.indexOf('=', start) + 1;
      index < code.length;
      index++
    ) {
      const char = code[index] ?? ''
      if (char === '{' || char === '<' || char === '(' || char === '[') depth++
      if (char === '}' || char === '>' || char === ')' || char === ']') depth--
      if (depth !== 0) continue
      if (char === ';') {
        end = index
        break
      }
      if (char === '\n') {
        const next = code
          .slice(index + 1)
          .trimStart()
          .charAt(0)
        if (seen && next !== '|' && next !== '&') {
          end = index
          break
        }
        continue
      }
      if (char.trim() !== '') seen = true
    }

    const found: Array<{ name: string; line: number }> = []
    const firstLine = this.lineOf(code, start)
    code
      .slice(start, end)
      .split('\n')
      .forEach((line, offset) => {
        const alias = SESSION_ALIASES.exec(line)
        if (alias?.[1]) found.push({ name: alias[1], line: firstLine + offset })
      })
    return found
  }

  protected codeFiles(): ReadonlyArray<SourceFile> {
    return this.files.filter((file) =>
      CODE_ROOTS.some((root) => file.path.startsWith(root)),
    )
  }

  /** Swaps a comment for spaces, keeping line breaks (and the line count). */
  protected stripComments(source: string): string {
    return source
      .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
      .replace(/(^|[^:'"`\\])\/\/.*$/gm, (_line, before: string) => before)
  }

  protected lineOf(source: string, index: number): number {
    return source.slice(0, index).split('\n').length
  }

  protected pascal(kebab: string): string {
    return kebab
      .split('-')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join('')
  }

  protected singular(word: string): string {
    if (word.endsWith('ies')) return `${word.slice(0, -3)}y`
    if (/(?:sses|ches|shes|xes)$/.test(word)) return word.slice(0, -2)
    if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1)
    return word
  }
}
