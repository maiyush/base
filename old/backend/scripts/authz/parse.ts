/**
 * The `authz:check` parser: reads a controller's text and returns, per route, the
 * guard chain its `onRequest` declares.
 *
 * It lives outside `scripts/authz-check.ts` to have a spec (`scripts/authz/authz-check.unit.spec.ts`):
 * the script runs `main()` on import, and an error here fails nothing -- it makes the
 * route look less guarded (or more) than it is, silently.
 *
 * Everything here is a pure function over text; reading files and comparing with the baseline
 * stays in the script.
 */

export type RouteGuards = Record<string, string[]>

/** Constant name -> the text it holds (the array body or the call). */
export type GuardConsts = Record<string, string>

/** Route decorator blocks: from `@GET({` up to its `SCHEMAS['...']`. */
const ROUTE_BLOCK =
  /@(GET|POST|PUT|PATCH|DELETE)\(\{([\s\S]*?)SCHEMAS\[\s*'([^']+)'\s*\]/g

/** Opening of a route decorator, the unit the map must cover. */
const ROUTE_DECORATOR = /@(?:GET|POST|PUT|PATCH|DELETE)\(\{/g

/** `const X = [...]` (with or without `export`/type annotation). */
// The end is the `]` that closes the line, with or without `;` (Prettier with `semi: false`,
// `tooling.md` §5).
const ARRAY_CONST =
  /(?:export\s+)?const\s+(\w+)\s*(?::[^=]+)?=\s*\[([\s\S]*?)\]\s*;?[ \t]*$/gm

/**
 * `const X = SomeMiddleware(...)` (or `SomeMiddleware.hook(...)`, the
 * `@Service()` + `hook()` form of `backend-fastify.md` §1): the scalar guard, like
 * `EXTENSION_GUARD`.
 */
const SCALAR_CONST =
  /(?:export\s+)?const\s+(\w+)\s*(?::[^=]+)?=\s*(\w+Middleware(?:\.hook)?\([\s\S]*?\))\s*;?[ \t]*$/gm

/** `  policy: { ... },` in the `LIMITER` object of `start/limiter.ts` (one level). */
const LIMITER_POLICY = /^ {2}(\w+): \{([\s\S]*?)^ {2}\},?[ \t]*$/gm

/** `const MINUTE = 60`, `const QUARTER_HOUR = 15 * MINUTE`. */
const NUMERIC_CONST = /^const\s+(\w+)\s*=\s*([\w \t*]+?)[ \t]*;?[ \t]*$/gm

export class Parse {
  /**
   * Strips line and block comments, keeping what is between quotes.
   *
   * A `// reason` inside the options object -- `TableAccessMiddleware({ // ...`
   * -- separated the `{` from `requiredPermission` and the route left the map as only
   * authenticated. Every regex here assumes text without comments.
   *
   * It is only applied to the decorator block and to the constants' body, never to the
   * whole file: there there are literal regexes (`/\/+$/`), which a quote scanner cannot
   * read.
   */
  static stripComments(source: string): string {
    let output = ''
    let quote = ''
    let index = 0

    while (index < source.length) {
      const char = source[index]
      const next = source[index + 1]

      if (quote) {
        output += char
        if (char === '\\' && next !== undefined) {
          output += next
          index += 2
          continue
        }
        if (char === quote) quote = ''
        index += 1
        continue
      }

      if (char === '/' && next === '/') {
        const end = source.indexOf('\n', index)
        if (end === -1) break
        index = end
        continue
      }

      if (char === '/' && next === '*') {
        const end = source.indexOf('*/', index + 2)
        if (end === -1) break
        index = end + 2
        continue
      }

      if (char === "'" || char === '"' || char === '`') quote = char
      output += char
      index += 1
    }

    return output
  }

  /**
   * Guard constants declared outside the decorator.
   *
   * Two forms: the array chain (`const GUARDS = [...]`,
   * `export const installationImportGuards = [...]`) and the scalar guard
   * (`const EXTENSION_GUARD = ExtensionActiveMiddleware({...})`), which the
   * extension controllers put as an `onRequest` item. The criterion is the
   * content, not the name.
   */
  static collectGuardConsts(text: string): GuardConsts {
    const consts: GuardConsts = {}

    for (const [, name, raw] of text.matchAll(ARRAY_CONST)) {
      if (name === undefined || raw === undefined) continue
      const body = Parse.stripComments(raw)
      if (!body.includes('Middleware') && !body.includes('GUARD')) continue
      consts[name] = body
    }

    for (const [, name, raw] of text.matchAll(SCALAR_CONST)) {
      if (name === undefined || raw === undefined) continue
      consts[name] = Parse.stripComments(raw)
    }

    return consts
  }

  /**
   * Appends to the block the body of each constant it cites -- as an item
   * (`[A, EXTENSION_GUARD]`), as a spread (`[...GUARDS, B]`) or as the whole
   * value (`onRequest: GUARDS`). Repeats until it stabilizes, because a constant cites
   * a constant (`PUBLISH_GUARDS = [EXTENSION_GUARD]`).
   */
  static expandConsts(block: string, consts: GuardConsts): string {
    let expanded = block
    const used = new Set<string>()
    let changed = true

    while (changed) {
      changed = false
      for (const [name, body] of Object.entries(consts)) {
        if (used.has(name)) continue
        // A loose or spread name; `E_X.NAME` (property access) does not count.
        if (!new RegExp(`(?:^|[^\\w$.]|\\.\\.\\.)${name}\\b`).test(expanded))
          continue
        used.add(name)
        expanded += `\n${body}`
        changed = true
      }
    }

    return expanded
  }

  /**
   * Guards declared in the block, in the order they appear.
   *
   * The argument goes into the name when it **is** the authorization: the
   * `PermissionMiddleware` capability, the `RoleMiddleware` roles, and the `optional` of
   * `AuthenticationMiddleware` (which separates "requires a session" from "accepts a visitor").
   * Without that, swapping `MANAGE_USERS` for `MANAGE_MENU` would go unnoticed.
   */
  static guardsOf(block: string): string[] {
    const guards: string[] = []

    // The public mark (`config: PUBLIC_ROUTE`, `#core/controllers`) is the only
    // way for a route to waive the session: it goes into the baseline as a guard, and
    // removing or adding it shows up in the diff.
    if (block.includes('PUBLIC_ROUTE')) guards.push('Public')

    const auth =
      /AuthenticationMiddleware(?:\.hook)?\(\s*\{?\s*optional:\s*(true|false)/.exec(
        block,
      )
    if (auth) guards.push(`Authentication(optional:${auth[1]})`)
    else if (block.includes('AuthenticationMiddleware')) {
      guards.push('Authentication(optional:false)')
    }

    for (const match of block.matchAll(
      /PermissionMiddleware(?:\.hook)?\(\s*AREA_CAPABILITY\.(\w+)/g,
    )) {
      guards.push(`Permission(${match[1]})`)
    }

    for (const [, list] of block.matchAll(
      /RoleMiddleware(?:\.hook)?\(\s*\[([^\]]*)\]/g,
    )) {
      if (list === undefined) continue
      const roles = list
        .split(',')
        .map((role) => role.trim().replace(/^ROLE\./, ''))
        .filter(Boolean)
        .join('|')
      guards.push(`Role(${roles})`)
    }

    // Another key before `requiredPermission` in the same object cannot take the
    // guard out of the map: the `[^)]*?` stops at the end of the call.
    for (const match of block.matchAll(
      /TableAccessMiddleware(?:\.hook)?\(\s*\{[^)]*?requiredPermission:\s*TABLE_PERMISSION\.(\w+)(?:[^)]*?andPermission:\s*TABLE_PERMISSION\.(\w+))?/g,
    )) {
      // `andPermission` (AND, not OR) goes in as `A&B`: loosening the AND
      // must show up in the baseline diff.
      if (match[2]) guards.push(`TableAccess(${match[1]}&${match[2]})`)
      else guards.push(`TableAccess(${match[1]})`)
    }

    // The quota goes into the chain with the **rule name**: on an anonymous route it is the
    // only thing between the attacker and the next attempt, and loosening it must
    // show up in the baseline diff like any other guard. What the named policy
    // allows (requests, window, penalize, failClosed) comes in later, in
    // `withLimiterPolicies`.
    for (const match of block.matchAll(
      /RateLimitMiddleware(?:\.hook)?\(\s*\{[^}]*?name:\s*'([^']+)'/g,
    )) {
      guards.push(`RateLimit(${match[1]})`)
    }
    // The named policy of `start/limiter.ts` goes in by the `LIMITER` key name:
    // swapping a route's policy shows up in the baseline diff.
    for (const match of block.matchAll(
      /RateLimitMiddleware(?:\.hook)?\(\s*LIMITER\.(\w+)\s*\)/g,
    )) {
      guards.push(`RateLimit(${match[1]})`)
    }

    // The bootstrap secret is the only guard of `POST /setup/step/admin` in the
    // window where it is still anonymous.
    if (block.includes('SetupBootstrapMiddleware'))
      guards.push('SetupBootstrap')

    if (block.includes('WorkspaceTargetMiddleware'))
      guards.push('WorkspaceTarget')
    // An agent credential (Bearer) instead of the cookie: it is another entry door,
    // and swapping one for the other must show up in the baseline.
    if (block.includes('AiAccessMiddleware')) guards.push('AiAccess')
    if (block.includes('ExtensionActiveMiddleware'))
      guards.push('ExtensionActive')

    return guards
  }

  /**
   * Route -> guards map of a controller.
   *
   * `shared` is the text of the files the controller imports ready-made chains from
   * (the slice's `_shared.middleware.ts`).
   */
  static routeGuardsOf(
    source: string,
    shared: ReadonlyArray<string> = [],
  ): RouteGuards {
    const consts: GuardConsts = {}
    for (const text of [source, ...shared]) {
      Object.assign(consts, Parse.collectGuardConsts(text))
    }

    // A decorator without `SCHEMAS[...]` merges its block with the next one's (the
    // guard goes to the wrong route) or, at the end of the file, vanishes. The
    // `assertCoverage` only checks schema -> map; this is the
    // decorator -> map direction.
    const decorators = source.match(ROUTE_DECORATOR)?.length ?? 0
    const blocks = [...source.matchAll(ROUTE_BLOCK)]
    const fused = blocks.some(
      ([, , raw]) => (raw ?? '').search(ROUTE_DECORATOR) !== -1,
    )
    if (fused || blocks.length !== decorators) {
      throw new Error(
        `${decorators} decorator(es) de rota e ${blocks.length} bloco(s) com chave: ` +
          'rota sem `SCHEMAS[...]` no decorator fica fora do authz:check.',
      )
    }

    const map: RouteGuards = {}
    for (const [, , raw, route] of blocks) {
      if (raw === undefined || route === undefined) continue
      map[route] = Parse.guardsOf(
        Parse.expandConsts(Parse.stripComments(raw), consts),
      )
    }

    return map
  }

  /**
   * Product of `15 * MINUTE` with the constants already read. An unknown factor
   * returns the text as is: it stays in the baseline, only without the computation done.
   */
  static resolveNumber(
    expression: string,
    numbers: Readonly<Record<string, number>>,
  ): string {
    let product = 1
    for (const factor of expression.split('*').map((part) => part.trim())) {
      let value = numbers[factor]
      if (/^\d+$/.test(factor)) value = Number(factor)
      if (value === undefined) return expression.trim()
      product *= value
    }
    return String(product)
  }

  /**
   * Policy -> what it allows, read from the text of `start/limiter.ts`.
   *
   * The baseline kept only the policy name; loosening `requests`,
   * `windowSeconds`, `penalize` or `failClosed` changed nothing in its diff.
   * Read as text, not through import: importing `start/limiter.ts` drags in the
   * env reader, and the check runs without `.env`.
   */
  static limiterPolicies(text: string): Record<string, string> {
    const numbers: Record<string, number> = {}
    for (const [, name, expression] of text.matchAll(NUMERIC_CONST)) {
      if (name === undefined || expression === undefined) continue
      const value = Number(Parse.resolveNumber(expression, numbers))
      if (Number.isFinite(value)) numbers[name] = value
    }

    const policies: Record<string, string> = {}
    for (const [, policy, raw] of text.matchAll(LIMITER_POLICY)) {
      if (policy === undefined || raw === undefined) continue
      const body = Parse.stripComments(raw)
      const field = (key: string): string =>
        new RegExp(`\\b${key}:\\s*([^,\\n]+)`).exec(body)?.[1]?.trim() ?? '?'

      const parts = [
        `${Parse.resolveNumber(field('requests'), numbers)}/${Parse.resolveNumber(field('windowSeconds'), numbers)}s`,
        `key=${field('key').replace(/^RateLimitKey\./, '')}`,
      ]
      if (field('penalize') === 'true') parts.push('penalize')
      if (/\bskip:/.test(body)) parts.push('skip')
      let failure = 'failOpen'
      if (field('failClosed') === 'true') failure = 'failClosed'
      parts.push(failure)

      policies[policy] = parts.join(', ')
    }

    return policies
  }

  /** Swaps `RateLimit(<policy>)` for the whole policy; the rest stays the same. */
  static withLimiterPolicies(
    map: Readonly<RouteGuards>,
    policies: Readonly<Record<string, string>>,
  ): RouteGuards {
    return Object.fromEntries(
      Object.entries(map).map(([route, guards]) => [
        route,
        guards.map((guard) =>
          guard.replace(/^RateLimit\((\w+)\)$/, (whole, name: string) => {
            const policy = policies[name]
            if (policy === undefined) return whole
            return `RateLimit(${name}: ${policy})`
          }),
        ),
      ]),
    )
  }
}
