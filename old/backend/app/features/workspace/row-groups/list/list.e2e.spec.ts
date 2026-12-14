import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { provisionItemsRow } from '#tests/table-api-fixtures'
import { seedForumTable, seedGroupRow } from '#tests/table-seed-fixtures'

const MISSING_ID = '507f1f77bcf86cd799439011'

describe('E2E Row Group List Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('GET /tables/:slug/rows/:rowId/groups/:groupSlug', () => {
    it('lists the group items in creation order', async () => {
      const { cookies, base } = await seedGroupRow([
        { descricao: 'Parafuso', quantidade: '10' },
        { descricao: 'Porca', quantidade: '20' },
      ])

      const response = await supertest(kernel.server)
        .get(base)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(
        response.body.map((item: { descricao: string }) => item.descricao),
      ).toEqual(['Parafuso', 'Porca'])
    })

    /**
     * The private channel rule held on the rows listing and on the message
     * endpoint, but not on the generic group routes: whoever was not a member read
     * the whole `GET /rows/:id/groups/mensagens` of the private channel.
     */
    it('private channel messages do not come out through the generic group route', async () => {
      const { cookies, rowId } = await seedForumTable({ members: true })
      const outsider = await createAuthenticatedUser()

      const own = await supertest(kernel.server)
        .get(`/tables/canais/rows/${rowId}/groups/mensagens`)
        .set('Cookie', cookies)
      expect(own.statusCode).toBe(200)

      const foreign = await supertest(kernel.server)
        .get(`/tables/canais/rows/${rowId}/groups/mensagens`)
        .set('Cookie', outsider.cookies)
      expect(foreign.statusCode).toBe(404)
    })

    it('404 ROW_NOT_FOUND for a non-existent row', async () => {
      const { cookies } = await seedGroupRow()

      const response = await supertest(kernel.server)
        .get(`/tables/pedidos/rows/${MISSING_ID}/groups/itens`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('ROW_NOT_FOUND')
    })

    it('404 GROUP_NOT_FOUND for a group the table does not have', async () => {
      const { cookies, rowId } = await seedGroupRow()

      const response = await supertest(kernel.server)
        .get(`/tables/pedidos/rows/${rowId}/groups/inexistente`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('GROUP_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { base } = await seedGroupRow()
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get(base)
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const { base } = await seedGroupRow()

      const response = await supertest(kernel.server).get(base)

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The items listing of the API suite (ROW-13): returns the list, the VIEWER reads,
 * the row in the trash vanishes, and the eight item routes refuse the same way
 * a non-existent group and a non-existent or malformed row.
 */
const MISSING_ROW = '507f1f77bcf86cd799439011'

describe('E2E Row Group List rules', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('returns the list to the VIEWER and 404 ROW_NOT_FOUND with the row in the trash', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { table, rowId, itemId, base } = await provisionItemsRow(cookies)

    const byViewer = await supertest(kernel.server)
      .get(base)
      .set('Cookie', table.actors.viewer.cookies)
    await supertest(kernel.server)
      .patch(`/tables/${table.slug}/rows/${rowId}/archive`)
      .set('Cookie', cookies)
      .expect(200)
    const trashed = await supertest(kernel.server)
      .get(base)
      .set('Cookie', cookies)

    expect(byViewer.statusCode).toBe(200)
    expect(byViewer.body.map((item: { _id: string }) => item._id)).toContain(
      itemId,
    )
    expect(trashed.statusCode).toBe(404)
    expect(trashed.body.code).toBe('ROW_NOT_FOUND')
  })

  it('the eight item routes: non-existent group 404 GROUP_NOT_FOUND, non-existent row 404 ROW_NOT_FOUND', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { table, rowId, itemId } = await provisionItemsRow(cookies)
    const routes: Array<['get' | 'post' | 'patch' | 'delete', string]> = [
      ['get', ''],
      ['post', ''],
      ['patch', '/auto-save'],
      ['get', '/exports/csv'],
      ['get', '/paginated'],
      ['get', `/${itemId}`],
      ['patch', `/${itemId}`],
      ['delete', `/${itemId}`],
    ]
    const rows = `/tables/${table.slug}/rows`

    const agent = supertest(kernel.server)
    for (const [method, suffix] of routes) {
      const call = (path: string): supertest.Test =>
        agent[method](path).set('Cookie', cookies).send({ descricao: 'x' })
      const noGroup = await call(`${rows}/${rowId}/groups/naoexiste${suffix}`)
      const noRow = await call(`${rows}/${MISSING_ROW}/groups/itens${suffix}`)

      expect(noGroup.statusCode, `${method} ${suffix}`).toBe(404)
      expect(noGroup.body.code).toBe('GROUP_NOT_FOUND')
      expect(noRow.statusCode, `${method} ${suffix}`).toBe(404)
      expect(noRow.body.code).toBe('ROW_NOT_FOUND')
    }
  })
})
