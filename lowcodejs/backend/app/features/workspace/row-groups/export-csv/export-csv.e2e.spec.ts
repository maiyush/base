import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { provisionItemsRow } from '#tests/table-api-fixtures'
import { seedGroupRow } from '#tests/table-seed-fixtures'

const MISSING_ID = '507f1f77bcf86cd799439011'

describe('E2E Row Group Export CSV Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('GET /tables/:slug/rows/:rowId/groups/:groupSlug/exports/csv', () => {
    it('exports the group items to CSV', async () => {
      const { cookies, base } = await seedGroupRow([
        { descricao: 'Parafuso', quantidade: '10' },
        { descricao: 'Porca', quantidade: '20' },
      ])

      const response = await supertest(kernel.server)
        .get(`${base}/exports/csv`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.headers['content-type']).toMatch(/text\/csv/)
      expect(response.text).toContain('Parafuso')
      expect(response.text).toContain('Porca')
    })

    it('404 ROW_NOT_FOUND for a non-existent row', async () => {
      const { cookies } = await seedGroupRow()

      const response = await supertest(kernel.server)
        .get(`/tables/pedidos/rows/${MISSING_ID}/groups/itens/exports/csv`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { base } = await seedGroupRow()
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get(`${base}/exports/csv`)
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const { base } = await seedGroupRow()

      const response = await supertest(kernel.server).get(`${base}/exports/csv`)

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The items CSV of the API suite (ROW-13): the header carries the subfield and the
 * subfield password does not come out as a hash.
 */
describe('E2E Row Group Export CSV rules', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('carries the subfield in the header and does not leak the password hash', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { base } = await provisionItemsRow(cookies)

    const response = await supertest(kernel.server)
      .get(`${base}/exports/csv`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(response.headers['content-type']).toContain('text/csv')
    expect(response.text).toContain('Descricao')
    expect(response.text).not.toMatch(/\$2[aby]\$/)
  })
})
