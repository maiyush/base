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
import {
  addField,
  addGroupField,
  NOBODY_FIELD_PERMISSIONS,
  provisionItemsRow,
} from '#tests/table-api-fixtures'
import { seedUnreadableRow } from '#tests/table-seed-fixtures'
import { rowCollection, seedGroupRow } from '#tests/table-seed-fixtures'

const MISSING_ID = '507f1f77bcf86cd799439011'

describe('E2E Row Group Create Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('POST /tables/:slug/rows/:rowId/groups/:groupSlug', () => {
    it('creates the item with its own _id inside the parent row', async () => {
      const { cookies, base, table, rowId } = await seedGroupRow()

      const response = await supertest(kernel.server)
        .post(base)
        .set('Cookie', cookies)
        .send({ descricao: 'Parafuso', quantidade: '10' })

      expect(response.statusCode).toBe(201)
      expect(response.body.descricao).toBe('Parafuso')
      expect(response.body._id).toMatch(/^[0-9a-f]{24}$/)
      const stored = await (await rowCollection(table)).findOne({ _id: rowId })
      expect(stored?.titulo).toBe('Pedido 1')
      expect(stored?.itens).toHaveLength(1)
    })

    it('items created at the same time all stay, none overwrites the other', async () => {
      const { cookies, base } = await seedGroupRow()

      // Each item is a read-modify-write of the group array: without serializing, the
      // last to write returned the array read before the others.
      const responses = await Promise.all(
        ['a', 'b', 'c', 'd', 'e'].map((description) =>
          supertest(kernel.server)
            .post(base)
            .set('Cookie', cookies)
            .send({ descricao: description, quantidade: '1' }),
        ),
      )
      for (const response of responses) expect(response.statusCode).toBe(201)

      const listed = await supertest(kernel.server)
        .get(base)
        .set('Cookie', cookies)
      const descriptions: Array<string> = listed.body.map(
        (item: { descricao: string }) => item.descricao,
      )
      expect(descriptions.sort()).toEqual(['a', 'b', 'c', 'd', 'e'])
    })

    it('404 GROUP_NOT_FOUND for a group the table does not have', async () => {
      const { cookies, rowId } = await seedGroupRow()

      const response = await supertest(kernel.server)
        .post(`/tables/pedidos/rows/${rowId}/groups/inexistente`)
        .set('Cookie', cookies)
        .send({ descricao: 'x' })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('GROUP_NOT_FOUND')
    })

    it('404 ROW_NOT_FOUND for a non-existent row', async () => {
      const { cookies } = await seedGroupRow()

      const response = await supertest(kernel.server)
        .post(`/tables/pedidos/rows/${MISSING_ID}/groups/itens`)
        .set('Cookie', cookies)
        .send({ descricao: 'x' })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('ROW_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { base } = await seedGroupRow()
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .post(base)
        .set('Cookie', outsider.cookies)
        .send({ descricao: 'x' })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const { base } = await seedGroupRow()

      const response = await supertest(kernel.server)
        .post(base)
        .send({ descricao: 'x' })

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Row Group Create refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and writes nothing', async () => {
    const viewer = await createTableViewer([TABLE_PERMISSION.CREATE_ROW])
    const { base, table, rowId, itemIds } = await seedGroupRow(
      [{ descricao: 'Parafuso' }],
      viewer.permissions,
    )
    expect(itemIds).toHaveLength(1)

    const response = await supertest(kernel.server)
      .post(base)
      .set('Cookie', viewer.cookies)
      .send({ descricao: 'Novo' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    const stored = await (await rowCollection(table)).findOne({ _id: rowId })
    expect(stored?.itens).toHaveLength(1)
  })
})

/**
 * The group item of the API suite (ROW-13) over the table created through the route:
 * is born published with the actor as creator, goes through the subfield
 * rules, respects the profile and the hidden group does not exist for whoever does not see it.
 */
describe('E2E Row Group Create rules', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('born published with the actor creator; required, format, native, list body and NOT_EMPTY 422', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table, base } = await provisionItemsRow(cookies)
    await addGroupField(cookies, table.slug, 'itens', {
      name: 'Obs',
      type: 'TEXT_SHORT',
      validations: [{ rule: 'NOT_EMPTY', config: {} }],
    })
    const post = (body: object): supertest.Test =>
      supertest(kernel.server).post(base).set('Cookie', cookies).send(body)

    const created = await post({ descricao: 'novo', qtd: '3', obs: 'ok' })
    const refused = [
      await post({ qtd: '1', obs: 'ok' }),
      await post({ descricao: 'x', qtd: 'x', obs: 'ok' }),
      await post({ descricao: 'x', obs: 'ok', creator: user._id }),
      await post([1]),
      await post({ descricao: 'x', obs: '' }),
    ]

    expect(created.statusCode).toBe(201)
    expect(created.body.creator._id ?? created.body.creator).toBe(user._id)
    expect(String(created.body.status).toLowerCase()).toBe('published')
    for (const response of refused) {
      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    }
  })

  it('CONTRIBUTOR does not create an item on a foreign row', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { table, base } = await provisionItemsRow(cookies)

    const response = await supertest(kernel.server)
      .post(base)
      .set('Cookie', table.actors.contributor.cookies)
      .send({ descricao: 'intruso' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('OWN_ROW_ONLY')
  })

  it('a hidden group answers 404 GROUP_NOT_FOUND to whoever does not see it, and the owner reads it', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { table, rowId } = await provisionItemsRow(cookies)
    await addField(cookies, table.slug, {
      name: 'Oculto',
      type: 'FIELD_GROUP',
      multiple: true,
      permissions: NOBODY_FIELD_PERMISSIONS,
    })
    await addGroupField(cookies, table.slug, 'oculto', {
      name: 'Nota Interna',
      type: 'TEXT_SHORT',
    })
    const hidden = `/tables/${table.slug}/rows/${rowId}/groups/oculto`
    const { editor } = table.actors

    const read = await supertest(kernel.server)
      .get(hidden)
      .set('Cookie', editor.cookies)
    const write = await supertest(kernel.server)
      .post(hidden)
      .set('Cookie', editor.cookies)
      .send({ 'nota-interna': 'y' })
    const owner = await supertest(kernel.server)
      .get(hidden)
      .set('Cookie', cookies)

    for (const response of [read, write]) {
      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('GROUP_NOT_FOUND')
    }
    expect(owner.statusCode).toBe(200)
  })
})

/**
 * `_standards/backend.md` §4.6: a row the actor cannot read answers exactly as a
 * missing one, before any 403/409 that would confirm it exists.
 */
describe('E2E Row Group Create on a row the actor cannot read', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 ROW_NOT_FOUND to a member with CREATE_ROW outside the private channel', async () => {
    const { outsider, rowId } = await seedUnreadableRow([
      TABLE_PERMISSION.CREATE_ROW,
    ])

    const response = await supertest(kernel.server)
      .post(`/tables/canais/rows/${rowId}/groups/mensagens`)
      .set('Cookie', outsider)
      .send({ texto: 'Invasor' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })
})
