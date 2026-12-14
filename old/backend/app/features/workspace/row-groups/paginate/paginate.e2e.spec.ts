import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { provisionItemsRow } from '#tests/table-api-fixtures'
import { seedGroupRow } from '#tests/table-seed-fixtures'

const MISSING_ID = '507f1f77bcf86cd799439011'

describe('E2E Row Group Paginated Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('GET /tables/:slug/rows/:rowId/groups/:groupSlug/paginated', () => {
    it('pages the items with meta.total of all', async () => {
      const { cookies, base } = await seedGroupRow([
        { descricao: 'Parafuso' },
        { descricao: 'Porca' },
        { descricao: 'Arruela' },
      ])

      const response = await supertest(kernel.server)
        .get(`${base}/paginated?page=2&perPage=2`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.meta.total).toBe(3)
      expect(response.body.data).toHaveLength(1)
      expect(itemAt(response.body.data, 0)).toMatchObject({
        descricao: 'Arruela',
      })
    })

    it('ignores slug, rowId and groupSlug in the query string', async () => {
      const { cookies, base } = await seedGroupRow([{ descricao: 'Parafuso' }])

      // The middleware authorized the route's table; the query must not
      // point the read at another table, row or group.
      const response = await supertest(kernel.server)
        .get(`${base}/paginated`)
        .query({ slug: 'outra-tabela', rowId: MISSING_ID, groupSlug: 'outro' })
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.meta.total).toBe(1)
      expect(itemAt(response.body.data, 0)).toMatchObject({
        descricao: 'Parafuso',
      })
    })

    it('404 ROW_NOT_FOUND for a non-existent row', async () => {
      const { cookies } = await seedGroupRow()

      const response = await supertest(kernel.server)
        .get(`/tables/pedidos/rows/${MISSING_ID}/groups/itens/paginated`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('ROW_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { base } = await seedGroupRow()
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get(`${base}/paginated`)
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const { base } = await seedGroupRow()

      const response = await supertest(kernel.server).get(`${base}/paginated`)

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The item pagination of the API suite (ROW-13): coherent meta, perPage
 * cap and search.
 */
describe('E2E Row Group Paginated rules', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('pages with a coherent meta, applies search and refuses perPage above 100', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { base } = await provisionItemsRow(cookies)
    await supertest(kernel.server)
      .post(base)
      .set('Cookie', cookies)
      .send({ descricao: 'alfa' })
      .expect(201)
    const page = (query: Record<string, string | number>): supertest.Test =>
      supertest(kernel.server)
        .get(`${base}/paginated`)
        .query(query)
        .set('Cookie', cookies)

    const first = await page({ page: 1, perPage: 1 })
    const searched = await page({ search: 'alfa' })
    const tooMany = await page({ perPage: 101 })

    expect(first.body.meta).toMatchObject({
      total: 2,
      perPage: 1,
      page: 1,
      lastPage: 2,
    })
    expect(first.body.data).toHaveLength(1)
    expect(searched.body.meta.total).toBe(1)
    expect(tooMany.statusCode).toBe(422)
    expect(tooMany.body.code).toBe('VALIDATION_ERROR')
  })
})
