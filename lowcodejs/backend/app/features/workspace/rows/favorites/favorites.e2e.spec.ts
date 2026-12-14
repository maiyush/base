import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { resetTableSuite } from '#tests/database-fixtures'
import { seedFilesTable } from '#tests/files-fixtures'

describe('E2E Row Favorites Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers an empty list before any mark', async () => {
    const { cookies, slug } = await seedFilesTable()

    const response = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/favorites`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body.ids).toEqual([])
  })

  it('answers 401 without a session', async () => {
    const { slug } = await seedFilesTable()

    const response = await supertest(kernel.server).get(
      `/tables/${slug}/rows/favorites`,
    )

    expect(response.statusCode).toBe(401)
  })
})
