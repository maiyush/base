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
import { seedCategoryTable } from '#tests/table-seed-fixtures'

describe('E2E Table Field Edit Category Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('PATCH renames and moves a node into another parent', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { field } = await seedCategoryTable(user._id)

    const response = await supertest(kernel.server)
      .patch(`/tables/artigos/fields/${field._id}/category/a1`)
      .set('Cookie', cookies)
      .send({ label: 'A1 novo', parentId: 'b' })

    expect(response.statusCode).toBe(200)
    expect(response.body.field.category[0].children).toEqual([])
    expect(response.body.field.category[1].children[0]).toMatchObject({
      id: 'a1',
      label: 'A1 novo',
    })
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and keeps the tree', async () => {
    const { user } = await createAuthenticatedUser()
    const viewer = await createTableViewer([TABLE_PERMISSION.UPDATE_FIELD])
    const { field } = await seedCategoryTable(user._id, {}, viewer.permissions)

    const response = await supertest(kernel.server)
      .patch(`/tables/artigos/fields/${field._id}/category/a`)
      .set('Cookie', viewer.cookies)
      .send({ label: 'Trocado' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    const stored = await stores.fields.collection().findOne({ _id: field._id })
    expect(stored?.category[0]?.label).toBe('A')
  })
})
