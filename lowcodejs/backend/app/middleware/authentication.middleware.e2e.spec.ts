import { createHmac, generateKeyPairSync, sign } from 'node:crypto'

import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { ACCESS_TOKEN_COOKIE } from '#services/session/session.service'
import { kernel } from '#start/kernel'
import {
  cleanDatabase,
  createAuthenticatedUser,
  createIsolatedWorkspace,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { provisionTable } from '#tests/table-api-fixtures'
import { openRecoverySession } from '#tests/user-seed-fixtures'

/**
 * Cookie authentication (`AuthenticationMiddleware`), exercised on a route
 * that only asks for a session: `GET /notifications/unread-count`.
 */
describe('AuthenticationMiddleware', () => {
  const route = '/notifications/unread-count'

  it('401 AUTHENTICATION_REQUIRED without the access cookie', async () => {
    const response = await supertest(kernel.server).get(route)

    expect(response.statusCode).toBe(401)
    expect(response.body.code).toBe('AUTHENTICATION_REQUIRED')
  })

  it('401 for a token that does not pass the signature', async () => {
    // `verifyToken` checks the RS256 signature; `decode` would accept the forged one.
    const forged = [
      Buffer.from('{"alg":"RS256","typ":"JWT"}').toString('base64url'),
      Buffer.from('{"sub":"507f1f77bcf86cd799439011"}').toString('base64url'),
      'assinatura',
    ].join('.')

    const response = await supertest(kernel.server)
      .get(route)
      .set('Cookie', [`${ACCESS_TOKEN_COOKIE}=${forged}`])

    expect(response.statusCode).toBe(401)
  })

  /** The session only comes from the cookie (X-02, B-HOOK-039): Bearer and a forged HS256 do not get in. */
  it('401 for the valid token in Bearer and for the forged HS256 with the real payload', async () => {
    const { cookies } = await createAuthenticatedUser()
    const token = String(
      cookies
        .find((cookie) => cookie.startsWith(`${ACCESS_TOKEN_COOKIE}=`))
        ?.split(';')[0]
        ?.slice(ACCESS_TOKEN_COOKIE.length + 1),
    )
    const [, payload] = token.split('.')
    const header = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString(
      'base64url',
    )
    const forged = [
      header,
      payload,
      createHmac('sha256', 'x')
        .update(`${header}.${String(payload)}`)
        .digest('base64url'),
    ].join('.')

    const bearer = await supertest(kernel.server)
      .get(route)
      .set('Authorization', `Bearer ${token}`)
    const hs256 = await supertest(kernel.server)
      .get(route)
      .set('Cookie', [`${ACCESS_TOKEN_COOKIE}=${forged}`])

    expect(`${bearer.statusCode} ${bearer.body.code}`).toBe(
      '401 AUTHENTICATION_REQUIRED',
    )
    expect(hs256.statusCode).toBe(401)
  })

  it('deixa passar a sessao valida', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .get(route)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
  })

  it('401 when the session account went to the trash', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await stores.users
      .collection()
      .updateOne(
        { _id: user._id },
        { $set: { trashed: true, trashedAt: new Date() } },
      )

    const response = await supertest(kernel.server)
      .get(route)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(401)
  })

  it('403 NOT_A_WORKSPACE_MEMBER on the environment where the account is not a member', async () => {
    await cleanDatabase()
    const alpha = await createIsolatedWorkspace({
      slug: 'auth-alpha',
      permissionSlugs: [],
    })
    const beta = await createIsolatedWorkspace({
      slug: 'auth-beta',
      permissionSlugs: [],
    })

    const response = await supertest(kernel.server)
      .get(route)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', beta.workspace.slug)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('NOT_A_WORKSPACE_MEMBER')
  })
})

describe('AuthenticationMiddleware with a token from another key', () => {
  it('answers 401 AUTHENTICATION_REQUIRED to a well-formed token signed by another key', async () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const now = Math.floor(Date.now() / 1000)
    const head = [
      Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString(
        'base64url',
      ),
      Buffer.from(
        JSON.stringify({
          sub: '507f1f77bcf86cd799439011',
          type: 'ACCESS',
          scope: 'FULL',
          sessionVersion: 0,
          iat: now,
          exp: now + 3600,
        }),
      ).toString('base64url'),
    ].join('.')
    const forged = `${head}.${sign('RSA-SHA256', Buffer.from(head), privateKey).toString('base64url')}`

    const response = await supertest(kernel.server)
      .get('/profile')
      .set('Cookie', [`${ACCESS_TOKEN_COOKIE}=${forged}`])

    expect(response.statusCode).toBe(401)
    expect(response.body.code).toBe('AUTHENTICATION_REQUIRED')
  })
})

/**
 * The password recovery session only serves to change the password: the
 * menu, page, file and storage migration routes refuse it (MENU-02 of the
 * API suite).
 */
describe('AuthenticationMiddleware: recovery session on menu and storage', () => {
  // The fixture seeds the `owner` group: unique per workspace, so each describe starts clean.
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('answers 403 SESSION_SCOPE_FORBIDDEN on each route', async () => {
    const recovery = await openRecoverySession('recupera-menu@example.com')
    const ID = '507f1f77bcf86cd799439011'
    const routes: Array<
      ['get' | 'post' | 'put' | 'patch' | 'delete', string, object?]
    > = [
      ['get', '/menu'],
      ['post', '/menu', { name: 'x', type: 'SEPARATOR' }],
      ['delete', '/menu/bulk-delete', { ids: [ID] }],
      ['patch', '/menu/bulk-unarchive', { ids: [ID] }],
      ['patch', '/menu/bulk-archive', { ids: [ID] }],
      ['delete', '/menu/purge'],
      ['get', '/menu/exports/csv'],
      ['get', '/menu/paginated'],
      ['patch', '/menu/reorder', { items: [] }],
      ['get', `/menu/${ID}`],
      ['patch', `/menu/${ID}`, { name: 'x' }],
      ['delete', `/menu/${ID}`],
      ['patch', `/menu/${ID}/unarchive`],
      ['patch', `/menu/${ID}/archive`],
      ['get', '/pages/qualquer'],
      [
        'post',
        '/files',
        { fileName: 'a.txt', mimeType: 'text/plain', size: 1 },
      ],
      ['get', '/files/changes'],
      ['delete', `/files/${ID}`],
      [
        'post',
        `/files/${ID}/complete`,
        { parts: [{ partNumber: 1, eTag: 'x' }] },
      ],
      ['get', `/files/${ID}/download`],
      ['get', `/files/${ID}/parts`],
      ['delete', `/storage/${ID}`],
      ['post', '/storage/migration/cleanup', { confirm: false }],
      ['post', '/storage/migration/start', {}],
      ['get', '/storage/migration/status'],
    ]

    for (const [method, path, body] of routes) {
      const agent = supertest(kernel.server)
      const response = await agent[method](path)
        .set('Cookie', recovery)
        .send(body)
      expect(`${response.statusCode} ${response.body.code}`, path).toBe(
        '403 SESSION_SCOPE_FORBIDDEN',
      )
    }
  })
})

/**
 * The recovery session also does not reach settings, notifications,
 * audit, error history and the assistant attachment (SET-01 of the API
 * suite).
 */
describe('AuthenticationMiddleware: recovery session on settings and logs', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('answers 403 SESSION_SCOPE_FORBIDDEN on each route', async () => {
    const recovery = await openRecoverySession('recupera-set@example.com')
    const ID = '507f1f77bcf86cd799439011'
    const routes: Array<['get' | 'put' | 'patch' | 'delete', string, object?]> =
      [
        ['get', '/setting'],
        ['put', '/setting', { SYSTEM_NAME: 'x' }],
        ['get', '/notifications/paginated'],
        ['patch', '/notifications/read-all'],
        ['get', '/notifications/unread-count'],
        ['delete', `/notifications/${ID}`],
        ['patch', `/notifications/${ID}/read`],
        ['get', '/error-logs/paginated'],
        ['get', `/error-logs/${ID}`],
        ['patch', `/error-logs/${ID}/resolve`, { resolved: true }],
        ['get', '/logs/paginated'],
        ['get', `/logs/${ID}`],
      ]

    for (const [method, path, body] of routes) {
      const agent = supertest(kernel.server)
      const response = await agent[method](path)
        .set('Cookie', recovery)
        .send(body)
      expect(`${response.statusCode} ${response.body.code}`, path).toBe(
        '403 SESSION_SCOPE_FORBIDDEN',
      )
    }
    const chat = await supertest(kernel.server)
      .post('/chat/upload')
      .set('Cookie', recovery)
      .attach('file', Buffer.from('x'), {
        filename: 'i.png',
        contentType: 'image/png',
      })
    expect(chat.statusCode).toBe(403)
    expect(chat.body.code).toBe('SESSION_SCOPE_FORBIDDEN')
  })
})

/**
 * The recovery session on the extension, plugin and module routes (EXT-01 of the
 * API suite); the conditional-fields runtime accepts visitors and treats it
 * as such.
 */
describe('AuthenticationMiddleware: recovery session on extensions', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('answers 403 SESSION_SCOPE_FORBIDDEN on each route', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Recupera Ext')
    const recovery = await openRecoverySession('recupera-ext@example.com')
    const extension = await stores.extensions
      .collection()
      .findOne({ extensionId: 'print-table' })
    const EXT = String(extension?._id)
    const ID = '507f1f77bcf86cd799439011'
    const slug = table.slug
    const cascade = `/plugins/cascade-dropdown/source/${slug}/target/${slug}/fields/${ID}`
    const passwords = '/e/apps/passwords/channels'
    const routes: Array<
      ['get' | 'post' | 'put' | 'patch' | 'delete', string, object?]
    > = [
      ['get', '/extensions'],
      ['get', '/extensions/active'],
      ['patch', `/extensions/${EXT}/toggle`, { enabled: true }],
      ['patch', `/extensions/${EXT}/table-scope`, { mode: 'none' }],
      [
        'patch',
        `/extensions/${EXT}/bulk-table-settings`,
        { tableSettings: {} },
      ],
      ['get', `/plugins/cascade-dropdown/tables/${slug}/fields/${ID}/config`],
      [
        'put',
        `/plugins/cascade-dropdown/tables/${slug}/fields/${ID}/config`,
        {},
      ],
      ['get', `${cascade}/parent-options`],
      ['get', `${cascade}/child-options`],
      ['get', `/plugins/conditional-fields/tables/${slug}/config`],
      [
        'put',
        `/plugins/conditional-fields/tables/${slug}/config`,
        { rules: [] },
      ],
      ['post', `/plugins/register-ip/${slug}/${ID}`],
      ['get', '/e/apps/dashboard/stats'],
      ['get', passwords],
      ['post', passwords, { name: 'x' }],
      ['put', `${passwords}/${ID}`, { name: 'x' }],
      ['delete', `${passwords}/${ID}`],
      ['get', `${passwords}/${ID}/entries`],
      ['post', `${passwords}/${ID}/entries`, { title: 't', secret: 's' }],
      ['put', `${passwords}/${ID}/entries/${ID}`, { title: 't' }],
      ['delete', `${passwords}/${ID}/entries/${ID}`],
      ['get', '/e/core/repository/apps'],
      ['post', '/e/core/repository/install', { appId: 'x' }],
    ]

    for (const [method, path, body] of routes) {
      const agent = supertest(kernel.server)
      const response = await agent[method](path)
        .set('Cookie', recovery)
        .send(body)
      expect(`${response.statusCode} ${response.body.code}`, path).toBe(
        '403 SESSION_SCOPE_FORBIDDEN',
      )
    }
    const runtime = await supertest(kernel.server)
      .get(`/plugins/conditional-fields/tables/${slug}/runtime`)
      .set('Cookie', recovery)
    expect(runtime.body.code).not.toBe('SESSION_SCOPE_FORBIDDEN')
  })
})
