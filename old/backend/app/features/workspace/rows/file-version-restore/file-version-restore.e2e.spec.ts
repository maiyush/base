import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { resetTableSuite } from '#tests/database-fixtures'
import { seedFilesTable } from '#tests/files-fixtures'

/** Os `_id` de uma lista da resposta. */
function idsOf(items: Array<{ _id: string }>): string[] {
  return items.map((item) => item._id)
}

describe('E2E Row File Version Restore Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('swaps the version back in and keeps the current one as a version', async () => {
    const { cookies, slug, fileFieldId, upload, createRow } =
      await seedFilesTable()
    const first = await upload('v1.pdf')
    const second = await upload('v2.pdf')
    const id = await createRow('Artigo A', first)
    await supertest(kernel.server)
      .post(`/tables/${slug}/rows/${id}/files/${fileFieldId}/versions`)
      .set('Cookie', cookies)
      .send({ storage: second })
    const before = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/${id}/files/${fileFieldId}/versions`)
      .set('Cookie', cookies)
    const versionId = String(before.body.versions[0]._id)

    const response = await supertest(kernel.server)
      .post(
        `/tables/${slug}/rows/${id}/files/${fileFieldId}/versions/${versionId}/restore`,
      )
      .set('Cookie', cookies)
    expect(response.statusCode).toBe(200)

    const after = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/${id}/files/${fileFieldId}/versions`)
      .set('Cookie', cookies)
    expect(idsOf(after.body.current)).toEqual([first])
    const stored: Array<{ storage: { _id: string } }> = after.body.versions
    expect(stored.map((version) => version.storage._id)).toEqual([second])
  })

  it('answers 404 FILE_VERSION_NOT_FOUND for an unknown version', async () => {
    const { cookies, slug, fileFieldId, createRow } = await seedFilesTable()
    const id = await createRow('Artigo A')

    const response = await supertest(kernel.server)
      .post(
        `/tables/${slug}/rows/${id}/files/${fileFieldId}/versions/507f1f77bcf86cd799439011/restore`,
      )
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('FILE_VERSION_NOT_FOUND')
  })
})
