import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { seedCategoryTable } from '#tests/table-seed-fixtures'

describe('E2E Table Field Copy Category Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('POST copy pastes the subtree with new ids', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { field } = await seedCategoryTable(user._id)

    const response = await supertest(kernel.server)
      .post(`/tables/artigos/fields/${field._id}/category/a/copy`)
      .set('Cookie', cookies)
      .send({ parentId: 'b' })

    expect(response.statusCode).toBe(200)
    expect(response.body.node.label).toBe('A')
    expect(response.body.node.id).not.toBe('a')
    expect(response.body.field.category[1].children).toHaveLength(1)
  })

  it('answers 404 CATEGORY_NOT_FOUND for an unknown node', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { field } = await seedCategoryTable(user._id)

    const response = await supertest(kernel.server)
      .post(`/tables/artigos/fields/${field._id}/category/nada/copy`)
      .set('Cookie', cookies)
      .send({})

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('CATEGORY_NOT_FOUND')
  })
})
