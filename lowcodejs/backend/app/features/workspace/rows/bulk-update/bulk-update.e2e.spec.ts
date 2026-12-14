import { FIELD_TYPE, TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createTableViewer,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import {
  addField,
  addRow,
  provisionProfileTable,
  provisionTable,
} from '#tests/table-api-fixtures'
import {
  fieldPayload,
  rowCollection,
  seedTable,
  seedTrashableRows,
} from '#tests/table-seed-fixtures'

describe('E2E Bulk Update Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('PATCH /tables/:slug/rows/bulk-update', () => {
    it('must update the same field on several records', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      await seedTable({
        owner: user._id,
        fields: [
          fieldPayload({
            name: 'Situacao',
            slug: 'situacao',
            type: FIELD_TYPE.TEXT_SHORT,
          }),
        ],
      })

      const row1 = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ situacao: 'aberto' })

      const row2 = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ situacao: 'aberto' })

      const response = await supertest(kernel.server)
        .patch('/tables/products/rows/bulk-update')
        .set('Cookie', cookies)
        .send({
          ids: [row1.body._id, row2.body._id],
          data: { situacao: 'concluido' },
        })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(2)

      const updated = await supertest(kernel.server)
        .get(`/tables/products/rows/${row1.body._id}`)
        .set('Cookie', cookies)

      expect(updated.body.situacao).toBe('concluido')
    })

    it('must return 422 when data is empty', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      await seedTable({
        owner: user._id,
        name: 'Empties',
        slug: 'empties',
        description: 'Empty table',
        fields: [],
      })

      const response = await supertest(kernel.server)
        .patch('/tables/empties/rows/bulk-update')
        .set('Cookie', cookies)
        .send({ ids: ['507f1f77bcf86cd799439011'], data: {} })

      expect(response.statusCode).toBe(422)
    })
  })
})

describe('E2E Bulk Update refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and writes nothing', async () => {
    const viewer = await createTableViewer([TABLE_PERMISSION.UPDATE_ROW])
    const { table, ids } = await seedTrashableRows(['A'], viewer.permissions)

    const response = await supertest(kernel.server)
      .patch('/tables/products/rows/bulk-update')
      .set('Cookie', viewer.cookies)
      .send({ ids, data: { titulo: 'Trocado' } })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    const stored = await (
      await rowCollection(table)
    ).findOne({
      _id: itemAt(ids, 0),
    })
    expect(stored?.titulo).toBe('A')
  })

  it('answers 422 VALIDATION_ERROR for an empty list', async () => {
    const { cookies } = await seedTrashableRows(['A'])

    const response = await supertest(kernel.server)
      .patch('/tables/products/rows/bulk-update')
      .set('Cookie', cookies)
      .send({ ids: [], data: { titulo: 'Trocado' } })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('ids')
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server)
      .patch('/tables/products/rows/bulk-update')
      .send({ ids: ['507f1f77bcf86cd799439011'], data: { titulo: 'X' } })

    expect(response.statusCode).toBe(401)
  })
})

/**
 * The batch of the API suite (ROW-06) over the table created through the route: an invalid
 * value becomes a per-row error, the ceiling is 200 ids and the CONTRIBUTOR edits only
 * their own, without refusing the whole batch.
 */
describe('E2E Bulk Update per row', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  function bulk(
    cookies: string[],
    slug: string,
    body: Record<string, unknown>,
  ): supertest.Test {
    return supertest(kernel.server)
      .patch(`/tables/${slug}/rows/bulk-update`)
      .set('Cookie', cookies)
      .send(body)
  }

  it('an invalid value becomes a row error; malformed id and more than 200 ids 422', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Lote')
    await addField(cookies, table.slug, {
      name: 'Inteiro',
      type: 'TEXT_SHORT',
      format: 'INTEGER',
    })
    const id = await addRow(cookies, table.slug, { nome: 'R1' })

    const invalid = await bulk(cookies, table.slug, {
      ids: [id],
      data: { inteiro: 'x' },
    })
    const malformed = await bulk(cookies, table.slug, {
      ids: ['abc'],
      data: { nome: 'x' },
    })
    const tooMany = await bulk(cookies, table.slug, {
      ids: Array.from({ length: 201 }, () => id),
      data: { nome: 'x' },
    })

    expect(invalid.statusCode).toBe(200)
    expect(invalid.body).toEqual({
      modified: 0,
      errors: { [id]: 'VALIDATION_ERROR' },
    })
    for (const refused of [malformed, tooMany]) {
      expect(refused.statusCode).toBe(422)
      expect(refused.body.code).toBe('VALIDATION_ERROR')
    }
  })

  it('CONTRIBUTOR: the foreign row silently leaves the batch', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionProfileTable(cookies, 'Lote Perfis')
    const { contributor } = table.actors
    const others = await addRow(cookies, table.slug, { nome: 'alheia' })
    const own = await addRow(contributor.cookies, table.slug, {
      nome: 'minha',
    })

    const response = await bulk(contributor.cookies, table.slug, {
      ids: [others, own],
      data: { nome: 'contrib' },
    })
    const kept = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/${others}`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body).toEqual({ modified: 1 })
    expect(kept.body.nome).toBe('alheia')
  })
})
