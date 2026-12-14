import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createTableViewer,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { addField, provisionTable } from '#tests/table-api-fixtures'
import { seedCategoryTable } from '#tests/table-seed-fixtures'

describe('E2E Table Field Delete Category Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  describe('DELETE /tables/:slug/fields/:_id/category/:categoryId', () => {
    it('must remove the node and descendants and unlink the records', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { field, table } = await seedCategoryTable(user._id)

      // The status of both creations needs to be asserted: without that, a 400 here
      // leaves the table empty and the failure only shows up way below, on `untouched`.
      const linked = await supertest(kernel.server)
        .post(`/tables/${table.slug}/rows`)
        .set('Cookie', cookies)
        .send({ categorias: ['a1'] })

      const kept = await supertest(kernel.server)
        .post(`/tables/${table.slug}/rows`)
        .set('Cookie', cookies)
        .send({ categorias: ['b'] })

      expect(linked.statusCode).toBe(201)
      expect(kept.statusCode).toBe(201)

      const response = await supertest(kernel.server)
        .delete(
          `/tables/${table.slug}/fields/${field._id.toString()}/category/a`,
        )
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.removedIds.sort()).toEqual(['a', 'a1'])
      expect(response.body.field.category).toHaveLength(1)
      expect(response.body.field.category[0].id).toBe('b')

      const rows = await supertest(kernel.server)
        .get(`/tables/${table.slug}/rows/paginated`)
        .set('Cookie', cookies)

      const records = rows.body.data
      const linkedToRemoved = records.find(
        (row: { categorias?: string[] }) =>
          Array.isArray(row.categorias) && row.categorias.includes('a1'),
      )
      expect(linkedToRemoved).toBeUndefined()

      const untouched = records.find(
        (row: { categorias?: string[] }) =>
          Array.isArray(row.categorias) && row.categorias.includes('b'),
      )
      expect(untouched).toBeTruthy()
    })

    it('must return 404 CATEGORY_NOT_FOUND when the node does not exist', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { field, table } = await seedCategoryTable(user._id)

      const response = await supertest(kernel.server)
        .delete(
          `/tables/${table.slug}/fields/${field._id.toString()}/category/inexistente`,
        )
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('CATEGORY_NOT_FOUND')
    })
  })
})

describe('E2E Table Field Delete Category refusals', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('answers 404 FIELD_NOT_FOUND for a field the table does not have', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedCategoryTable(user._id)

    const response = await supertest(kernel.server)
      .delete('/tables/artigos/fields/507f1f77bcf86cd799439011/category/a')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('FIELD_NOT_FOUND')
  })

  it('answers 422 VALIDATION_ERROR for a malformed field id', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedCategoryTable(user._id)

    const response = await supertest(kernel.server)
      .delete('/tables/artigos/fields/nao-e-um-id/category/a')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and keeps the node', async () => {
    const { user } = await createAuthenticatedUser()
    const viewer = await createTableViewer([TABLE_PERMISSION.UPDATE_FIELD])
    const { field } = await seedCategoryTable(user._id, {}, viewer.permissions)

    const response = await supertest(kernel.server)
      .delete(`/tables/artigos/fields/${field._id}/category/b`)
      .set('Cookie', viewer.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    const stored = await stores.fields.collection().findOne({ _id: field._id })
    expect(stored?.category).toHaveLength(2)
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server).delete(
      '/tables/artigos/fields/507f1f77bcf86cd799439011/category/a',
    )

    expect(response.statusCode).toBe(401)
  })
})

/** Category cases of the API suite (FLD-05) over a table created through the route. */
describe('E2E Field Delete Category over a provisioned table', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('a field that is not CATEGORY 400, non-existent field 404 and long category id refused', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Cat Del Neg')
    const category = await addField(cookies, table.slug, {
      name: 'Categoria',
      type: 'CATEGORY',
      category: [{ id: 'a', label: 'A', children: [] }],
    })
    const text = await addField(cookies, table.slug, {
      name: 'Texto',
      type: 'TEXT_SHORT',
    })
    const remove = (id: string, node: string): supertest.Test =>
      supertest(kernel.server)
        .delete(`/tables/${table.slug}/fields/${id}/category/${node}`)
        .set('Cookie', cookies)

    const wrongType = await remove(text._id, 'a')
    const missing = await remove('000000000000000000000000', 'a')
    const long = await remove(category._id, 'a'.repeat(256))

    expect(wrongType.statusCode).toBe(400)
    expect(wrongType.body.code).toBe('INVALID_FIELD_TYPE')
    expect(missing.statusCode).toBe(404)
    expect(missing.body.code).toBe('FIELD_NOT_FOUND')
    expect([400, 422]).toContain(long.statusCode)
  })
})
