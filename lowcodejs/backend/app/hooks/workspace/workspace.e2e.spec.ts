import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  cleanDatabase,
  createAuthenticatedUser,
  createIsolatedPair,
  createTableViaApi,
  type IsolatedWorkspace,
} from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

const PUBLIC_SETTING = '/setting/public'

/**
 * The `X-Workspace` header only takes in whoever takes part in the environment.
 *
 * The plane is pinned in a **global** `onRequest`, and participation was checked
 * only inside `AuthenticationMiddleware`, which is **per route**. A route without that
 * middleware received the plane chosen by the header without anyone
 * checking anything, and the global hooks that run afterwards (the content-disposition `/storage/`,
 * the error log) already operated inside it.
 *
 * `GET /setting/public` is one of those routes, and it returns the environment branding:
 * an account of environment A read B's name and logos just by swapping the header.
 */
describe('E2E Workspace Header Participation', () => {
  beforeEach(async () => {
    await cleanDatabase()
    await stores.settings.collection().deleteMany({})
  })

  async function makePair(): Promise<{
    alpha: IsolatedWorkspace
    beta: IsolatedWorkspace
  }> {
    const { alpha, beta } = await createIsolatedPair('header', [])

    // Each environment's Setting is what the public route projects; without it the
    // two would answer the same default and the spec would pass for the wrong reason.
    await stores.settings.create({
      workspace: alpha.workspace._id,
      SYSTEM_NAME: 'Cliente Alpha',
    })
    await stores.settings.create({
      workspace: beta.workspace._id,
      SYSTEM_NAME: 'Cliente Beta',
    })

    return { alpha, beta }
  }

  it('an account of one environment does not enter the other through a route without auth middleware', async () => {
    const { alpha, beta } = await makePair()

    const response = await supertest(kernel.server)
      .get(PUBLIC_SETTING)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', beta.workspace.slug)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('NOT_A_WORKSPACE_MEMBER')
    expect(JSON.stringify(response.body)).not.toContain('Cliente Beta')
  })

  it('the same account enters the environment it is a member of', async () => {
    const { alpha } = await makePair()

    const response = await supertest(kernel.server)
      .get(PUBLIC_SETTING)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(200)
    expect(response.body.SYSTEM_NAME).toBe('Cliente Alpha')
  })

  it('an anonymous request keeps reaching the public surface of the environment', async () => {
    const { beta } = await makePair()

    const response = await supertest(kernel.server)
      .get(PUBLIC_SETTING)
      .set('x-workspace', beta.workspace.slug)

    expect(response.statusCode).toBe(200)
    expect(response.body.SYSTEM_NAME).toBe('Cliente Beta')
  })

  it('a non-existent environment keeps answering 404, and not 403', async () => {
    const { alpha } = await makePair()

    const response = await supertest(kernel.server)
      .get(PUBLIC_SETTING)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', 'ambiente-que-nao-existe')

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('an environment header without membership answers 403', async () => {
    const { alpha, beta } = await makeIsolationPair()

    const response = await supertest(kernel.server)
      .get('/tables/paginated')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', beta.workspace.slug)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('NOT_A_WORKSPACE_MEMBER')
  })

  it('the anonymous one gets the same 401 with an existing and a non-existent slug', async () => {
    const { beta } = await makeIsolationPair()

    const existing = await supertest(kernel.server)
      .get('/tables/paginated')
      .set('x-workspace', beta.workspace.slug)
    const missing = await supertest(kernel.server)
      .get('/tables/paginated')
      .set('x-workspace', 'nao-existe')

    expect(existing.statusCode).toBe(401)
    expect(missing.statusCode).toBe(401)
    expect(missing.body.code).toBe(existing.body.code)
  })

  it('a missing environment header answers 404', async () => {
    const { alpha } = await makeIsolationPair()

    const response = await supertest(kernel.server)
      .get('/tables/paginated')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', 'nao-existe')

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
  })
})

describe('E2E Workspace Header with a broken session cookie', () => {
  beforeEach(async () => {
    await cleanDatabase()
    await stores.settings.collection().deleteMany({})
  })

  it('treats an invalid access token on a public route as anonymous', async () => {
    const { beta } = await createIsolatedPair('cookie-ruim', [])

    const response = await supertest(kernel.server)
      .get(PUBLIC_SETTING)
      .set('Cookie', 'accessToken=lixo')
      .set('x-workspace', beta.workspace.slug)

    expect(response.statusCode).toBe(200)
  })
})

/**
 * The plane choice through the header in the API suite (X-02): a blank header is
 * the installation plane; a non-existent environment is 404 on the public
 * routes too; a repeated header never returns the other environment; instance
 * authority enters any environment; an archived environment is 404 until it is
 * restored.
 */
describe('E2E Workspace Header plane selection', () => {
  beforeEach(async () => {
    await cleanDatabase()
  })

  function tables(cookies: string[], header?: string): supertest.Test {
    const request = supertest(kernel.server)
      .get('/tables/paginated?perPage=100')
      .set('Cookie', cookies)
    if (header !== undefined) request.set('x-workspace', header)
    return request
  }

  it('a blank header is the installation plane; the environment table stays out of it', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { alpha } = await createIsolatedPair('plano-branco', ['CREATE_TABLE'])
    const table = await createTableViaApi(alpha, 'Do Alpha')

    const none = await tables(cookies)
    const blank = await tables(cookies, '   ')
    const inside = await tables(cookies, alpha.workspace.slug)

    expect(none.statusCode).toBe(200)
    expect(blank.body.meta.total).toBe(none.body.meta.total)
    expect(JSON.stringify(none.body)).not.toContain(table._id)
    expect(inside.statusCode).toBe(200)
    expect(JSON.stringify(inside.body)).toContain(table._id)
  })

  it('a non-existent environment 404 on the public routes; a repeated header never returns the other environment', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { alpha, beta } = await createIsolatedPair('plano-dup', [
      'CREATE_TABLE',
    ])
    const betaTable = await createTableViaApi(beta, 'Do Beta')
    const anonymous = [
      await supertest(kernel.server)
        .get('/setting/public')
        .set('x-workspace', 'nao-existe-ws'),
      await supertest(kernel.server)
        .get('/health-check')
        .set('x-workspace', 'nao-existe-ws'),
      await supertest(kernel.server)
        .post('/authentication/sign-in')
        .set('x-workspace', 'nao-existe-ws')
        .send({ email: 'x@example.com', password: 'x' }),
    ]

    const duplicated = await tables(
      cookies,
      `${alpha.workspace.slug}, ${beta.workspace.slug}`,
    )

    for (const response of anonymous) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '404 WORKSPACE_NOT_FOUND',
      )
    }
    expect([200, 404]).toContain(duplicated.statusCode)
    expect(JSON.stringify(duplicated.body)).not.toContain(betaTable._id)
  })

  it('the instance authority enters any environment', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { beta } = await createIsolatedPair('plano-master', [])

    const response = await tables(cookies, beta.workspace.slug)

    expect(response.statusCode).toBe(200)
  })

  it('an archived environment answers 404 until restored', async () => {
    const { cookies } = await createAuthenticatedUser()
    const created = await supertest(kernel.server)
      .post('/workspaces')
      .set('Cookie', cookies)
      .send({ name: 'Arquivavel', slug: 'ws-arquivavel' })
    const id = created.body._id

    const live = await tables(cookies, 'ws-arquivavel')
    await supertest(kernel.server)
      .patch(`/workspaces/${id}/archive`)
      .set('Cookie', cookies)
    const archived = await tables(cookies, 'ws-arquivavel')
    await supertest(kernel.server)
      .patch(`/workspaces/${id}/unarchive`)
      .set('Cookie', cookies)
    const restored = await tables(cookies, 'ws-arquivavel')

    expect(created.statusCode).toBe(201)
    expect(live.statusCode).toBe(200)
    expect(`${archived.statusCode} ${archived.body.code}`).toBe(
      '404 WORKSPACE_NOT_FOUND',
    )
    expect(restored.statusCode).toBe(200)
  })
})
