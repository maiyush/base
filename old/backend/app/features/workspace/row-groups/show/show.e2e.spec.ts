import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { provisionItemsRow } from '#tests/table-api-fixtures'
import { seedGroupRow } from '#tests/table-seed-fixtures'

const MISSING_ID = '507f1f77bcf86cd799439011'

describe('E2E Row Group Show Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('GET /tables/:slug/rows/:rowId/groups/:groupSlug/:itemId', () => {
    it('shows the group item', async () => {
      const { cookies, base, itemIds } = await seedGroupRow([
        { descricao: 'Parafuso', quantidade: '10' },
      ])

      const response = await supertest(kernel.server)
        .get(`${base}/${itemAt(itemIds, 0)}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.descricao).toBe('Parafuso')
    })

    it('404 ITEM_NOT_FOUND for an item the row does not have', async () => {
      const { cookies, base } = await seedGroupRow()

      const response = await supertest(kernel.server)
        .get(`${base}/${MISSING_ID}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('ITEM_NOT_FOUND')
    })

    it('404 ROW_NOT_FOUND for a non-existent row', async () => {
      const { cookies, itemIds } = await seedGroupRow([{ descricao: 'x' }])

      const response = await supertest(kernel.server)
        .get(
          `/tables/pedidos/rows/${MISSING_ID}/groups/itens/${itemAt(itemIds, 0)}`,
        )
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('ROW_NOT_FOUND')
    })

    // F2-14: `:rowId` was free text and the malformed id reached the row's
    // `findOne`; now it is 422 at the edge, like the `:_id` of the row routes.
    it('422 for a `rowId` that is not an ObjectId', async () => {
      const { cookies, itemIds } = await seedGroupRow([{ descricao: 'x' }])

      const response = await supertest(kernel.server)
        .get(`/tables/pedidos/rows/nao-e-id/groups/itens/${itemAt(itemIds, 0)}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { base, itemIds } = await seedGroupRow([{ descricao: 'x' }])
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get(`${base}/${itemAt(itemIds, 0)}`)
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const { base, itemIds } = await seedGroupRow([{ descricao: 'x' }])

      const response = await supertest(kernel.server).get(
        `${base}/${itemAt(itemIds, 0)}`,
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The item read of the API suite (ROW-13): a malformed item id is not
 * found.
 */
describe('E2E Row Group Show rules', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('an item with a malformed id answers 404 ITEM_NOT_FOUND', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { base } = await provisionItemsRow(cookies)

    const response = await supertest(kernel.server)
      .get(`${base}/abc`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ITEM_NOT_FOUND')
  })
})
