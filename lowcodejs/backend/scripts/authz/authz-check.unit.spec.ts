import { describe, expect, it } from 'vitest'

import { Parse } from '#scripts/authz/parse'

/**
 * The `authz:check` parser (`scripts/authz/parse.ts`).
 *
 * Its error is silent: the route leaves the map with fewer guards than it has, the
 * baseline is rewritten that way and, from then on, really loosening the guard
 * changes nothing in the diff. Two cases already happened:
 *
 * - a `// comment` inside the `TableAccessMiddleware({ ... })` object
 *   made the route be read as only authenticated;
 * - the scalar guard `const EXTENSION_GUARD = ExtensionActiveMiddleware(...)`,
 *   put as an item of `onRequest`, was not resolved -- twenty extension
 *   routes came out without `ExtensionActive`, and the public catalog as ANONIMA.
 */

function controller(onRequest: string, before = ''): string {
  return `${before}
@Controller({ route: 'x' })
export default class {
  @GET({
    url: '/',
    options: {
      onRequest: ${onRequest},
      schema: SCHEMAS['GET /x'],
    },
  })
  async handle(): Promise<void> {}
}
`
}

describe('authz-check: guard parser', () => {
  it('reads andPermission as TableAccess(A&B)', () => {
    const source = controller(`[
        AuthenticationMiddleware({ optional: false }),
        TableAccessMiddleware({
          requiredPermission: TABLE_PERMISSION.EXPORT_ROW_CSV,
          andPermission: TABLE_PERMISSION.VIEW_ROW,
        }),
      ]`)

    expect(Parse.routeGuardsOf(source)).toEqual({
      'GET /x': [
        'Authentication(optional:false)',
        'TableAccess(EXPORT_ROW_CSV&VIEW_ROW)',
      ],
    })
  })

  it('reads TableAccess with a line comment inside the options object', () => {
    const source = controller(`[
        AuthenticationMiddleware({ optional: false }),
        TableAccessMiddleware({
          // a permissao e de linha: a tela so mostra o botao para quem edita
          requiredPermission: TABLE_PERMISSION.UPDATE_ROW,
        }),
      ]`)

    expect(Parse.routeGuardsOf(source)).toEqual({
      'GET /x': ['Authentication(optional:false)', 'TableAccess(UPDATE_ROW)'],
    })
  })

  it('reads TableAccess with a block comment and another key before the permission', () => {
    const source = controller(`[
        AuthenticationMiddleware({ optional: true }),
        TableAccessMiddleware({
          /* visitante entra em tabela publica */
          allowPublic: true,
          requiredPermission: TABLE_PERMISSION.VIEW_ROW,
        }),
      ]`)

    expect(Parse.routeGuardsOf(source)['GET /x']).toEqual([
      'Authentication(optional:true)',
      'TableAccess(VIEW_ROW)',
    ])
  })

  it('reads the hook() form of a middleware like the old adapter call', () => {
    const source = controller(`[
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_WORKSPACE),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.VIEW_ROW,
        }),
        RateLimitMiddleware.hook(LIMITER.mcp),
        WorkspaceTargetMiddleware.hook(),
      ]`)

    expect(Parse.routeGuardsOf(source)['GET /x']).toEqual([
      'Authentication(optional:false)',
      'Permission(MANAGE_WORKSPACE)',
      'Role(MASTER)',
      'TableAccess(VIEW_ROW)',
      'RateLimit(mcp)',
      'WorkspaceTarget',
    ])
  })

  it('resolves the scalar EXTENSION_GUARD guard used as an onRequest item', () => {
    const source = controller(
      `[
        AuthenticationMiddleware({ optional: false }),
        EXTENSION_GUARD,
      ]`,
      `const EXTENSION_GUARD = ExtensionActiveMiddleware({
  pkg: 'forms',
  type: EXTENSION_TYPE.PLUGIN,
  extensionId: 'cascade-dropdown',
});`,
    )

    expect(Parse.routeGuardsOf(source)['GET /x']).toEqual([
      'Authentication(optional:false)',
      'ExtensionActive',
    ])
  })

  it('resolves the constants without a semicolon (Prettier with semi: false)', () => {
    const source = controller(
      'GUARDS',
      `const EXTENSION_GUARD = ExtensionActiveMiddleware({
  pkg: 'apps',
  extensionId: 'passwords',
})

const GUARDS = [
  AuthenticationMiddleware({ optional: false }),
  PermissionMiddleware(AREA_CAPABILITY.USE_PASSWORD_VAULT),
  EXTENSION_GUARD,
]`,
    )

    expect(Parse.routeGuardsOf(source)['GET /x']).toEqual([
      'Authentication(optional:false)',
      'Permission(USE_PASSWORD_VAULT)',
      'ExtensionActive',
    ])
  })

  it('resolves a constant that cites a constant (PUBLISH_GUARDS = [EXTENSION_GUARD])', () => {
    const source = controller(
      'PUBLISH_GUARDS',
      `const EXTENSION_GUARD = ExtensionActiveMiddleware({ extensionId: 'repository' });
const PUBLISH_GUARDS = [EXTENSION_GUARD];`,
    )

    expect(Parse.routeGuardsOf(source)['GET /x']).toEqual(['ExtensionActive'])
  })

  it('resolves an array chain coming from _shared.middleware.ts, through spread', () => {
    const source = controller('[...toolGuards, EXTENSION_GUARD]')
    const shared = `export const toolGuards = [
  AuthenticationMiddleware({ optional: false }),
  PermissionMiddleware(AREA_CAPABILITY.USE_TABLE_IMPORT_EXPORT),
];
export const EXTENSION_GUARD = ExtensionActiveMiddleware({ extensionId: 'x' });`

    expect(Parse.routeGuardsOf(source, [shared])['GET /x']).toEqual([
      'Authentication(optional:false)',
      'Permission(USE_TABLE_IMPORT_EXPORT)',
      'ExtensionActive',
    ])
  })

  it('reads the quota through the named policy of start/limiter.ts (LIMITER.<policy>)', () => {
    // The quota guards moved to named policies; without this the anonymous upload
    // route came out as ANONIMA and the export lost its quota in the map.
    const source = controller(`[
        AuthenticationMiddleware({ optional: false }),
        RateLimitMiddleware(LIMITER.export),
      ]`)

    expect(Parse.routeGuardsOf(source)).toEqual({
      'GET /x': ['Authentication(optional:false)', 'RateLimit(export)'],
    })
  })

  it('reads the PUBLIC_ROUTE mark as the Public guard', () => {
    const source = `
@Controller({ route: 'x' })
export default class {
  @POST({
    url: '/',
    options: {
      config: PUBLIC_ROUTE,
      onRequest: [RateLimitMiddleware(LIMITER.signUp)],
      schema: SCHEMAS['POST /x'],
    },
  })
  async handle(): Promise<void> {}
}`

    expect(Parse.routeGuardsOf(source)).toEqual({
      'POST /x': ['Public', 'RateLimit(signUp)'],
    })
  })

  it('a commented-out guard does not count', () => {
    const source = controller(`[
        AuthenticationMiddleware({ optional: false }),
        // PermissionMiddleware(AREA_CAPABILITY.MANAGE_USERS),
      ]`)

    expect(Parse.routeGuardsOf(source)['GET /x']).toEqual([
      'Authentication(optional:false)',
    ])
  })

  // A decorator without `SCHEMAS[...]` merged its block with the next one: the guard of the
  // first route went to the second, and the first vanished from the map without warning -- the
  // `assertCoverage` only checks schema -> map.
  it('refuses a route decorator without SCHEMAS instead of merging it with the next one', () => {
    const source = `
@Controller({ route: 'x' })
export default class {
  @GET({
    url: '/a',
    options: { onRequest: [AuthenticationMiddleware({ optional: true })] },
  })
  async a(): Promise<void> {}

  @POST({
    url: '/b',
    options: {
      onRequest: [AuthenticationMiddleware({ optional: false })],
      schema: SCHEMAS['POST /x/b'],
    },
  })
  async b(): Promise<void> {}
}`

    expect(() => Parse.routeGuardsOf(source)).toThrow(/sem `SCHEMAS/)
  })

  it('refuses the last decorator of the file without SCHEMAS', () => {
    const source = `${controller('[AuthenticationMiddleware({ optional: false })]')}
  @DELETE({ url: '/z', options: { onRequest: [] } })`

    expect(() => Parse.routeGuardsOf(source)).toThrow(/sem `SCHEMAS/)
  })
})

describe('authz-check: quota policies (start/limiter.ts)', () => {
  // Only the policy name in the baseline let the quota be loosened without a diff: changing
  // `requests: 5` to `requests: 5000` in `start/limiter.ts` went by silently.
  const limiter = `const MINUTE = 60
const QUARTER_HOUR = 15 * MINUTE

export const LIMITER = {
  /** Login por conta. */
  signInAccount: {
    name: 'sign-in-account',
    requests: 5,
    windowSeconds: QUARTER_HOUR,
    key: RateLimitKey.email,
    penalize: true,
    failClosed: true,
  },
  setupStatus: {
    name: 'setup-status',
    requests: 60,
    windowSeconds: MINUTE,
    key: RateLimitKey.ip,
    skip: (request) => typeof request.headers[SETUP_SECRET_HEADER] !== 'string',
    failClosed: false,
  },
} as const satisfies Record<string, RateLimitGuard>
`

  it('reads requests, window, key, penalize, failClosed and skip of each policy', () => {
    expect(Parse.limiterPolicies(limiter)).toEqual({
      signInAccount: '5/900s, key=email, penalize, failClosed',
      setupStatus: '60/60s, key=ip, skip, failOpen',
    })
  })

  it('swaps RateLimit(<policy>) for the whole policy, and leaves the rest', () => {
    const map = {
      'POST /sign-in': ['Public', 'RateLimit(signInAccount)', 'RateLimit(x)'],
    }

    expect(
      Parse.withLimiterPolicies(map, Parse.limiterPolicies(limiter)),
    ).toEqual({
      'POST /sign-in': [
        'Public',
        'RateLimit(signInAccount: 5/900s, key=email, penalize, failClosed)',
        'RateLimit(x)',
      ],
    })
  })
})

describe('authz-check: stripComments', () => {
  it('keeps // and /* inside a string', () => {
    expect(Parse.stripComments(`url: 'http://x/*y' // fim`)).toBe(
      `url: 'http://x/*y' `,
    )
  })
})
