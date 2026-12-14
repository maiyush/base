import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'
import { MINIMAL_TABLE_PUT, provisionTable } from '#tests/table-api-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

/**
 * Friendly link of the record (`GET /tables/:slug/rows/by-slug/:rowSlug`): the
 * slug comes from the field configured on the table (`rowSlugFieldId`), and without a configured
 * field the route refuses instead of guessing.
 */
describe('E2E Row Show By Slug Controller', () => {
  let cookies: string[] = []

  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    const auth = await createAuthenticatedUser()
    cookies = auth.cookies
    const { table, fields } = await seedTable({
      owner: auth.user._id,
      fields: [fieldPayload({ name: 'Codigo', slug: 'codigo' })],
    })
    await stores.tables
      .collection()
      .updateOne(
        { _id: table._id },
        { $set: { rowSlugFieldId: String(itemAt(fields, 0)._id) } },
      )
  })

  it('finds the record by the slug of the configured field', async () => {
    const created = await supertest(kernel.server)
      .post('/tables/products/rows')
      .set('Cookie', cookies)
      .send({ codigo: 'Pedido Numero 7' })
    expect(created.statusCode).toBe(201)

    const response = await supertest(kernel.server)
      .get('/tables/products/rows/by-slug/pedido-numero-7')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body._id).toBe(created.body._id)
    expect(response.body.codigo).toBe('Pedido Numero 7')
  })

  it('404 for a slug without a record and for a non-existent table', async () => {
    const missingRow = await supertest(kernel.server)
      .get('/tables/products/rows/by-slug/nao-existe')
      .set('Cookie', cookies)
    expect(missingRow.statusCode).toBe(404)
    expect(missingRow.body.code).toBe('ROW_NOT_FOUND')

    const missingTable = await supertest(kernel.server)
      .get('/tables/nao-existe/rows/by-slug/qualquer')
      .set('Cookie', cookies)
    expect(missingTable.statusCode).toBe(404)
  })

  it('400 when the table has no configured slug field', async () => {
    await stores.tables
      .collection()
      .updateOne({ slug: 'products' }, { $set: { rowSlugFieldId: null } })

    const response = await supertest(kernel.server)
      .get('/tables/products/rows/by-slug/qualquer')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('TABLE_SLUG_FIELD_NOT_CONFIGURED')
  })

  it('collision counts the trash, a name without letters falls back to "campo", the trash is not found and the rest is refused', async () => {
    const outsider = await createOutsider()
    const owner = await createAuthenticatedUser({
      email: 'dono-slug@example.com',
    })
    const table = await provisionTable(owner.cookies, 'Slug')
    await supertest(kernel.server)
      .put(`/tables/${table.slug}`)
      .set('Cookie', owner.cookies)
      .send({
        name: 'Slug',
        ...MINIMAL_TABLE_PUT,
        rowSlugFieldId: table.nameId,
      })
      .expect(200)
    const create = (name: string): supertest.Test =>
      supertest(kernel.server)
        .post(`/tables/${table.slug}/rows`)
        .set('Cookie', owner.cookies)
        .send({ nome: name })
    const bySlug = (rowSlug: string, who: string[] | null): supertest.Test => {
      const request = supertest(kernel.server).get(
        `/tables/${table.slug}/rows/by-slug/${rowSlug}`,
      )
      if (who) request.set('Cookie', who)
      return request
    }

    const first = await create('Linha Um')
    await supertest(kernel.server)
      .patch(`/tables/${table.slug}/rows/${first.body._id}/archive`)
      .set('Cookie', owner.cookies)
      .expect(200)
    const second = await create('Linha Um')
    const symbols = await create('!!!')

    expect(first.body.sharedRowSlug).toBe('linha-um')
    expect(second.body.sharedRowSlug).toBe('linha-um-2')
    expect(symbols.body.sharedRowSlug).toMatch(/^campo(-\d+)?$/)
    const found = await bySlug('linha-um-2', owner.cookies)
    expect(found.body._id).toBe(second.body._id)
    const trashed = await bySlug('linha-um', owner.cookies)
    expect(trashed.statusCode).toBe(404)
    expect(trashed.body.code).toBe('ROW_NOT_FOUND')
    const anonymous = await bySlug('linha-um-2', null)
    expect(anonymous.statusCode).toBe(401)
    expect(anonymous.body.code).toBe('AUTHENTICATION_REQUIRED')
    const hidden = await bySlug('linha-um-2', outsider.cookies)
    expect(hidden.statusCode).toBe(404)
    expect(hidden.body.code).toBe('TABLE_NOT_FOUND')
    const long = await bySlug('a'.repeat(256), owner.cookies)
    expect(long.statusCode).toBe(422)
    expect(long.body.code).toBe('VALIDATION_ERROR')
  })
})
