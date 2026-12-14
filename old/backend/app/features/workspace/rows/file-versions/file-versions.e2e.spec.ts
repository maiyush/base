import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { resetTableSuite } from '#tests/database-fixtures'
import { seedFilesTable } from '#tests/files-fixtures'

/** Os `_id` de uma lista da resposta. */
function idsOf(items: Array<{ _id: string }>): string[] {
  return items.map((item) => item._id)
}

describe('E2E Row File Versions Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers the current file and no versions for a new row', async () => {
    const { cookies, slug, fileFieldId, upload, createRow } =
      await seedFilesTable()
    const first = await upload('v1.pdf')
    const id = await createRow('Artigo A', first)

    const response = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/${id}/files/${fileFieldId}/versions`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(idsOf(response.body.current)).toEqual([first])
    expect(response.body.versions).toEqual([])
  })

  it('answers 404 FIELD_NOT_FOUND for a field that is not FILE', async () => {
    const { cookies, slug, createRow } = await seedFilesTable()
    const id = await createRow('Artigo A')

    const response = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/${id}/files/507f1f77bcf86cd799439011/versions`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('FIELD_NOT_FOUND')
  })
})
