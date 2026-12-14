import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import supertest from 'supertest'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createIsolatedPair,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { expectErrorEnvelope } from '#tests/error-envelope-fixtures'
import { setExtensionEnabled } from '#tests/extension-seed-fixtures'
import { resetAllRateLimits } from '#tests/rate-limit-fixtures'
import { stores } from '#tests/stores-fixtures'
import { addField, addRow, provisionTable } from '#tests/table-api-fixtures'
import { openRecoverySession } from '#tests/user-seed-fixtures'

/**
 * The API suite's authorization matrix (X-01), through the chain stored in
 * `authz-baseline.json` (`authz:check`): for each route, whoever the chain blocks is
 * blocked (visitor 401; account without capability, role or table access
 * 403, or the uniform 404 of the hidden table) and whoever it lets through is
 * neither blocked nor gets a 5xx with a non-existent id or empty body.
 */
const BASELINE = join(process.cwd(), 'app/core/openapi/authz-baseline.json')
const MISSING = '000000000000000000000000'

function routesOf(): Array<[string, string[]]> {
  const parsed: unknown = JSON.parse(readFileSync(BASELINE, 'utf-8'))
  if (typeof parsed !== 'object' || parsed === null) return []
  return Object.entries(parsed).map(([key, chain]) => {
    let guards: string[] = []
    if (Array.isArray(chain))
      guards = chain.filter((item): item is string => typeof item === 'string')
    return [key, guards]
  })
}

/** Body invalid on purpose where `{}` would be a valid write. */
const BODY: Record<string, object | undefined> = {
  'PUT /setting': { SYSTEM_NAME: '' },
  'PUT /workspaces/{_id}': { name: '' },
  'PATCH /tools/doc-transcription/config': { apiUrl: 'nao-e-url' },
  'PUT /profile': {},
  'PATCH /notifications/read-all': undefined,
}

/** Routes whose allowed actor destroys global state or the session: only the denied pass. */
const SKIP_ALLOWED = [
  /^DELETE \/(users|user-group|menu|tables)\/purge$/,
  /^POST \/authentication\/sign-out$/,
  /^POST \/storage\/migration\/(start|cleanup)$/,
  /^POST \/mcp$/,
]

/** Harmless variant for the allowed actor. */
const SAFE_PATH: Record<string, string> = {
  'DELETE /workspaces/{_id}': `/workspaces/${MISSING}`,
  'PATCH /workspaces/{_id}/archive': `/workspaces/${MISSING}/archive`,
  'PATCH /workspaces/{_id}/default': `/workspaces/${MISSING}/default`,
  'DELETE /tables/{slug}': '/tables/nao-existe-authz',
  'PATCH /tables/{slug}/archive': '/tables/nao-existe-authz/archive',
}

/** Exact status of the allowed actor when the business rule answers 401/403/404. */
const EXPECTED_ALLOWED: Record<string, number> = {
  // The MASTER cookie carries the refresh: the rotation answers 204.
  'POST /authentication/refresh-token': 204,
  'PUT /authentication/recovery/update-password': 403,
  'PUT /storage/uploads/{uploadId}/parts/{partNumber}': 403,
  // The plugin is on, but the table of the probe is not in its scope:
  // 403 EXTENSION_NOT_IN_TABLE_SCOPE, which the OpenAPI documents.
  'POST /plugins/register-ip/{slug}/{rowId}': 403,
}

/** Routes that hide (404) from whoever cannot, instead of 401/403: docs only for MASTER. */
const HIDDEN = new Set(['GET /openapi.json'])

/** They depend on the remote apps catalog: only the guard matters. */
const REMOTE = new Set([
  'GET /e/core/repository/catalog',
  'GET /e/core/repository/apps',
  'POST /e/core/repository/install',
])

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete'

function methodOf(raw: string): Method {
  const methods: Record<string, Method> = {
    GET: 'get',
    POST: 'post',
    PUT: 'put',
    PATCH: 'patch',
    DELETE: 'delete',
  }
  return methods[raw] ?? 'get'
}

function bodyOf(key: string, method: Method, path: string): object | undefined {
  if (key in BODY) return BODY[key]
  if (method === 'get' || (method === 'delete' && !/bulk-delete/.test(path)))
    return undefined
  return {}
}

describe('authz-baseline: authorization matrix', () => {
  const actors: { master: string[]; common: string[] } = {
    master: [],
    common: [],
  }
  let slug = ''
  let workspaceId = ''

  beforeAll(async () => {
    await resetTableSuite({ dynamic: true })
    const master = await createAuthenticatedUser()
    actors.master = master.cookies
    workspaceId = master.workspace._id
    const common = await createAuthenticatedUserInGroup({
      groupSlug: 'authz-sem-capacidade',
      groupName: 'Sem capacidade',
      permissionSlugs: ['VIEW_TABLE'],
      email: 'authz-sem-capacidade@lowcodejs.test',
    })
    actors.common = common.cookies
    const table = await provisionTable(master.cookies, 'Authz Alvo')
    slug = table.slug
    await addField(master.cookies, slug, {
      name: 'Itens',
      type: 'FIELD_GROUP',
      multiple: true,
    })
    await addRow(master.cookies, slug, { nome: 'linha alvo' })
    const catalog = await TenantScope.runInInstallationScope(() =>
      stores.extensions.collection().find({}).toArray(),
    )
    for (const extension of catalog) {
      await setExtensionEnabled({
        extensionId: extension.extensionId,
        pkg: extension.pkg,
      })
    }
  })

  beforeEach(async () => {
    await resetAllRateLimits()
  })

  function fill(key: string, path: string): string {
    const params: Record<string, string> = {
      slug,
      targetTableSlug: slug,
      groupSlug: 'itens',
      rowSlug: 'x',
      table: 'x',
      uploadId: 'a'.repeat(32),
      partNumber: '1',
      columnIndex: '0',
      jobId: 'x',
      categoryId: 'x',
    }
    if (key.includes('/workspaces/')) params._id = workspaceId
    return path.replace(
      /\{(\w+)\}/g,
      (_, name: string) => params[name] ?? MISSING,
    )
  }

  async function send(
    cookies: string[],
    method: Method,
    path: string,
    body: object | undefined,
  ): Promise<supertest.Response> {
    const agent = supertest(kernel.server)
    return agent[method](path).set('Cookie', cookies).send(body)
  }

  for (const [key, guards] of routesOf()) {
    it(key, async () => {
      const [rawMethod = 'GET', template = '/'] = key.split(' ')
      const method = methodOf(rawMethod)
      const path = fill(key, template)
      const body = bodyOf(key, method, template)
      const chain = guards.join(' ')
      const tableAccess = chain.includes('TableAccess')

      // The setup refuses without the secret (Vitest installation) or disappears once
      // finished: it never serves anyone without the secret.
      if (chain.includes('SetupBootstrap')) {
        for (const who of [[], actors.master]) {
          const response = await send(who, method, path, body)
          expect(
            ['403 SETUP_SECRET_REQUIRED', '404 ROUTE_NOT_FOUND'],
            key,
          ).toContain(`${response.statusCode} ${response.body.code}`)
        }
        return
      }
      if (
        key === 'POST /mcp' ||
        chain.includes('Authentication(optional:false)')
      ) {
        const anonymous = await send([], method, path, body)
        let expected = 401
        if (HIDDEN.has(key)) expected = 404
        expect(anonymous.statusCode, `${key} visitante`).toBe(expected)
      }
      if (/Permission\(|Role\(|TableAccess\(/.test(chain)) {
        const denied = await send(actors.common, method, path, body)
        const blocked =
          denied.statusCode === 403 ||
          (HIDDEN.has(key) && denied.statusCode === 404) ||
          (tableAccess &&
            ['400 TABLE_REQUIRED', '404 TABLE_NOT_FOUND'].includes(
              `${denied.statusCode} ${denied.body.code}`,
            ))
        expect(blocked, `${key} sem acesso: ${denied.statusCode}`).toBe(true)
      }
      if (SKIP_ALLOWED.some((pattern) => pattern.test(key))) return

      const allowed = await send(
        actors.master,
        method,
        SAFE_PATH[key] ?? path,
        body,
      )
      const exact = EXPECTED_ALLOWED[key]
      if (exact !== undefined) {
        expect(allowed.statusCode, key).toBe(exact)
        return
      }
      expect([401, 403], `${key} permitido barrado`).not.toContain(
        allowed.statusCode,
      )
      if (!REMOTE.has(key))
        expect(allowed.statusCode, `${key} permitido com 5xx`).toBeLessThan(500)
    })
  }

  /** Each route of the chain that asks for `guard`, with the path filled in. */
  function routesWith(
    guard: string,
  ): Array<{ key: string; method: Method; path: string; body?: object }> {
    return routesOf()
      .filter(([, guards]) => guards.some((item) => item.startsWith(guard)))
      .map(([key]) => {
        const [rawMethod = 'GET', template = '/'] = key.split(' ')
        const method = methodOf(rawMethod)
        return {
          key,
          method,
          path: fill(key, template),
          body: bodyOf(key, method, template),
        }
      })
  }

  async function sendWith(
    cookies: string[],
    headers: Record<string, string>,
    route: { method: Method; path: string; body?: object },
  ): Promise<string> {
    const agent = supertest(kernel.server)
    const request = agent[route.method](route.path).set('Cookie', cookies)
    for (const [name, value] of Object.entries(headers))
      request.set(name, value)
    const response = await request.send(route.body)
    return `${response.statusCode} ${response.body.code}`
  }

  it('plane pass: whoever is not a member of the environment gets 403 on every route', async () => {
    const { alpha, beta } = await createIsolatedPair('authz-plano', [])
    const header = { 'x-workspace': beta.workspace.slug }
    const wrong: string[] = []

    for (const [key] of routesOf()) {
      await resetAllRateLimits()
      const [rawMethod = 'GET', template = '/'] = key.split(' ')
      const method = methodOf(rawMethod)
      const status = await sendWith(alpha.member.cookies, header, {
        method,
        path: fill(key, template),
        body: bodyOf(key, method, template),
      })
      if (status !== '403 NOT_A_WORKSPACE_MEMBER')
        wrong.push(`${key} -> ${status}`)
    }

    expect(wrong).toEqual([])
  })

  it('WorkspaceTarget pass: a manager of their own environment targeting another gets 404', async () => {
    const { alpha, beta } = await createIsolatedPair('authz-alvo', [
      'MANAGE_WORKSPACE',
    ])
    const routes = routesWith('WorkspaceTarget')
    const header = { 'x-workspace': alpha.workspace.slug }

    expect(routes.length).toBeGreaterThanOrEqual(7)
    for (const route of routes) {
      const status = await sendWith(alpha.member.cookies, header, {
        ...route,
        path: route.path.replace(workspaceId, beta.workspace._id),
      })
      expect(status, route.key).toBe('404 WORKSPACE_NOT_FOUND')
    }
  })

  it('recovery session pass: every authenticated route refuses with 403', async () => {
    const recovery = await openRecoverySession('authz-recupera@example.com')
    const last = [
      'POST /authentication/switch-account',
      'POST /authentication/sign-out',
    ]
    const routes = routesWith('Authentication(optional:false)').filter(
      ({ key }) =>
        key !== 'PUT /authentication/recovery/update-password' &&
        !last.includes(key),
    )
    const ordered = [
      ...routes,
      ...routesWith('Authentication(optional:false)').filter(({ key }) =>
        last.includes(key),
      ),
    ]
    const wrong: string[] = []

    for (const route of ordered) {
      await resetAllRateLimits()
      const status = await sendWith(recovery, {}, route)
      const setup = /^(POST|PUT) \/setup\//.test(route.key)
      if (
        setup &&
        ['403 SETUP_SECRET_REQUIRED', '404 ROUTE_NOT_FOUND'].includes(status)
      )
        continue
      if (HIDDEN.has(route.key) && status === '404 ROUTE_NOT_FOUND') continue
      if (status !== '403 SESSION_SCOPE_FORBIDDEN')
        wrong.push(`${route.key} -> ${status}`)
    }

    expect(wrong).toEqual([])
  })

  it('extensions pass: with all of them off, each extension route answers 404', async () => {
    const catalog = await TenantScope.runInInstallationScope(() =>
      stores.extensions.collection().find({}).toArray(),
    )
    const toggleAll = async (enabled: boolean): Promise<void> => {
      for (const extension of catalog) {
        await setExtensionEnabled({
          extensionId: extension.extensionId,
          pkg: extension.pkg,
          enabled,
        })
      }
    }
    await toggleAll(false)

    try {
      for (const route of routesWith('ExtensionActive')) {
        await resetAllRateLimits()
        expect(await sendWith(actors.master, {}, route), route.key).toBe(
          '404 EXTENSION_NOT_ACTIVE',
        )
      }
    } finally {
      await toggleAll(true)
    }
  })

  it('invalid id sweep: never 5xx and always the error envelope', async () => {
    const idParams =
      /\{(_id|id|rowId|itemId|fieldId|messageId|channelId|entryId|linkId|userId|importId|batchId)\}/g
    const destructive =
      /^DELETE \/workspaces\/\{_id\}$|^PATCH \/workspaces\/\{_id\}\/archive$|^PATCH \/workspaces\/\{_id\}\/default$|^DELETE \/tables\/\{slug\}$/
    const fivexx: string[] = []

    for (const [key] of routesOf()) {
      const [rawMethod = 'GET', template = '/'] = key.split(' ')
      const params = [...template.matchAll(idParams)].map((match) => match[0])
      if (params.length === 0 || destructive.test(key)) continue
      if (SKIP_ALLOWED.some((pattern) => pattern.test(key))) continue
      const method = methodOf(rawMethod)
      for (const param of params) {
        for (const bad of ['abc', MISSING]) {
          await resetAllRateLimits()
          const path = fill(key, template.replace(param, bad))
          const response = await send(
            actors.master,
            method,
            path,
            bodyOf(key, method, template),
          )
          if (response.statusCode >= 500)
            fivexx.push(`${key} ${param}=${bad} -> ${response.statusCode}`)
          expectErrorEnvelope(response, `${key} ${param}=${bad}`)
        }
      }
    }

    expect(fivexx).toEqual([])
  })
})
