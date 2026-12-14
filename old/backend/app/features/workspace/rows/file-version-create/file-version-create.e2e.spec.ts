import { STORAGE_LOCATION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { seedFilesTable } from '#tests/files-fixtures'
import { stores } from '#tests/stores-fixtures'

/** Os `_id` de uma lista da resposta. */
function idsOf(items: Array<{ _id: string }>): string[] {
  return items.map((item) => item._id)
}

describe('E2E Row File Version Create Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('puts the new file in the field and keeps the old one as a version', async () => {
    const { cookies, slug, fileFieldId, upload, createRow } =
      await seedFilesTable()
    const first = await upload('v1.pdf')
    const second = await upload('v2.pdf')
    const id = await createRow('Artigo A', first)

    const response = await supertest(kernel.server)
      .post(`/tables/${slug}/rows/${id}/files/${fileFieldId}/versions`)
      .set('Cookie', cookies)
      .send({ storage: second })
    expect(response.statusCode).toBe(200)

    const versions = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/${id}/files/${fileFieldId}/versions`)
      .set('Cookie', cookies)
    expect(idsOf(versions.body.current)).toEqual([second])
    const stored: Array<{ storage: { _id: string } }> = versions.body.versions
    expect(stored.map((version) => version.storage._id)).toEqual([first])
  })

  it('lands in the row history as an edition, by the row id', async () => {
    const { cookies, slug, fileFieldId, upload, createRow } =
      await seedFilesTable()
    const id = await createRow('Artigo A', await upload('v1.pdf'))
    await supertest(kernel.server)
      .post(`/tables/${slug}/rows/${id}/files/${fileFieldId}/versions`)
      .set('Cookie', cookies)
      .send({ storage: await upload('v2.pdf') })

    // The log is born in `onResponse`, after the response arrives here.
    let actions: string[] = []
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const history = await supertest(kernel.server)
        .get(`/tables/${slug}/rows/${id}/history`)
        .set('Cookie', cookies)
      const logs: Array<{ action: string }> = history.body.data
      actions = logs.map((log) => log.action)
      if (actions.includes('UPDATE')) break
      await new Promise((resolve) => setTimeout(resolve, 50))
    }

    expect(actions).toContain('UPDATE')
  })

  it('answers 422 FILE_VERSION_STORAGE_UNKNOWN for the upload of another user', async () => {
    const { cookies, slug, fileFieldId, createRow } = await seedFilesTable()
    const id = await createRow('Artigo A')
    const other = await createAuthenticatedUser({
      email: 'outro@lowcodejs.org',
    })
    const alien = await stores.storages.create({
      filename: 'alheio.pdf',
      mimetype: 'application/pdf',
      originalName: 'alheio.pdf',
      size: 10,
      location: STORAGE_LOCATION.LOCAL,
      owner: other.user._id,
    })

    const response = await supertest(kernel.server)
      .post(`/tables/${slug}/rows/${id}/files/${fileFieldId}/versions`)
      .set('Cookie', cookies)
      .send({ storage: alien._id.toString() })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('FILE_VERSION_STORAGE_UNKNOWN')
  })
})
