import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import prettier from 'prettier'

import { OpenApiResponse } from '#core/openapi/response'
import { ZodRouteSchema } from '#core/openapi/zod-schema'
import { z } from '#core/validator'

import { type EmitContext, Emit } from './emit'
import {
  type IntrospectedError,
  type RouteIntrospection,
  type ValidatorReference,
  Introspect,
} from './introspect'
import { FindFiles } from '../lib/find-files'

// A CLI script writes to the terminal streams, never `console` (tooling.md §4.1).
function writeOut(text: string): void {
  process.stdout.write(`${text}\n`)
}

function writeErr(text: string): void {
  process.stderr.write(`${text}\n`)
}

/**
 * Generates the two contract artifacts.
 *
 * 1. `app/core/openapi/schema.generated.ts` — the `schema` of each route,
 *    read from the code through the AST. Does not need a database.
 * 2. `openapi.json` — the document the server publishes, obtained by starting the
 *    kernel and asking `@fastify/swagger`. Needs a database.
 *
 * **The second exists because the first does not show everything.** The registry keeps a
 * call — `detail('user/users')` —, so adding a field to a model
 * changes the contract of several routes without changing a byte of
 * `schema.generated.ts`. Without the committed document, that change does not show up in the
 * PR diff nor in `--check`.
 *
 * The document does not go into the build: `/openapi.json` is served from
 * `kernel.swagger()`, in memory, and nothing reads the file from disk. It is an artifact
 * for review and for generating a typed client.
 *
 * Both are committed artifacts, and not responses built on the fly. That has
 * three deliberate consequences:
 *
 * 1. a contract change shows up in the PR diff;
 * 2. CI refuses a contract that changed by accident (`--check`);
 * 3. the schema stays the same object Fastify uses at runtime, to
 *    validate the input with AJV and serialize the output — nothing changes on boot.
 *
 * ```
 * pnpm openapi:generate              # writes both
 * pnpm openapi:generate --check   # does not write; exits 1 if any diverges
 * pnpm openapi:generate --strict  # treats a warning as an error
 * ```
 */

const ROOT = process.cwd()
const FEATURES = join(ROOT, 'app/features')
const EXTENSIONS = join(ROOT, 'app/extensions')
const MIDDLEWARES = join(ROOT, 'app/middleware')
const OUTPUT = join(ROOT, 'app/core/openapi/schema.generated.ts')
const DOCUMENT = join(ROOT, 'openapi.json')

const CONTROLLER = /^(?!.*\.spec\.).*\.controller\.ts$/

export class Generate {
  static findControllers(root: string): Promise<string[]> {
    return FindFiles.findFiles(root, (name) => CONTROLLER.test(name))
  }

  /**
   * The errors each middleware can return, read from **its source**.
   *
   * A table written by hand here — "auth returns 401" — would diverge the day
   * someone added a check. The middlewares declare the errors
   * with `HTTPException.Factory('message', 'CAUSE')` and literal arguments,
   * exactly like the use-cases, so the same reading serves both.
   */
  static async readMiddlewareErrors(): Promise<
    Map<string, IntrospectedError[]>
  > {
    const found = new Map<string, IntrospectedError[]>()

    let entries: string[]
    try {
      entries = await readdir(MIDDLEWARES)
    } catch {
      return found
    }

    for (const entry of entries) {
      // Each guard is one `@Service()` class with a static `hook()` in
      // `<nome>.middleware.ts` (`backend-fastify.md` §1).
      const suffix = '.middleware.ts'
      if (!entry.endsWith(suffix)) continue

      const source = await Introspect.parseFile(join(MIDDLEWARES, entry))
      if (!source) continue

      // `authentication.middleware.ts`
      // -> `AuthenticationMiddleware`, which is the name the controller cites it by
      // in the `onRequest` chain.
      const name = entry
        .replace(suffix, '')
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join('')
        .concat('Middleware')

      // The middleware also delegates: `TableAccessMiddleware` calls
      // `TableAccessService`, and that is where `TABLE_PRIVATE`,
      // `INSUFFICIENT_PERMISSIONS` and the other 403 reasons live. Reading only the
      // middleware file left the routes with the right status and half the code
      // list.
      const errors = Introspect.readErrors(source)
      errors.push(
        ...(await Introspect.readDependencies(source, {
          file: join(MIDDLEWARES, entry),
        })),
      )

      found.set(name, errors)
    }

    return found
  }

  static renderHelperImports(body: string): string {
    const lines: string[] = []

    for (const helper of HELPERS) {
      if (!body.includes(`${helper.name}.`)) continue
      lines.push(`import { ${helper.name} } from '${helper.specifier}';`)
    }

    return lines.join('\n')
  }

  /**
   * The error components the routes cite (`openapi.md` #erros-do-use-case),
   * one per status + `code` set pair, in name order. The kernel registers
   * each one with `addSchema`, and `@fastify/swagger` publishes them in
   * `components.schemas`.
   */
  static renderErrorSchemas(body: string): string {
    const found = new Map<string, string>()
    for (const match of body.matchAll(
      /buildErrorResponse\(\s*(\d+),\s*(\[[^\]]*\])/g,
    )) {
      const status = Number(match[1])
      const parsed: unknown = JSON.parse(match[2] ?? '[]')
      if (!Array.isArray(parsed)) continue
      const codes = parsed.filter(
        (code): code is string => typeof code === 'string',
      )
      const key = OpenApiResponse.errorSchemaId(status, codes)
      if (!found.has(key)) {
        found.set(
          key,
          `OpenApiResponse.errorSchema(${status}, ${JSON.stringify([...new Set(codes)].sort())})`,
        )
      }
    }

    const entries = [...found.keys()]
      .sort()
      .map((key) => `  ${found.get(key)},`)
    return [
      'export const ERROR_SCHEMAS: ReadonlyArray<SchemaObject> = [',
      ...entries,
      '];',
    ].join('\n')
  }

  static async build(): Promise<{
    source: string
    warnings: string[]
    routes: number
  }> {
    const context: EmitContext = {
      middlewareErrors: await Generate.readMiddlewareErrors(),
      warnings: [],
    }

    const routes: RouteIntrospection[] = []

    for (const root of [FEATURES, EXTENSIONS]) {
      for (const controller of await Generate.findControllers(root)) {
        routes.push(
          ...(await Introspect.introspectController(controller, ROOT, root)),
        )
      }
    }

    for (const route of routes) context.warnings.push(...route.warnings)

    const schemas = new ValidatorSchemas()
    for (const route of routes) {
      for (const validator of [
        route.params,
        route.query,
        route.body ?? route.declaredBody,
      ]) {
        if (validator) await schemas.load(validator)
      }
    }

    const entries = new Map<string, string>()

    for (const route of routes) {
      const key = Emit.routeKey(route)

      if (entries.has(key)) {
        context.warnings.push(
          `${key}: declarada duas vezes. O Fastify recusaria o boot; ` +
            'a segunda foi ignorada aqui.',
        )
        continue
      }

      entries.set(
        key,
        Emit.emitOperation(route, context, (validator) =>
          schemas.render(validator),
        ),
      )
    }

    // Alphabetical order: a new route shows up in the diff as an addition in the right place,
    // instead of shifting everything after it.
    const body = [...entries.keys()]
      .sort()
      .map((key) => `  ${JSON.stringify(key)}: ${entries.get(key)},`)
      .join('\n\n')

    const errors = Generate.renderErrorSchemas(body)

    const source = [
      HEADER,
      // External packages first, then the project aliases (`import-x/order`).
      schemas.renderImports(),
      "import type { FastifySchema } from 'fastify';",
      '',
      Generate.renderHelperImports(body + errors),
      "import type { SchemaObject } from '#core/openapi/types';",
      '',
      'export const SCHEMAS: Record<string, FastifySchema> = {',
      body,
      '};',
      '',
      errors,
      '',
    ].join('\n')

    const options = await prettier.resolveConfig(OUTPUT)
    const formatted = await prettier.format(source, {
      ...options,
      parser: 'typescript',
    })

    return {
      source: formatted,
      warnings: context.warnings,
      routes: routes.length,
    }
  }

  /**
   * Starts the kernel and asks `@fastify/swagger` for the document it publishes.
   *
   * The import is **dynamic** on purpose: `start/kernel.ts` registers the
   * controllers in the module body itself, and a static import would run before
   * this command writes `schema.generated.ts` — the document would come from the
   * previous version of the registry.
   */
  static async buildDocument(): Promise<string> {
    const { kernel } = await import('#start/kernel')

    // The kernel opens the client and closes it on `close()`.
    await kernel.ready()

    const document = { ...kernel.swagger(), servers: PORTABLE_SERVERS }

    return `${JSON.stringify(document, null, 2)}\n`
  }

  static async compare(
    file: string,
    expected: string,
    label: string,
  ): Promise<boolean> {
    let current: string

    try {
      current = await readFile(file, 'utf-8')
    } catch {
      writeErr(`${label} nao existe. Rode \`pnpm openapi:generate\`.`)
      return false
    }

    if (current === expected) {
      writeOut(`${label} esta atualizado.`)
      return true
    }

    writeErr(
      `${label} esta desatualizado. Rode \`pnpm openapi:generate\` e ` +
        'commite o resultado.',
    )
    return false
  }

  // ---------------------------------------------------------------------------
  // Comando
  // ---------------------------------------------------------------------------
  static async main(): Promise<void> {
    const flags = new Set(process.argv.slice(2))
    const { source, warnings, routes } = await Generate.build()

    for (const warning of warnings) writeErr(`aviso: ${warning}`)
    writeOut(`${routes} rotas lidas, ${warnings.length} aviso(s).`)

    if (flags.has('--strict') && warnings.length > 0) {
      writeErr(`${warnings.length} aviso(s) com --strict. Nada foi escrito.`)
      process.exit(1)
    }

    if (flags.has('--check')) {
      // The order matters: the document is built from the `schema.generated.ts`
      // **on disk**, so checking the registry first makes the message point to
      // the cause instead of the symptom.
      const registry = await Generate.compare(
        OUTPUT,
        source,
        'schema.generated.ts',
      )
      const published = await Generate.compare(
        DOCUMENT,
        await Generate.buildDocument(),
        'openapi.json',
      )

      if (!registry || !published) process.exit(1)
      return
    }

    await writeFile(OUTPUT, source, 'utf-8')
    writeOut(`schema.generated.ts escrito com ${routes} rotas.`)

    const document = await Generate.buildDocument()
    await writeFile(DOCUMENT, document, 'utf-8')
    writeOut(`openapi.json escrito (${document.split('\n').length} linhas).`)
  }
}

// ---------------------------------------------------------------------------
// Input schemas
// ---------------------------------------------------------------------------

/**
 * The input schema of each validator. A validated part goes into the generated file as
 * a reference to the Zod schema of `shared/` (`body: X`, `params: X.shape.params`):
 * the kernel validates the request by it (`backend-fastify.md` §2) and
 * `@fastify/swagger` publishes it through `RouteSchema.swaggerTransform`. A body the
 * route only declares in `docs` (an upload) is not validated, so it goes in as the
 * JSON Schema literal.
 */
class ValidatorSchemas {
  private readonly literals = new Map<string, string>()

  /** The validators the generated file imports, by specifier. */
  readonly imports = new Map<string, Set<string>>()

  private keyOf(validator: ValidatorReference): string {
    return `${validator.specifier}#${validator.name}#${validator.part ?? ''}`
  }

  async load(validator: ValidatorReference): Promise<void> {
    const key = this.keyOf(validator)
    if (this.literals.has(key)) return

    const module: unknown = await import(validator.specifier)
    let exported: unknown = undefined
    if (typeof module === 'object' && module !== null) {
      exported = Reflect.get(module, validator.name)
    }

    if (!ZodRouteSchema.isDocumented(exported)) {
      throw new Error(
        `${validator.specifier}: \`${validator.name}\` nao e um validator Zod`,
      )
    }

    if (validator.documentationOnly) {
      this.literals.set(
        key,
        JSON.stringify(ZodRouteSchema.toRouteSchema(exported)),
      )
      return
    }

    if (validator.part && !(exported instanceof z.ZodObject)) {
      throw new Error(
        `${validator.specifier}: \`${validator.name}\` valida varias partes e precisa ser z.object({ ${validator.part}, ... })`,
      )
    }
    if (
      validator.part &&
      exported instanceof z.ZodObject &&
      !(validator.part in exported.shape)
    ) {
      throw new Error(
        `${validator.specifier}: \`${validator.name}\` nao tem a parte \`${validator.part}\``,
      )
    }

    const names = this.imports.get(validator.specifier) ?? new Set<string>()
    names.add(validator.name)
    this.imports.set(validator.specifier, names)

    let reference = validator.name
    if (validator.part) reference = `${validator.name}.shape.${validator.part}`
    this.literals.set(key, reference)
  }

  render(validator: ValidatorReference): string {
    const found = this.literals.get(this.keyOf(validator))
    if (found === undefined) {
      throw new Error(`${this.keyOf(validator)}: schema nao carregado`)
    }
    return found
  }

  /** The import lines of the validators the routes reference. */
  renderImports(): string {
    return [...this.imports.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(
        ([specifier, names]) =>
          `import { ${[...names].sort().join(', ')} } from '${specifier}';`,
      )
      .join('\n')
  }
}

// ---------------------------------------------------------------------------
// Documento
// ---------------------------------------------------------------------------

const HEADER = `/**
 * GERADO POR \`pnpm openapi:generate\`. NAO EDITE A MAO.
 *
 * Cada entrada e o \`schema\` de uma rota, o mesmo objeto que o Fastify usa
 * para validar a entrada, serializar a saida e alimentar o \`@fastify/swagger\`.
 * A entrada e o validator Zod de \`@lowcodejs/shared\` que o handler declara no
 * tipo do \`request\` (\`ValidatedBody<typeof X>\`, \`ValidatedParts<typeof X, ...>\`),
 * validado no kernel pelo \`fastify-type-provider-zod\` (\`RouteSchema\`). O resto
 * e derivado do codigo que roda em producao: o caminho e o metodo vem dos
 * decorators, a seguranca e os erros de infraestrutura vem da cadeia
 * \`onRequest\`, o status vem do \`response.status(N)\` e os erros de dominio vem
 * do use-case que o handler chama.
 *
 * O que **nao** e derivado e a prosa: ela mora em \`export const docs\` no
 * proprio controller. Para mudar qualquer coisa neste arquivo, mude o codigo
 * e rode o gerador de novo.
 */`

/**
 * The helper classes the generated body may call, per module. The import comes out only
 * when the body actually calls one: an unused name would be refused by the tsconfig's
 * `noUnusedLocals` in the generated file.
 */
const HELPERS: ReadonlyArray<{
  readonly specifier: string
  readonly name: string
}> = [{ specifier: '#core/openapi/response', name: 'OpenApiResponse' }]

// ---------------------------------------------------------------------------
// The published document
// ---------------------------------------------------------------------------

/**
 * The document's `servers` comes from `Env.APP_SERVER_URL`, which changes from machine
 * to machine. Writing the concrete value would make `--check` flag a divergence
 * just because the `.env` of whoever generated it is different. The server variable is the way
 * OpenAPI itself gives for this, and keeps the artifact reproducible.
 *
 * The `/openapi.json` served at runtime keeps the real URL: it is built in
 * memory by `kernel.swagger()` and does not go through here.
 */
const PORTABLE_SERVERS = [
  {
    url: '{APP_SERVER_URL}',
    description: 'Base URL',
    variables: { APP_SERVER_URL: { default: 'http://localhost:3000' } },
  },
]

// Only as the entry point: the unit spec imports the class without running it.
if (import.meta.main) {
  await Generate.main()

  // The kernel leaves Mongo and Redis open; without this the process does not end.
  process.exit(0)
}
