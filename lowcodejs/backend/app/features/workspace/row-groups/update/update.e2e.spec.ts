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

describe('E2E Row Group Update Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('PATCH /tables/:slug/rows/:rowId/groups/:groupSlug/:itemId', () => {
    it('changes only the item: the other item and the parent row stay as they were', async () => {
      const { cookies, base, table, rowId, itemIds } = await seedGroupRow([
        { descricao: 'Parafuso', quantidade: '10' },
        { descricao: 'Porca', quantidade: '20' },
      ])

      const response = await supertest(kernel.server)
        .patch(`${base}/${itemAt(itemIds, 0)}`)
        .set('Cookie', cookies)
        .send({ descricao: 'Parafuso M6' })

      expect(response.statusCode).toBe(200)
      expect(response.body.descricao).toBe('Parafuso M6')

      const stored = await (await rowCollection(table)).findOne({ _id: rowId })
      expect(stored?.titulo).toBe('Pedido 1')
      expect(
        stored?.itens.map((item: { descricao: string }) => item.descricao),
      ).toEqual(['Parafuso M6', 'Porca'])
      expect(stored?.itens[0].updatedAt.getTime()).toBeGreaterThan(
        stored?.itens[0].createdAt.getTime(),
      )
    })

    it('404 ITEM_NOT_FOUND for an item the row does not have', async () => {
      const { cookies, base } = await seedGroupRow()

      const response = await supertest(kernel.server)
        .patch(`${base}/${MISSING_ID}`)
        .set('Cookie', cookies)
        .send({ descricao: 'x' })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('ITEM_NOT_FOUND')
    })

    it('404 GROUP_NOT_FOUND for a group the table does not have', async () => {
      const { cookies, rowId, itemIds } = await seedGroupRow([
        { descricao: 'x' },
      ])

      const response = await supertest(kernel.server)
        .patch(
          `/tables/pedidos/rows/${rowId}/groups/inexistente/${itemAt(itemIds, 0)}`,
        )
        .set('Cookie', cookies)
        .send({ descricao: 'y' })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('GROUP_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { base, itemIds } = await seedGroupRow([{ descricao: 'x' }])
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .patch(`${base}/${itemAt(itemIds, 0)}`)
        .set('Cookie', outsider.cookies)
        .send({ descricao: 'y' })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const { base, itemIds } = await seedGroupRow([{ descricao: 'x' }])

      const response = await supertest(kernel.server)
        .patch(`${base}/${itemAt(itemIds, 0)}`)
        .send({ descricao: 'y' })

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Row Group Update refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and writes nothing', async () => {
    const viewer = await createTableViewer([TABLE_PERMISSION.UPDATE_ROW])
    const { base, table, rowId, itemIds } = await seedGroupRow(
      [{ descricao: 'Parafuso' }],
      viewer.permissions,
    )
    expect(itemIds).toHaveLength(1)

    const response = await supertest(kernel.server)
      .patch(`${base}/${itemAt(itemIds, 0)}`)
      .set('Cookie', viewer.cookies)
      .send({ descricao: 'Trocado' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    const stored = await (await rowCollection(table)).findOne({ _id: rowId })
    expect(stored?.itens[0].descricao).toBe('Parafuso')
  })
})

/**
 * The item edit of the API suite (ROW-13): a partial merge that preserves
 * createdAt and advances updatedAt, revalidated format and the CONTRIBUTOR out
 * of someone else's row.
 */
describe('E2E Row Group Update rules', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('does a partial merge, preserves createdAt, advances updatedAt and refuses an invalid format', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { table, rowId, itemId, base } = await provisionItemsRow(cookies)
    const before = await supertest(kernel.server)
      .get(`${base}/${itemId}`)
      .set('Cookie', cookies)
    await new Promise((resolve) => setTimeout(resolve, 20))

    const merged = await supertest(kernel.server)
      .patch(`${base}/${itemId}`)
      .set('Cookie', cookies)
      .send({ qtd: '5' })
    const invalid = await supertest(kernel.server)
      .patch(`${base}/${itemId}`)
      .set('Cookie', cookies)
      .send({ qtd: 'x' })
    const parent = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/${rowId}`)
      .set('Cookie', cookies)

    expect(merged.statusCode).toBe(200)
    expect(merged.body).toMatchObject({ qtd: '5', descricao: 'do dono' })
    expect(merged.body.createdAt).toBe(before.body.createdAt)
    expect(new Date(merged.body.updatedAt).getTime()).toBeGreaterThan(
      new Date(before.body.updatedAt).getTime(),
    )
    expect(parent.body.nome).toBe('com itens')
    expect(invalid.statusCode).toBe(422)
    expect(invalid.body.code).toBe('VALIDATION_ERROR')
  })

  it('CONTRIBUTOR does not edit an item of a foreign row', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { table, itemId, base } = await provisionItemsRow(cookies)

    const response = await supertest(kernel.server)
      .patch(`${base}/${itemId}`)
      .set('Cookie', table.actors.contributor.cookies)
      .send({ descricao: 'c' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('OWN_ROW_ONLY')
  })
})

/**
 * `_standards/backend.md` §4.6: a row the actor cannot read answers exactly as a
 * missing one, before any 403/409 that would confirm it exists.
 */
describe('E2E Row Group Update on a row the actor cannot read', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 ROW_NOT_FOUND to a member with UPDATE_ROW outside the private channel', async () => {
    const { outsider, rowId } = await seedUnreadableRow([
      TABLE_PERMISSION.UPDATE_ROW,
    ])

    const response = await supertest(kernel.server)
      .patch(
        `/tables/canais/rows/${rowId}/groups/mensagens/507f1f77bcf86cd799439011`,
      )
      .set('Cookie', outsider)
      .send({ texto: 'Invasor' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })
})
