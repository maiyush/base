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
import { stores } from '#tests/stores-fixtures'
import { addField, provisionTable } from '#tests/table-api-fixtures'
import { seedCategoryTable } from '#tests/table-seed-fixtures'

describe('E2E Table Field Add Category Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  describe('POST /tables/:slug/fields/:_id/category', () => {
    it('adds the category at the root', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { field } = await seedCategoryTable(user._id)

      const response = await supertest(kernel.server)
        .post(`/tables/artigos/fields/${field._id}/category`)
        .set('Cookie', cookies)
        .send({ label: 'C' })

      expect(response.statusCode).toBe(200)
      expect(response.body.node.label).toBe('C')
      expect(response.body.node.parentId).toBeNull()
      expect(
        response.body.field.category.map(
          (node: { label: string }) => node.label,
        ),
      ).toEqual(['A', 'B', 'C'])
    })

    it('adds the category as a child of the given parent', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { field } = await seedCategoryTable(user._id)

      const response = await supertest(kernel.server)
        .post(`/tables/artigos/fields/${field._id}/category`)
        .set('Cookie', cookies)
        .send({ label: 'A2', parentId: 'a' })

      expect(response.statusCode).toBe(200)
      expect(response.body.node.parentId).toBe('a')
      expect(
        response.body.field.category[0].children.map(
          (node: { label: string }) => node.label,
        ),
      ).toEqual(['A1', 'A2'])
    })

    it('409 CATEGORY_ALREADY_EXISTS for a repeated label at the same level', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { field } = await seedCategoryTable(user._id)

      const response = await supertest(kernel.server)
        .post(`/tables/artigos/fields/${field._id}/category`)
        .set('Cookie', cookies)
        .send({ label: 'B' })

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('CATEGORY_ALREADY_EXISTS')
    })

    it('404 PARENT_CATEGORY_NOT_FOUND for a non-existent parent', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { field } = await seedCategoryTable(user._id)

      const response = await supertest(kernel.server)
        .post(`/tables/artigos/fields/${field._id}/category`)
        .set('Cookie', cookies)
        .send({ label: 'X', parentId: 'nao-existe' })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('PARENT_CATEGORY_NOT_FOUND')
    })

    it('403 FIELD_LOCKED for a locked field', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { field } = await seedCategoryTable(user._id, { locked: true })

      const response = await supertest(kernel.server)
        .post(`/tables/artigos/fields/${field._id}/category`)
        .set('Cookie', cookies)
        .send({ label: 'C' })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('FIELD_LOCKED')
    })

    it('400 INVALID_FIELD_TYPE for a field that is not CATEGORY', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { table } = await seedCategoryTable(user._id)
      const created = await supertest(kernel.server)
        .post(`/tables/${table.slug}/fields`)
        .set('Cookie', cookies)
        .send({ name: 'Titulo', type: 'TEXT_SHORT' })
      expect(created.statusCode).toBe(201)

      const response = await supertest(kernel.server)
        .post(`/tables/artigos/fields/${created.body._id}/category`)
        .set('Cookie', cookies)
        .send({ label: 'C' })

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('INVALID_FIELD_TYPE')
    })

    it('404 FIELD_NOT_FOUND for a field that is not of the table', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedCategoryTable(user._id)

      const response = await supertest(kernel.server)
        .post('/tables/artigos/fields/507f1f77bcf86cd799439011/category')
        .set('Cookie', cookies)
        .send({ label: 'C' })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('FIELD_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { user } = await createAuthenticatedUser()
      const { field } = await seedCategoryTable(user._id)
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .post(`/tables/artigos/fields/${field._id}/category`)
        .set('Cookie', outsider.cookies)
        .send({ label: 'C' })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server)
        .post('/tables/artigos/fields/507f1f77bcf86cd799439011/category')
        .send({ label: 'C' })

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Table Field Add Category refusals', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('answers 409 CATEGORY_ALREADY_EXISTS and keeps the tree', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { field } = await seedCategoryTable(user._id)

    const response = await supertest(kernel.server)
      .post(`/tables/artigos/fields/${field._id}/category`)
      .set('Cookie', cookies)
      .send({ label: 'B' })

    expect(response.statusCode).toBe(409)
    const stored = await stores.fields.collection().findOne({ _id: field._id })
    expect(stored?.category).toHaveLength(2)
  })

  it('answers 422 VALIDATION_ERROR for an empty label and keeps the tree', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { field } = await seedCategoryTable(user._id)

    const response = await supertest(kernel.server)
      .post(`/tables/artigos/fields/${field._id}/category`)
      .set('Cookie', cookies)
      .send({ label: '' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('label')
    const stored = await stores.fields.collection().findOne({ _id: field._id })
    expect(stored?.category).toHaveLength(2)
  })

  it('answers 422 VALIDATION_ERROR for a malformed field id', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedCategoryTable(user._id)

    const response = await supertest(kernel.server)
      .post('/tables/artigos/fields/nao-e-um-id/category')
      .set('Cookie', cookies)
      .send({ label: 'C' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and keeps the tree', async () => {
    const { user } = await createAuthenticatedUser()
    const viewer = await createTableViewer([TABLE_PERMISSION.UPDATE_FIELD])
    const { field } = await seedCategoryTable(user._id, {}, viewer.permissions)

    const response = await supertest(kernel.server)
      .post(`/tables/artigos/fields/${field._id}/category`)
      .set('Cookie', viewer.cookies)
      .send({ label: 'C' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    const stored = await stores.fields.collection().findOne({ _id: field._id })
    expect(stored?.category).toHaveLength(2)
  })
})

/** Category cases of the API suite (FLD-05) over a table created through the route. */
describe('E2E Field Add Category over a provisioned table', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('the new node has a uuid id; a non-existent, trashed or malformed field or an empty body are refused', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Categorias')
    const category = await addField(cookies, table.slug, {
      name: 'Categoria',
      type: 'CATEGORY',
      category: [{ id: 'b', label: 'B', children: [] }],
    })
    const trashed = await addField(cookies, table.slug, {
      name: 'Cat Lixo',
      type: 'CATEGORY',
      category: [{ id: 'b', label: 'B', children: [] }],
    })
    await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/${trashed._id}/archive`)
      .set('Cookie', cookies)
      .expect(200)
    const add = (id: string, body: Record<string, unknown>): supertest.Test =>
      supertest(kernel.server)
        .post(`/tables/${table.slug}/fields/${id}/category`)
        .set('Cookie', cookies)
        .send(body)

    const created = await add(category._id, { label: 'B1', parentId: 'b' })
    const missing = await add('000000000000000000000000', { label: 'X' })
    const inTrash = await add(trashed._id, { label: 'X' })
    const malformed = await add('abc', { label: 'X' })
    const empty = await add(category._id, {})

    expect(created.statusCode).toBe(200)
    expect(created.body.node.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    )
    for (const response of [missing, inTrash]) {
      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('FIELD_NOT_FOUND')
    }
    for (const response of [malformed, empty]) {
      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    }
  })
})
