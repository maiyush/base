import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createTableViewer,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { seedBatchTable, uploadArchive } from '#tests/file-batch-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedTable } from '#tests/table-seed-fixtures'

describe('E2E Row File Batch Status Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await stores.rowFileBatches.collection().deleteMany({})
  })

  describe('GET /tables/:slug/rows/imports/files/:batchId', () => {
    it('returns the session counters', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { slug } = await seedBatchTable(user._id.toString())

      const created = await uploadArchive(slug, cookies)

      const response = await supertest(kernel.server)
        .get(`/tables/${slug}/rows/imports/files/${created.body._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.counters.total).toBe(4)
      expect(response.body.counters.processed).toBe(0)
      expect(response.body.failures).toEqual([])
      // `additionalProperties: true` at the response root: without it Fastify
      // would erase the fields that come from the model and are not in the registry.
      expect(response.body.trashed).toBe(false)
    })

    it('404 when the batch is of another table', async () => {
      // `TableAccessMiddleware` validates the permission on the table **of the URL**, not
      // on the batch's.
      const { cookies, user } = await createAuthenticatedUser()
      const { slug } = await seedBatchTable(user._id.toString())
      const other = await seedTable({
        owner: user._id.toString(),
        slug: 'outra-tabela',
        name: 'Outra',
      })

      const created = await uploadArchive(slug, cookies)

      const response = await supertest(kernel.server)
        .get(
          `/tables/${other.table.slug}/rows/imports/files/${created.body._id}`,
        )
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
    })

    it('404 on a batch of another person', async () => {
      const owner = await createAuthenticatedUser()
      const { slug } = await seedBatchTable(owner.user._id.toString())

      const created = await uploadArchive(slug, owner.cookies)

      const stranger = await createAuthenticatedUser({
        email: 'terceiro@lowcodejs.org',
      })

      const response = await supertest(kernel.server)
        .get(`/tables/${slug}/rows/imports/files/${created.body._id}`)
        .set('Cookie', stranger.cookies)

      expect(response.statusCode).toBe(404)
    })

    it('401 without a session', async () => {
      const { user } = await createAuthenticatedUser()
      const { slug } = await seedBatchTable(user._id.toString())

      const response = await supertest(kernel.server).get(
        `/tables/${slug}/rows/imports/files/507f1f77bcf86cd799439011`,
      )

      expect(response.statusCode).toBe(401)
    })

    it('malformed id 422, non-existent batch 404 and whoever does not create rows 403', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { slug } = await seedBatchTable(user._id.toString())
      const created = await uploadArchive(slug, cookies)
      const viewer = await createTableViewer([])
      await stores.tables
        .collection()
        .updateOne({ slug }, { $set: { permissions: viewer.permissions } })
      const status = (batchId: string, who = cookies): supertest.Test =>
        supertest(kernel.server)
          .get(`/tables/${slug}/rows/imports/files/${batchId}`)
          .set('Cookie', who)

      const malformed = await status('abc')
      const missing = await status('507f1f77bcf86cd799439011')
      const denied = await status(String(created.body._id), viewer.cookies)

      expect(malformed.statusCode).toBe(422)
      expect(malformed.body.code).toBe('VALIDATION_ERROR')
      expect(missing.statusCode).toBe(404)
      expect(missing.body.code).toBe('ROW_FILE_BATCH_NOT_FOUND')
      expect(denied.statusCode).toBe(403)
      expect(denied.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    })
  })
})
