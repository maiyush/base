/**
 * Check of the per-route authorization contract.
 *
 * Each controller declares the guard chain in the decorator's `onRequest`, and the
 * `schema: SCHEMAS['<METHOD> <path>']` of the same block gives the route's canonical
 * key. This script reads both, builds the route -> guards map, and compares it with the
 * versioned baseline in `app/core/openapi/authz-baseline.json`.
 *
 * It exists because this failure is silent and has already happened: commit `7170524c`
 * fixed **six** tool routes that had only a session — `clone-table`,
 * the three of `generate-test-data`, `export-table` and `import-table`. One of them
 * read every row of any table; another installed a script executed on the
 * server from uploaded JSON. Nothing in the repository prevented that from
 * getting in, and nothing would prevent it from coming back.
 *
 * With the baseline, loosening a route's authorization is no longer invisible:
 * it becomes a diff someone has to approve.
 *
 * The parser (controller text -> guards per route) lives in `authz/parse.ts`,
 * with a spec in `scripts/authz/authz-check.unit.spec.ts`.
 *
 *   pnpm authz:check              # fails when the map diverges from the baseline
 *   pnpm authz:check --write   # rewrites the baseline (review the diff!)
 */
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import type { RouteGuards } from './authz/parse'
import { Parse } from './authz/parse'
import { FindFiles } from './lib/find-files'

// A CLI script writes to the terminal streams, never `console` (tooling.md §4.1).
function writeOut(text: string): void {
  process.stdout.write(`${text}\n`)
}

function writeErr(text: string): void {
  process.stderr.write(`${text}\n`)
}

const BASELINE = join(process.cwd(), 'app/core/openapi/authz-baseline.json')
const LIMITER_FILE = join(process.cwd(), 'start/limiter.ts')

class AuthzCheck {
  static async collectControllers(): Promise<string[]> {
    const files: string[] = []

    for (const root of ['app/features', 'app/extensions']) {
      files.push(
        ...(await FindFiles.findFiles(
          join(process.cwd(), root),
          (name) => name.endsWith('.controller.ts') && !name.includes('.spec.'),
        )),
      )
    }

    return files
  }

  /**
   * Every `_shared.middleware.ts` from the controller's folder up to (not
   * including) `app/features` or `app/extensions`, nearest first.
   */
  static sharedGuardFiles(controller: string): string[] {
    const found: string[] = []
    let folder = dirname(controller)
    while (
      !folder.endsWith('/app/features') &&
      !folder.endsWith('/app/extensions') &&
      folder !== dirname(folder)
    ) {
      const candidate = join(folder, '_shared.middleware.ts')
      if (existsSync(candidate)) found.push(candidate)
      folder = dirname(folder)
    }
    return found
  }

  static async buildMap(): Promise<RouteGuards> {
    const map: RouteGuards = {}

    for (const file of await AuthzCheck.collectControllers()) {
      const source = await readFile(file, 'utf-8')

      // The `_shared.middleware.ts` of the slice and of each folder above it up to the root:
      // the extension in `<recurso>/<acao>/` keeps the chain at its root.
      const shared: string[] = []
      for (const sharedFile of AuthzCheck.sharedGuardFiles(file)) {
        shared.push(await readFile(sharedFile, 'utf-8'))
      }

      try {
        Object.assign(map, Parse.routeGuardsOf(source, shared))
      } catch (error) {
        throw new Error(`${file}: rota fora do mapa`, { cause: error })
      }
    }

    const policies = Parse.limiterPolicies(
      await readFile(LIMITER_FILE, 'utf-8'),
    )

    return Object.fromEntries(
      Object.entries(Parse.withLimiterPolicies(map, policies)).sort(
        ([a], [b]) => a.localeCompare(b),
      ),
    )
  }

  /** Routes that neither require a session (cookie or agent) nor declare themselves public. */
  static withoutSession(map: RouteGuards): string[] {
    const SESSION_GUARDS = [
      'Authentication(optional:false)',
      'AiAccess',
      'Public',
    ]
    return Object.entries(map)
      .filter(([, guards]) => !guards.some((g) => SESSION_GUARDS.includes(g)))
      .map(([route]) => route)
  }

  static describe(guards: ReadonlyArray<string>): string {
    if (guards.length === 0) return 'ANONIMA'
    return guards.join(' + ')
  }

  /**
   * Every route of the generated schema must show up in the parser.
   *
   * A check that silently loses a route is worse than no check: the route vanishes from the
   * baseline and its guard change is no longer seen. It already happened in the
   * first version of this script, with the 13 routes whose key prettier breaks
   * across several lines.
   */
  static async assertCoverage(found: ReadonlyArray<string>): Promise<void> {
    const generated = join(
      process.cwd(),
      'app/core/openapi/schema.generated.ts',
    )
    if (!existsSync(generated)) return

    const source = await readFile(generated, 'utf-8')
    const declared = [...source.matchAll(/^ {2}'([A-Z]+ [^']+)'/gm)].flatMap(
      ([, route]) => route ?? [],
    )

    const seen = new Set(found)
    const missing = declared.filter((route) => !seen.has(route))
    if (missing.length === 0) return

    writeErr(
      `\nO parser nao alcancou ${missing.length} rota(s) que o schema declara:`,
    )
    for (const route of missing) writeErr(`  ✗ ${route}`)
    writeErr(
      '\nCorrija `ROUTE_BLOCK` em `scripts/authz/parse.ts`: rota fora do mapa e ' +
        'rota cuja guarda ninguem confere.',
    )
    process.exit(1)
  }

  /** The written baseline: route -> guard list. Any other shape is a corrupted baseline. */
  static parseBaseline(text: string): RouteGuards {
    const parsed: unknown = JSON.parse(text)
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      throw new Error(`${BASELINE}: esperado um objeto rota -> guardas`)
    }

    const baseline: RouteGuards = {}
    for (const [route, value] of Object.entries(parsed)) {
      if (!Array.isArray(value)) {
        throw new Error(`${BASELINE}: guardas invalidas em "${route}"`)
      }
      const list: ReadonlyArray<unknown> = value
      const guards = list.filter(
        (guard): guard is string => typeof guard === 'string',
      )
      if (guards.length !== list.length) {
        throw new Error(`${BASELINE}: guardas invalidas em "${route}"`)
      }
      baseline[route] = guards
    }
    return baseline
  }

  static async main(): Promise<void> {
    const current = await AuthzCheck.buildMap()
    const routes = Object.keys(current)

    await AuthzCheck.assertCoverage(routes)

    // Deny by default (`backend.md` §4.10): a route that neither requires a session nor
    // declares itself public is the one the `session-required` hook would refuse with 401.
    // Fails before any `--write`: the baseline does not accept it.
    const unguarded = AuthzCheck.withoutSession(current)
    if (unguarded.length > 0) {
      writeErr('\nRota sem sessao e sem `config: PUBLIC_ROUTE`:\n')
      for (const route of unguarded) writeErr(`  ! ${route}`)
      writeErr(
        '\nExija sessao (`AuthenticationMiddleware`) ou marque a rota como ' +
          'publica em `options.config` (`#core/controllers`).',
      )
      process.exit(1)
    }

    if (process.argv.includes('--write')) {
      await writeFile(BASELINE, `${JSON.stringify(current, null, 2)}\n`)
      writeOut(`✓ [authz] baseline regravado com ${routes.length} rota(s).`)
      writeOut('Revise o diff antes de commitar: afrouxar guarda aparece aqui.')
      return
    }

    if (!existsSync(BASELINE)) {
      writeErr(
        'Baseline ausente. Rode `pnpm authz:check --write` e commite o resultado.',
      )
      process.exit(1)
    }

    const baseline = AuthzCheck.parseBaseline(await readFile(BASELINE, 'utf-8'))
    const problems: string[] = []

    for (const [route, guards] of Object.entries(current)) {
      const known = baseline[route]
      if (!known) {
        problems.push(
          `  + rota nova: ${route}\n      ${AuthzCheck.describe(guards)}`,
        )
        continue
      }
      if (known.join('|') !== guards.join('|')) {
        problems.push(
          `  ~ guarda mudou: ${route}\n      antes: ${AuthzCheck.describe(known)}\n      agora: ${AuthzCheck.describe(guards)}`,
        )
      }
    }

    for (const route of Object.keys(baseline)) {
      if (!(route in current)) problems.push(`  - rota sumiu: ${route}`)
    }

    const anonymous = Object.values(current).filter(
      (guards) => guards.length === 0,
    )
    writeOut(
      `✓ [authz] ${routes.length} rota(s) lida(s), ${anonymous.length} sem guarda.`,
    )

    if (problems.length === 0) {
      writeOut('Cadeia de autorizacao identica ao baseline.')
      return
    }

    writeErr('\nA autorizacao de rota mudou:\n')
    for (const problem of problems) writeErr(problem)
    writeErr(
      '\nSe a mudanca e intencional, rode `pnpm authz:check --write` e ' +
        'commite o baseline junto com ela. Se nao e, corrija o controller.',
    )
    process.exit(1)
  }
}

await AuthzCheck.main()
