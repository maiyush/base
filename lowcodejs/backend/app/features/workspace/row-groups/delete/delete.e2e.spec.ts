import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createOutsider,
  createTableViewer,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { provisionItemsRow } from '#tests/table-api-fixtures'
import { seedUnreadableRow } from '#tests/table-seed-fixtures'
import { rowCollection, seedGroupRow } from '#tests/table-seed-fixtures'

const MISSING_ID = '507f1f77bcf86cd799439011'

describe('E2E Row Group Delete Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('DELETE /tables/:slug/rows/:rowId/groups/:groupSlug/:itemId', () => {
    it('deletes only the requested item', async () => {
      const { cookies, base, table, rowId, itemIds } = await seedGroupRow([
        { descricao: 'Parafuso' },
        { descricao: 'Porca' },
      ])
      const itemId = itemAt(itemIds, 0)

      const response = await supertest(kernel.server)
        .delete(`${base}/${itemId}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(204)
      const stored = await (await rowCollection(table)).findOne({ _id: rowId })
      expect(
        stored?.itens.map((item: { descricao: string }) => item.descricao),
      ).toEqual(['Porca'])

      const gone = await supertest(kernel.server)
        .get(`${base}/${itemId}`)
        .set('Cookie', cookies)
      expect(gone.statusCode).toBe(404)
    })

    it('404 ITEM_NOT_FOUND for an item the row does not have', async () => {
      const { cookies, base } = await seedGroupRow()

      const response = await supertest(kernel.server)
        .delete(`${base}/${MISSING_ID}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('ITEM_NOT_FOUND')
    })

    it('404 ROW_NOT_FOUND for a non-existent row', async () => {
      const { cookies, itemIds } = await seedGroupRow([{ descricao: 'x' }])

      const response = await supertest(kernel.server)
        .delete(
          `/tables/pedidos/rows/${MISSING_ID}/groups/itens/${itemAt(itemIds, 0)}`,
        )
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('ROW_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { base, itemIds } = await seedGroupRow([{ descricao: 'x' }])
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .delete(`${base}/${itemAt(itemIds, 0)}`)
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const { base, itemIds } = await seedGroupRow([{ descricao: 'x' }])

      const response = await supertest(kernel.server).delete(
        `${base}/${itemAt(itemIds, 0)}`,
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Row Group Delete refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and writes nothing', async () => {
    const viewer = await createTableViewer([TABLE_PERMISSION.REMOVE_ROW])
    const { base, table, rowId, itemIds } = await seedGroupRow(
      [{ descricao: 'Parafuso' }],
      viewer.permissions,
    )
    expect(itemIds).toHaveLength(1)

    const response = await supertest(kernel.server)
      .delete(`${base}/${itemAt(itemIds, 0)}`)
      .set('Cookie', viewer.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    const stored = await (await rowCollection(table)).findOne({ _id: rowId })
    expect(stored?.itens).toHaveLength(1)
  })
})

/**
 * The item deletion of the API suite (ROW-13): it vanishes for good and the CONTRIBUTOR
 * does not delete an item of someone else's row.
 */
describe('E2E Row Group Delete rules', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('deletes only once; CONTRIBUTOR on a foreign row 403', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { table, itemId, base } = await provisionItemsRow(cookies)
    const remove = (who: string[]): supertest.Test =>
      supertest(kernel.server).delete(`${base}/${itemId}`).set('Cookie', who)

    const byContributor = await remove(table.actors.contributor.cookies)
    const deleted = await remove(cookies)
    const again = await remove(cookies)

    expect(byContributor.statusCode).toBe(403)
    expect(byContributor.body.code).toBe('OWN_ROW_ONLY')
    expect(deleted.statusCode).toBe(204)
    expect(again.statusCode).toBe(404)
    expect(again.body.code).toBe('ITEM_NOT_FOUND')
  })
})

/**
 * `_standards/backend.md` §4.6: a row the actor cannot read answers exactly as a
 * missing one, before any 403/409 that would confirm it exists.
 */
describe('E2E Row Group Delete on a row the actor cannot read', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 ROW_NOT_FOUND to a member with REMOVE_ROW outside the private channel', async () => {
    const { outsider, rowId } = await seedUnreadableRow([
      TABLE_PERMISSION.REMOVE_ROW,
    ])

    const response = await supertest(kernel.server)
      .delete(
        `/tables/canais/rows/${rowId}/groups/mensagens/507f1f77bcf86cd799439011`,
      )
      .set('Cookie', outsider)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })
})
