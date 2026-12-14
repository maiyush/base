import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import {
  provisionAuthorsBooks,
  seedTaggedClient,
} from '#tests/relationship-api-fixtures'
import { openRecoverySession } from '#tests/user-seed-fixtures'

/**
 * `GET /tables/:slug/relationships/:id/links`: links of one side,
 * paginated. An N:N relationship created through the route — in Postgres it is the route that
 * materializes the pivot — and links through the links route.
 */
describe('E2E Relationship List By Side Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  it('lists the links of one side, paginated, and the total', async () => {
    const {
      cookies,
      relationshipId,
      clienteId: customerId,
      tagIds,
    } = await seedTaggedClient()

    const page = await supertest(kernel.server)
      .get(`/tables/clientes/relationships/${relationshipId}/links`)
      .query({ side: 'source', recordId: customerId, page: 1, perPage: 1 })
      .set('Cookie', cookies)
    expect(page.statusCode).toBe(200)
    expect(page.body.data).toHaveLength(1)
    expect(page.body.meta.total).toBe(2)

    // The target side is read through the target table's route.
    const other = await supertest(kernel.server)
      .get(`/tables/tags/relationships/${relationshipId}/links`)
      .query({ side: 'target', recordId: tagIds[0], page: 1, perPage: 10 })
      .set('Cookie', cookies)
    expect(other.statusCode).toBe(200)
    expect(other.body.meta.total).toBe(1)
    expect(String(other.body.data[0].sourceId)).toBe(customerId)
  })

  it('refuses the side of another table through the route (F-075)', async () => {
    const { cookies, relationshipId, tagIds } = await seedTaggedClient()

    const crossed = await supertest(kernel.server)
      .get(`/tables/clientes/relationships/${relationshipId}/links`)
      .query({ side: 'target', recordId: tagIds[0], page: 1, perPage: 10 })
      .set('Cookie', cookies)
    expect(crossed.statusCode).toBe(400)
    expect(crossed.body.code).toBe('RELATIONSHIP_SIDE_MISMATCH')
  })
})

/**
 * The 1:N listing through the FK of the API suite (REL-01): the link stored on
 * creation shows up through the target side, the owner side pagination is coherent, and
 * validation, the swapped side and the access are refused.
 */
describe('E2E Relationship List By Side by FK', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  function list(
    cookies: string[] | null,
    slug: string,
    relId: string,
    query: Record<string, string | number>,
  ): supertest.Test {
    const request = supertest(kernel.server)
      .get(`/tables/${slug}/relationships/${relId}/links`)
      .query(query)
    if (cookies) request.set('Cookie', cookies)
    return request
  }

  it('the creation link shows up through the target side and the owner side pages coherently', async () => {
    const { cookies } = await createAuthenticatedUser()
    const env = await provisionAuthorsBooks(cookies)

    const target = await list(cookies, env.autores.slug, env.relId, {
      side: 'target',
      recordId: env.A1,
    })
    const owner = await list(cookies, env.livros.slug, env.relId, {
      side: 'source',
      recordId: env.L1,
      perPage: 1,
    })

    expect(target.statusCode).toBe(200)
    expect(JSON.stringify(target.body.data)).toContain(env.L1)
    expect(target.body.meta).toMatchObject({ page: 1, perPage: 10 })
    expect(owner.body.meta).toMatchObject({
      total: 1,
      perPage: 1,
      page: 1,
      lastPage: 1,
      firstPage: 1,
    })
    expect(owner.body.data).toHaveLength(1)
  })

  it('refuses an invalid query, non-existent definition, swapped side, visitor and whoever does not reach', async () => {
    const { cookies } = await createAuthenticatedUser()
    const env = await provisionAuthorsBooks(cookies)
    const outsider = await createOutsider()
    const route = { side: 'source', recordId: env.L1 }
    const invalid: Array<Record<string, string | number>> = [
      { side: 'source' },
      { side: 'x', recordId: env.L1 },
      { ...route, perPage: 101 },
      { ...route, page: 0 },
    ]

    for (const query of invalid) {
      const response = await list(cookies, env.livros.slug, env.relId, query)
      expect(response.statusCode, JSON.stringify(query)).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    }
    const missing = await list(
      cookies,
      env.livros.slug,
      '507f1f77bcf86cd799439011',
      route,
    )
    const swapped = await list(cookies, env.livros.slug, env.relId, {
      side: 'target',
      recordId: env.A1,
    })
    const anonymous = await list(null, env.livros.slug, env.relId, route)
    const hidden = await list(
      outsider.cookies,
      env.livros.slug,
      env.relId,
      route,
    )

    expect(missing.statusCode).toBe(404)
    expect(missing.body.code).toBe('RELATIONSHIP_NOT_FOUND')
    expect([400, 422]).toContain(swapped.statusCode)
    expect(anonymous.statusCode).toBe(401)
    expect(hidden.statusCode).toBe(404)
    expect(hidden.body.code).toBe('TABLE_NOT_FOUND')
  })
})

/**
 * The common guards of the relationship routes (REL-01 of the API suite):
 * visitor 401, recovery session 403 (and 401 on the listing, which accepts
 * visitors) and non-existent table 404.
 */
describe('E2E Relationship routes guards', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  it('visitor, recovery session and non-existent table', async () => {
    const master = await createAuthenticatedUser()
    const recovery = await openRecoverySession('recupera-rel@example.com')
    const env = await provisionAuthorsBooks(master.cookies)
    const rel = `/relationships/${env.relId}`
    const routes: Array<{
      method: 'get' | 'post' | 'put' | 'patch' | 'delete'
      path: string
      body?: Record<string, unknown>
      query?: Record<string, string>
      session: 'required' | 'optional'
    }> = [
      {
        method: 'post',
        path: '/relationships',
        body: { onDelete: 'SET_NULL' },
        session: 'required',
      },
      {
        method: 'put',
        path: rel,
        body: { onDelete: 'SET_NULL' },
        session: 'required',
      },
      { method: 'delete', path: rel, session: 'required' },
      {
        method: 'post',
        path: `${rel}/links`,
        body: { side: 'source', recordId: env.L1, otherId: env.A1 },
        session: 'required',
      },
      {
        method: 'patch',
        path: `${rel}/links/reorder`,
        body: { items: [{ linkId: env.L1, order: 0 }] },
        session: 'required',
      },
      { method: 'delete', path: `${rel}/links/${env.L1}`, session: 'required' },
      {
        method: 'get',
        path: `${rel}/links`,
        query: { side: 'source', recordId: env.L1 },
        session: 'optional',
      },
    ]

    for (const route of routes) {
      const label = `${route.method.toUpperCase()} ${route.path}`
      const send = (cookies: string[] | null, slug: string): supertest.Test => {
        const agent = supertest(kernel.server)
        const request = agent[route.method](
          `/tables/${slug}${route.path}`,
        ).query(route.query ?? {})
        if (cookies) request.set('Cookie', cookies)
        return request.send(route.body)
      }
      let scopedAnswer = '401 AUTHENTICATION_REQUIRED'
      if (route.session === 'required')
        scopedAnswer = '403 SESSION_SCOPE_FORBIDDEN'

      const anonymous = await send(null, env.livros.slug)
      const scoped = await send(recovery, env.livros.slug)
      const missing = await send(master.cookies, 'nao-existe-rel')

      expect(`${anonymous.statusCode} ${anonymous.body.code}`, label).toBe(
        '401 AUTHENTICATION_REQUIRED',
      )
      expect(`${scoped.statusCode} ${scoped.body.code}`, label).toBe(
        scopedAnswer,
      )
      expect(`${missing.statusCode} ${missing.body.code}`, label).toBe(
        '404 TABLE_NOT_FOUND',
      )
    }
  })
})
