import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { seedFilesTable } from '#tests/files-fixtures'

/** The `_id` of a list in the response. */
function idsOf(items: Array<{ _id: string }>): string[] {
  return items.map((item) => item._id)
}

describe('E2E Row Favorite Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('marks and unmarks, and the list follows', async () => {
    const { cookies, slug, createRow } = await seedFilesTable()
    const marked = await createRow('Artigo A')
    await createRow('Artigo B')

    const put = await supertest(kernel.server)
      .put(`/tables/${slug}/rows/${marked}/favorite`)
      .set('Cookie', cookies)
      .send({ favorite: true })
    expect(put.statusCode).toBe(200)
    expect(put.body.favorite).toBe(true)

    // Marking twice neither duplicates nor fails.
    await supertest(kernel.server)
      .put(`/tables/${slug}/rows/${marked}/favorite`)
      .set('Cookie', cookies)
      .send({ favorite: true })

    const ids = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/favorites`)
      .set('Cookie', cookies)
    expect(ids.body.ids).toEqual([marked])

    const list = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/paginated?favorites=true`)
      .set('Cookie', cookies)
    expect(list.statusCode).toBe(200)
    expect(idsOf(list.body.data)).toEqual([marked])

    await supertest(kernel.server)
      .put(`/tables/${slug}/rows/${marked}/favorite`)
      .set('Cookie', cookies)
      .send({ favorite: false })
    const after = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/favorites`)
      .set('Cookie', cookies)
    expect(after.body.ids).toEqual([])
  })

  it('keeps the marks of each user apart', async () => {
    const { cookies, slug, createRow } = await seedFilesTable()
    const marked = await createRow('Artigo A')
    await supertest(kernel.server)
      .put(`/tables/${slug}/rows/${marked}/favorite`)
      .set('Cookie', cookies)
      .send({ favorite: true })

    const other = await createAuthenticatedUser({
      email: 'outro@lowcodejs.org',
    })
    const ids = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/favorites`)
      .set('Cookie', other.cookies)
    // Without access to the table: the route does not even answer the other's list.
    expect(ids.body.ids ?? []).toEqual([])
  })

  it('answers 404 for a row that does not exist', async () => {
    const { cookies, slug } = await seedFilesTable()

    const response = await supertest(kernel.server)
      .put(`/tables/${slug}/rows/507f1f77bcf86cd799439011/favorite`)
      .set('Cookie', cookies)
      .send({ favorite: true })

    expect(response.statusCode).toBe(404)
  })

  it('answers 401 without a session', async () => {
    const { slug, createRow } = await seedFilesTable()
    const id = await createRow('Artigo A')

    const response = await supertest(kernel.server)
      .put(`/tables/${slug}/rows/${id}/favorite`)
      .send({ favorite: true })

    expect(response.statusCode).toBe(401)
  })
})
