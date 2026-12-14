import { MENU_ITEM_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { createMenu } from '#tests/menu-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Menu Paginated Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  describe('GET /menu/paginated', () => {
    it('must return the paginated list of menus', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/menu/paginated')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.data).toBeDefined()
      expect(response.body.meta).toBeDefined()
    })

    it('honors order-name and order-owner', async () => {
      // The `sort` was built and never reached the query; `owner` is a
      // ref, and its name comes from the users collection.
      const { cookies, user } = await createAuthenticatedUser({
        name: 'Ana',
      })
      const other = await stores.users.create({
        name: 'Zeca',
        email: 'zeca@example.com',
        password: 'x',
      })
      await stores.menus.collection().deleteMany({})
      await stores.menus.create({
        name: 'Beta',
        slug: 'beta',
        type: MENU_ITEM_TYPE.PAGE,
        owner: other._id,
      })
      await stores.menus.create({
        name: 'Alfa',
        slug: 'alfa',
        type: MENU_ITEM_TYPE.PAGE,
        owner: user._id,
      })

      const byName = await supertest(kernel.server)
        .get('/menu/paginated?order-name=desc')
        .set('Cookie', cookies)
      expect(byName.statusCode).toBe(200)
      expect(byName.body.data.map((m: { slug: string }) => m.slug)).toEqual([
        'beta',
        'alfa',
      ])

      const byOwner = await supertest(kernel.server)
        .get('/menu/paginated?order-owner=desc')
        .set('Cookie', cookies)
      expect(byOwner.statusCode).toBe(200)
      // Zeca > Ana: Zeca's menu comes first.
      expect(byOwner.body.data[0].slug).toBe('beta')
    })

    it('order-name ignora a caixa (collation pt)', async () => {
      // Byte by byte "Todos" came before "clone": uppercase beats
      // lowercase. The collation sorts the way people read.
      const { cookies, user } = await createAuthenticatedUser()
      await stores.menus.collection().deleteMany({})
      for (const name of ['Todos', 'clone', 'Beta']) {
        await stores.menus.create({
          name,
          slug: name.toLowerCase(),
          type: MENU_ITEM_TYPE.PAGE,
          owner: user._id,
        })
      }

      const response = await supertest(kernel.server)
        .get('/menu/paginated?order-name=asc')
        .set('Cookie', cookies)
      expect(response.statusCode).toBe(200)
      expect(response.body.data.map((m: { name: string }) => m.name)).toEqual([
        'Beta',
        'clone',
        'Todos',
      ])
    })
  })
})

/**
 * The menu paginated listing in the API suite (MENU-04): the pre-order puts the
 * parent before the children, sorting flattens, the empty search has a coherent meta, and
 * an invalid query and whoever does not manage are refused.
 */
describe('E2E Menu Paginated hierarchy', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  it('pre-order, flat sorting, empty search, invalid query and whoever does not manage', async () => {
    const { cookies } = await createAuthenticatedUser()
    const outsider = await createOutsider()
    const parent = await createMenu(cookies, {
      name: 'pg pai',
      type: 'SEPARATOR',
      order: 1,
    })
    const first = await createMenu(cookies, {
      name: 'pg f0',
      type: 'EXTERNAL',
      url: '/0',
      parent: parent._id,
      order: 0,
    })
    const second = await createMenu(cookies, {
      name: 'pg f1',
      type: 'EXTERNAL',
      url: '/1',
      parent: parent._id,
      order: 1,
    })
    const list = (
      query: Record<string, string | number>,
      who = cookies,
    ): supertest.Test =>
      supertest(kernel.server)
        .get('/menu/paginated')
        .query(query)
        .set('Cookie', who)

    const tree = await list({ search: 'pg' })
    const flat = await list({ search: 'pg', 'order-name': 'desc' })
    const none = await list({ search: 'nada-aqui' })
    const invalid = [
      await list({ perPage: 101 }),
      await list({ page: 0 }),
      await list({ 'order-name': 'x' }),
      await list({ trashed: 'talvez' }),
    ]
    const denied = await list({}, outsider.cookies)

    expect(tree.body.meta).toMatchObject({
      total: 3,
      page: 1,
      perPage: 50,
      lastPage: 1,
      firstPage: 1,
    })
    expect(tree.body.data.map((item: { _id: string }) => item._id)).toEqual([
      parent._id,
      first._id,
      second._id,
    ])
    expect(flat.body.data.map((item: { name: string }) => item.name)).toEqual([
      'pg pai',
      'pg f1',
      'pg f0',
    ])
    expect(none.body.meta).toMatchObject({
      total: 0,
      lastPage: 1,
      firstPage: 0,
    })
    for (const response of invalid) {
      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    }
    expect(denied.statusCode).toBe(403)
  })
})
