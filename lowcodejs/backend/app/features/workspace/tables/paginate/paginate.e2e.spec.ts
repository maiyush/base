import { TABLE_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedSampleTable, seedTable } from '#tests/table-seed-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E Table Paginated Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  describe('GET /tables/paginated', () => {
    it('must list paginated tables successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      await seedSampleTable(user._id, { name: 'Table 1', slug: 'table-1' })
      await seedSampleTable(user._id, { name: 'Table 2', slug: 'table-2' })

      const response = await supertest(kernel.server)
        .get('/tables/paginated')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.data).toBeInstanceOf(Array)
      expect(response.body.meta).toBeDefined()
    })

    it('?trashed=true lists the trash, and not only the count', async () => {
      // The lookup fell into the default (outside the trash) while the `count` honoured
      // the filter: `data: []` with `meta.total` counting the trash.
      const { cookies, user } = await createAuthenticatedUser()
      await seedTable({ owner: user._id, name: 'Viva', slug: 'viva' })
      await seedTable({
        owner: user._id,
        name: 'Na lixeira',
        slug: 'na-lixeira',
        trashed: true,
      })

      const response = await supertest(kernel.server)
        .get('/tables/paginated?trashed=true')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.meta.total).toBe(1)
      expect(response.body.data.map((t: { slug: string }) => t.slug)).toEqual([
        'na-lixeira',
      ])
    })
  })

  describe('order-owner', () => {
    it('sorts by the owner name, ignoring case', async () => {
      // `owner` keeps the id: the name is read by `$in` through the users
      // collection, never by `$lookup` (`backend-fastify.md` §4).
      const { cookies, user } = await createAuthenticatedUser({
        name: 'bruno',
      })
      const ana = await stores.users.create({
        name: 'Ana',
        email: 'ana-owner@example.com',
        password: 'x',
      })
      const zeca = await stores.users.create({
        name: 'Zeca',
        email: 'zeca-owner@example.com',
        password: 'x',
      })
      await seedTable({ owner: zeca._id, name: 'Z', slug: 'of-zeca' })
      await seedTable({ owner: user._id, name: 'B', slug: 'of-bruno' })
      await seedTable({ owner: ana._id, name: 'A', slug: 'of-ana' })

      const slugsBy = async (direction: string): Promise<string[]> => {
        const response = await supertest(kernel.server)
          .get(`/tables/paginated?order-owner=${direction}`)
          .set('Cookie', cookies)
        expect(response.statusCode).toBe(200)
        return response.body.data.map((table: { slug: string }) => table.slug)
      }

      expect(await slugsBy('asc')).toEqual(['of-ana', 'of-bruno', 'of-zeca'])
      expect(await slugsBy('desc')).toEqual(['of-zeca', 'of-bruno', 'of-ana'])
    })
  })

  /**
   * The controller carried a TODO -- "user sees only their own tables or
   * public ones" -- and the filter was never written: any authenticated account
   * listed every table of the environment, with name, slug, owner and type. The slug
   * is what opens `/tables/:slug/rows/*` next.
   */
  describe('cut by VIEW_TABLE', () => {
    it('a regular account does not list the restricted table of another owner', async () => {
      const owner = await createAuthenticatedUser()

      await seedSampleTable(owner.user._id, {
        name: 'Tabela do dono',
        slug: 'tabela-do-dono',
        description: 'restrita ao dono',
      })

      const stranger = await createAuthenticatedUserInGroup({
        groupSlug: 'REGISTERED',
        groupName: 'Registered',
        permissionSlugs: ['VIEW_TABLE'],
        email: 'estranho-paginated@test.com',
      })

      const response = await supertest(kernel.server)
        .get('/tables/paginated')
        .set('Cookie', stranger.cookies)

      expect(response.statusCode).toBe(200)

      const slugs = response.body.data.map(
        (table: { slug: string }) => table.slug,
      )
      expect(slugs).not.toContain('tabela-do-dono')

      // The count has to follow the cut: promising a total the
      // page does not deliver is the same leak, only in `meta`.
      expect(response.body.meta.total).toBe(0)
    })

    it('the owner keeps seeing their own table', async () => {
      const owner = await createAuthenticatedUser()

      await seedSampleTable(owner.user._id, {
        name: 'Tabela do dono',
        slug: 'tabela-do-dono',
        description: 'restrita ao dono',
      })

      const response = await supertest(kernel.server)
        .get('/tables/paginated')
        .set('Cookie', owner.cookies)

      expect(response.statusCode).toBe(200)

      const slugs = response.body.data.map(
        (table: { slug: string }) => table.slug,
      )
      expect(slugs).toContain('tabela-do-dono')
    })
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('a table created in one environment does not show up in the listing of the other', async () => {
    const { alpha, beta } = await makeIsolationPair()

    const created = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Clientes Alpha' })

    expect(created.statusCode).toBe(201)

    const fromBeta = await supertest(kernel.server)
      .get('/tables/paginated')
      .set('Cookie', beta.member.cookies)
      .set('x-workspace', beta.workspace.slug)

    expect(fromBeta.statusCode).toBe(200)
    const slugs = fromBeta.body.data.map(
      (table: { slug: string }) => table.slug,
    )
    expect(slugs).not.toContain(created.body.slug)
  })
})

describe('E2E Table Paginated filters', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  async function slugsFor(
    cookies: string[],
    query: Record<string, string | number | boolean>,
  ): Promise<string[]> {
    const response = await supertest(kernel.server)
      .get('/tables/paginated')
      .query({ perPage: 100, ...query })
      .set('Cookie', cookies)
    expect(response.statusCode).toBe(200)
    return response.body.data.map((table: { slug: string }) => table.slug)
  }

  it('the page meta and the scripts code hidden on the listing', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    for (const n of [1, 2, 3])
      await seedTable({
        owner: user._id,
        name: `Tabela ${n}`,
        slug: `tabela-${n}`,
        beforeSaveCode: '// segredo',
      })

    const response = await supertest(kernel.server)
      .get('/tables/paginated')
      .query({ perPage: 2 })
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body.meta).toMatchObject({
      total: 3,
      perPage: 2,
      page: 1,
      lastPage: 2,
      firstPage: 1,
    })
    expect(response.body.data).toHaveLength(2)
    for (const table of response.body.data)
      expect(table.methods?.beforeSave?.code ?? '').toBe('')
  })

  it('search, name, _ids and owner filter; a malformed owner returns an empty list', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const other = await createAuthenticatedUserInGroup({
      groupSlug: 'OUTRO_DONO',
      groupName: 'Outro dono',
      permissionSlugs: [],
    })
    const { table: first } = await seedTable({
      owner: user._id,
      name: 'Pedidos Lista',
      slug: 'pedidos-lista',
    })
    const { table: second } = await seedTable({
      owner: user._id,
      name: 'Clientes',
      slug: 'clientes',
    })
    await seedTable({ owner: other.user._id, name: 'Alheia', slug: 'alheia' })

    expect(await slugsFor(cookies, { search: 'pedidos lista' })).toEqual([
      'pedidos-lista',
    ])
    expect(await slugsFor(cookies, { name: 'PEDIDOS LISTA' })).toEqual([
      'pedidos-lista',
    ])
    expect(
      (await slugsFor(cookies, { _ids: `${first._id},${second._id}` })).sort(),
    ).toEqual(['clientes', 'pedidos-lista'])
    expect(await slugsFor(cookies, { owner: other.user._id })).toEqual([
      'alheia',
    ])
    expect(await slugsFor(cookies, { owner: 'nao-e-id' })).toEqual([])
  })

  it('the internal fields group table does not enter the listing', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedTable({ owner: user._id, name: 'Visivel', slug: 'visivel' })
    await seedTable({
      owner: user._id,
      name: 'Itens',
      slug: 'itens',
      type: TABLE_TYPE.FIELD_GROUP,
    })

    expect(await slugsFor(cookies, {})).toEqual(['visivel'])
  })

  it.each(['order-name', 'order-link', 'order-created-at', 'order-owner'])(
    'accepts %s',
    async (key) => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/tables/paginated')
        .query({ [key]: 'asc' })
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
    },
  )

  it.each([
    { perPage: 101 },
    { perPage: 0 },
    { page: 0 },
    { trashed: 'talvez' },
    { 'order-name': 'up' },
    { _ids: 'x,y' },
    { search: 's'.repeat(256) },
  ])('answers 422 VALIDATION_ERROR for the query %o', async (query) => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .get('/tables/paginated')
      .query(query)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server).get('/tables/paginated')

    expect(response.statusCode).toBe(401)
  })
})
