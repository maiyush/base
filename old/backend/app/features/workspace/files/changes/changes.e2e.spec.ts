import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  resetUploadSuite,
  startUpload,
  uploadFile,
} from '#tests/upload-fixtures'

describe('E2E Files Changes Controller', () => {
  beforeEach(resetUploadSuite)

  describe('GET /files/changes', () => {
    it('ignores an upload that was never completed', async () => {
      const { cookies } = await createAuthenticatedUser()

      await startUpload(cookies, {
        fileName: 'pendente.txt',
        mimeType: 'text/plain',
        size: 64,
      })

      const changes = await supertest(kernel.server)
        .get('/files/changes')
        .set('Cookie', cookies)

      expect(changes.statusCode).toBe(200)
      expect(changes.body.data).toHaveLength(0)
    })

    it('brings the completed file with the download URL and the page mark', async () => {
      const { cookies } = await createAuthenticatedUser()
      await uploadFile(cookies, 'primeiro.txt')

      const changes = await supertest(kernel.server)
        .get('/files/changes')
        .set('Cookie', cookies)

      expect(changes.body.data).toHaveLength(1)
      expect(changes.body.data[0].originalName).toBe('primeiro.txt')
      expect(changes.body.data[0].deleted).toBe(false)
      expect(changes.body.data[0].downloadUrl).toContain('/storage/')
      expect(changes.body.since).not.toBeNull()
    })

    it('ignores what is prior to since and returns what came after', async () => {
      const { cookies } = await createAuthenticatedUser()
      await uploadFile(cookies, 'primeiro.txt')

      const first = await supertest(kernel.server)
        .get('/files/changes')
        .set('Cookie', cookies)

      await uploadFile(cookies, 'segundo.txt')

      const second = await supertest(kernel.server)
        .get('/files/changes')
        .query({ since: first.body.since })
        .set('Cookie', cookies)

      expect(second.body.data).toHaveLength(1)
      expect(second.body.data[0].originalName).toBe('segundo.txt')
    })

    /**
     * The route returned 500 items per page, each with a one-hour pre-signed URL,
     * to any authenticated user: the files of the whole environment,
     * pageable to the end.
     */
    it('does not show to whoever is neither owner nor privileged', async () => {
      const owner = await createAuthenticatedUser()
      await uploadFile(owner.cookies, 'do-outro.txt')

      const intruder = await createAuthenticatedUserInGroup({
        groupSlug: 'colaborador',
        groupName: 'Colaborador',
        permissionSlugs: [],
      })

      const changes = await supertest(kernel.server)
        .get('/files/changes')
        .set('Cookie', intruder.cookies)

      expect(changes.statusCode).toBe(200)
      expect(changes.body.data).toHaveLength(0)
    })

    /**
     * The trash is marked directly on the model because **no route does it today**:
     * `DELETE /storage/:_id` deletes the document for good, and a deleted document
     * vanishes from the `since` query instead of coming back as a change. While it is
     * like that, the sync agent does not learn about a removed file.
     */
    it('announces the deletion, and not only the creation', async () => {
      const { cookies } = await createAuthenticatedUser()
      const uploaded = await uploadFile(cookies, 'apagado.txt')

      const first = await supertest(kernel.server)
        .get('/files/changes')
        .set('Cookie', cookies)

      await stores.storages
        .collection()
        .updateOne(
          { _id: uploaded.body._id },
          { $set: { trashed: true, trashedAt: new Date() } },
        )

      const second = await supertest(kernel.server)
        .get('/files/changes')
        .query({ since: first.body.since })
        .set('Cookie', cookies)

      // The agent only knows how to delete the local copy because the deleted file comes back
      // as a change — if the trash filtered here, it would vanish silently.
      expect(second.body.data).toHaveLength(1)
      expect(second.body.data[0].deleted).toBe(true)
      expect(second.body.data[0].downloadUrl).toBeNull()
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).get('/files/changes')

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The changes query in the API suite (STO-01): a future `since` returns
 * empty and without a mark; a `since` that is not a date and perPage above 500 are
 * refused.
 */
describe('E2E Files Changes query', () => {
  beforeEach(resetUploadSuite)

  it('future since returns empty; invalid since and perPage above 500 422', async () => {
    const { cookies } = await createAuthenticatedUser()
    const changes = (query: Record<string, string | number>): supertest.Test =>
      supertest(kernel.server)
        .get('/files/changes')
        .query(query)
        .set('Cookie', cookies)

    const future = await changes({
      since: '2099-01-01T00:00:00.000Z',
      perPage: 10,
    })
    const badSince = await changes({ since: 'ontem' })
    const tooMany = await changes({ perPage: 501 })

    expect(future.statusCode).toBe(200)
    expect(future.body.data).toEqual([])
    expect(future.body.since ?? null).toBeNull()
    for (const response of [badSince, tooMany]) {
      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    }
  })
})
