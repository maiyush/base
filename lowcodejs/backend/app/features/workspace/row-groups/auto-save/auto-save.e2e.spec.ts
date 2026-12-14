import { TABLE_PERMISSION } from '@lowcodejs/shared'
import { FIELD_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { provisionItemsRow } from '#tests/table-api-fixtures'
import { seedUnreadableRow } from '#tests/table-seed-fixtures'
import {
  rowCollection,
  seedGroupRow,
  seedGroupTable,
} from '#tests/table-seed-fixtures'

const MISSING_ID = '507f1f77bcf86cd799439011'

describe('E2E Row Group Auto Save Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('PATCH /tables/:slug/rows/:rowId/groups/:groupSlug/auto-save', () => {
    it('a draft without _id becomes a new item with _id', async () => {
      const { cookies, base, table, rowId } = await seedGroupRow([
        { descricao: 'Parafuso' },
      ])

      const response = await supertest(kernel.server)
        .patch(`${base}/auto-save`)
        .set('Cookie', cookies)
        .send({ descricao: 'Arruela' })

      expect(response.statusCode).toBe(201)
      expect(response.body._id).toMatch(/^[0-9a-f]{24}$/)
      const stored = await (await rowCollection(table)).findOne({ _id: rowId })
      expect(
        stored?.itens.map((item: { descricao: string }) => item.descricao),
      ).toEqual(['Parafuso', 'Arruela'])
    })

    it('a draft with ?_id writes over the existing item', async () => {
      const { cookies, base, table, rowId, itemIds } = await seedGroupRow([
        { descricao: 'Parafuso' },
      ])

      const response = await supertest(kernel.server)
        .patch(`${base}/auto-save?_id=${itemAt(itemIds, 0)}`)
        .set('Cookie', cookies)
        .send({ descricao: 'Parafuso M8' })

      // The controller answers 201 on both paths (create and update).
      expect(response.statusCode).toBe(201)
      const stored = await (await rowCollection(table)).findOne({ _id: rowId })
      expect(
        stored?.itens.map((item: { descricao: string }) => item.descricao),
      ).toEqual(['Parafuso M8'])
    })

    it('a published item stays published after the auto-save', async () => {
      // The real group carries the natives (`FIELD_GROUP_NATIVE_LIST`), and the
      // item `status` is only written with the field in the group `_schema`.
      const { cookies, table } = await seedGroupTable('pedidos', [
        { name: 'Descrição', slug: 'descricao' },
        { name: 'Status', slug: 'status', type: FIELD_TYPE.STATUS },
      ])
      const created = await supertest(kernel.server)
        .post('/tables/pedidos/rows')
        .set('Cookie', cookies)
        .send({ titulo: 'Pedido 1' })
      const rowId = String(created.body._id)
      const base = `/tables/pedidos/rows/${rowId}/groups/itens`
      const item = await supertest(kernel.server)
        .post(base)
        .set('Cookie', cookies)
        .send({ descricao: 'Parafuso' })
      // The create route publishes the item.
      const rows = await rowCollection(table)
      expect((await rows.findOne({ _id: rowId }))?.itens[0].status).toBe(
        'published',
      )

      const response = await supertest(kernel.server)
        .patch(`${base}/auto-save?_id=${String(item.body._id)}`)
        .set('Cookie', cookies)
        .send({ descricao: 'Parafuso M8' })

      expect(response.statusCode, JSON.stringify(response.body)).toBe(201)
      const stored = await rows.findOne({ _id: rowId })
      expect(stored?.itens[0].descricao).toBe('Parafuso M8')
      expect(stored?.itens[0].status).toBe('published')
    })

    it('404 ITEM_NOT_FOUND for a ?_id the row does not have', async () => {
      const { cookies, base } = await seedGroupRow()

      const response = await supertest(kernel.server)
        .patch(`${base}/auto-save?_id=${MISSING_ID}`)
        .set('Cookie', cookies)
        .send({ descricao: 'x' })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('ITEM_NOT_FOUND')
    })

    it('404 ROW_NOT_FOUND for a non-existent row', async () => {
      const { cookies } = await seedGroupRow()

      const response = await supertest(kernel.server)
        .patch(`/tables/pedidos/rows/${MISSING_ID}/groups/itens/auto-save`)
        .set('Cookie', cookies)
        .send({ descricao: 'x' })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('ROW_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { base } = await seedGroupRow()
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .patch(`${base}/auto-save`)
        .set('Cookie', outsider.cookies)
        .send({ descricao: 'x' })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const { base } = await seedGroupRow()

      const response = await supertest(kernel.server)
        .patch(`${base}/auto-save`)
        .send({ descricao: 'x' })

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The item draft of the API suite (ROW-13): is born draft, refuses a malformed id
 * and an invalid format, and the CONTRIBUTOR does not store it on someone else's row.
 */
describe('E2E Row Group Auto-Save rules', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('born draft; malformed id and invalid format 422; CONTRIBUTOR on a foreign row 403', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { table, base } = await provisionItemsRow(cookies)
    const save = (
      who: string[],
      query: Record<string, string>,
      body: Record<string, unknown>,
    ): supertest.Test =>
      supertest(kernel.server)
        .patch(`${base}/auto-save`)
        .query(query)
        .set('Cookie', who)
        .send(body)

    const draft = await save(cookies, {}, { descricao: 'rasc' })
    const malformed = await save(cookies, { _id: 'abc' }, { qtd: '1' })
    const invalid = await save(cookies, {}, { qtd: 'x' })
    const byContributor = await save(
      table.actors.contributor.cookies,
      {},
      { descricao: 'c' },
    )

    expect(draft.statusCode).toBe(201)
    expect(String(draft.body.status).toLowerCase()).toBe('draft')
    for (const refused of [malformed, invalid]) {
      expect(refused.statusCode).toBe(422)
      expect(refused.body.code).toBe('VALIDATION_ERROR')
    }
    expect(byContributor.statusCode).toBe(403)
    expect(byContributor.body.code).toBe('OWN_ROW_ONLY')
  })
})

/**
 * `_standards/backend.md` §4.6: a row the actor cannot read answers exactly as a
 * missing one, before any 403/409 that would confirm it exists.
 */
describe('E2E Row Group Auto-save on a row the actor cannot read', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 ROW_NOT_FOUND to a member with UPDATE_ROW outside the private channel', async () => {
    const { outsider, rowId } = await seedUnreadableRow([
      TABLE_PERMISSION.UPDATE_ROW,
    ])

    const response = await supertest(kernel.server)
      .patch(`/tables/canais/rows/${rowId}/groups/mensagens/auto-save`)
      .set('Cookie', outsider)
      .send({ texto: 'Invasor' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })
})
