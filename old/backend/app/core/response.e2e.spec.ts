import supertest from 'supertest'
import { beforeAll, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { createMenu } from '#tests/menu-seed-fixtures'
import { addRow, provisionTable } from '#tests/table-api-fixtures'

type PaginationMeta = {
  total: number
  perPage: number
  page: number
  lastPage: number
  firstPage: number
}

type Listed = { _id: string; createdAt?: string }

/**
 * The paginated envelope in the API suite (X-04): `meta` follows the formula in every
 * listing, perPage outside 1..100 is 422, a page past the end comes empty, the
 * pages add up to the total without repeating, the creation order flips between asc and
 * desc, and a search with a regex metacharacter neither breaks nor matches everything.
 */
describe('E2E paginated envelope', () => {
  let cookies: string[] = []
  let rowsPath = ''

  beforeAll(async () => {
    await resetTableSuite({ dynamic: true })
    const master = await createAuthenticatedUser()
    cookies = master.cookies
    for (const index of [1, 2, 3])
      await createAuthenticatedUserInGroup({
        groupSlug: `pagina-${index}`,
        groupName: `Pagina ${index}`,
        permissionSlugs: [],
        email: `pagina-${index}@lowcodejs.test`,
      })
    const table = await provisionTable(cookies, 'Paginada')
    for (const name of ['Beta', 'Gama', 'Delta', 'Epsilon']) {
      await provisionTable(cookies, name)
    }
    for (let index = 0; index < 7; index++)
      await addRow(cookies, table.slug, { nome: `linha ${index}` })
    for (const name of ['Menu A', 'Menu B', 'Menu C'])
      await createMenu(cookies, { name, type: 'SEPARATOR' })
    rowsPath = `/tables/${table.slug}/rows/paginated`
  })

  function list(
    path: string,
    query: Record<string, string | number>,
  ): supertest.Test {
    const search = new URLSearchParams(
      Object.entries(query).map(([key, value]) => [key, String(value)]),
    )
    return supertest(kernel.server)
      .get(`${path}?${search.toString()}`)
      .set('Cookie', cookies)
  }

  function lists(): string[] {
    return [
      '/users/paginated',
      '/user-group/paginated',
      '/tables/paginated',
      rowsPath,
      '/menu/paginated',
      '/logs/paginated',
      '/error-logs/paginated',
      '/notifications/paginated',
    ]
  }

  function expectMeta(
    meta: PaginationMeta,
    perPage: number,
    page: number,
    where: string,
  ): void {
    expect(meta.perPage, where).toBe(perPage)
    expect(meta.page, where).toBe(page)
    expect(meta.lastPage, where).toBe(
      Math.max(1, Math.ceil(meta.total / perPage)),
    )
    expect(meta.firstPage, where).toBe(Math.min(meta.total, 1))
  }

  it('meta follows the formula; perPage out of range 422; past the end comes empty', async () => {
    for (const path of lists()) {
      const first = await list(path, { page: 1, perPage: 3 })
      expect(first.statusCode, path).toBe(200)
      expectMeta(first.body.meta, 3, 1, path)
      for (const perPage of [0, 101]) {
        const invalid = await list(path, { perPage })
        expect(invalid.statusCode, `${path} perPage=${perPage}`).toBe(422)
      }
      const beyond = await list(path, {
        page: first.body.meta.lastPage + 5,
        perPage: 3,
      })
      expect(beyond.body.data, `${path} alem do fim`).toEqual([])
      expectMeta(beyond.body.meta, 3, first.body.meta.lastPage + 5, path)
    }
  })

  it('the pages add up to the total without repeating', async () => {
    const cases: Array<[string, Record<string, string>, number]> = [
      ['/user-group/paginated', { 'order-created-at': 'asc' }, 2],
      ['/tables/paginated', { 'order-created-at': 'asc' }, 2],
      [rowsPath, {}, 2],
    ]

    for (const [path, order, perPage] of cases) {
      const first = await list(path, { ...order, perPage, page: 1 })
      const seen: string[] = []
      for (let page = 1; page <= first.body.meta.lastPage; page++) {
        const response = await list(path, { ...order, perPage, page })
        seen.push(...response.body.data.map((item: Listed) => item._id))
      }
      expect(seen.length, path).toBe(first.body.meta.total)
      expect(new Set(seen).size, path).toBe(seen.length)
    }
  })

  it('creation order ascends in asc and descends in desc, with an ISO date', async () => {
    const paths = [
      '/tables/paginated',
      '/user-group/paginated',
      '/users/paginated',
    ]

    for (const path of paths) {
      const asc = await list(path, { 'order-created-at': 'asc', perPage: 20 })
      const desc = await list(path, { 'order-created-at': 'desc', perPage: 20 })
      const up: string[] = asc.body.data.map((item: Listed) =>
        String(item.createdAt),
      )
      const down: string[] = desc.body.data.map((item: Listed) =>
        String(item.createdAt),
      )

      expect(up, path).toEqual([...up].sort())
      expect(down, path).toEqual([...down].sort().reverse())
      for (const value of up)
        expect(value).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)
    }
  })

  it('search with a regex metacharacter neither breaks nor matches everything', async () => {
    const everyone = await list('/users/paginated', { perPage: 1 })
    const paths = [
      '/users/paginated',
      '/tables/paginated',
      '/user-group/paginated',
      '/menu/paginated',
      rowsPath,
    ]

    for (const search of ['.*', '(', '\\', '[a-z]+', '$where']) {
      for (const path of paths) {
        const response = await list(path, { search, perPage: 5 })
        expect(response.statusCode, `${path} search=${search}`).toBe(200)
        if (path === '/users/paginated')
          expect(response.body.meta.total, search).toBeLessThan(
            everyone.body.meta.total,
          )
      }
    }
  })
})
