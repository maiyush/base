import { FIELD_TYPE, STORAGE_LOCATION } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { FileBatchQueueContract } from '#services/file-batch-queue/file-batch-queue.contract'
import FileBatchQueueService from '#services/file-batch-queue/file-batch-queue.service'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { seedBatchTable, uploadArchive } from '#tests/file-batch-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

/**
 * The `commit` enters only through the **validation errors**: its happy path
 * enqueues a BullMQ job and the creation itself lives in `file-batch-runner` (the
 * pure logic is in
 * `app/services/archive-reader/row-file-batch.unit.spec.ts`).
 *
 * **No spec calls the worker's `.start()`**: `maxWorkers: 1` + `pool: 'forks'`
 * and the Redis connection would keep the fork alive after `afterAll`, hanging the whole
 * suite.
 */
describe('E2E Row File Batch Commit Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await stores.rowFileBatches.collection().deleteMany({})
  })

  describe('POST /tables/:slug/rows/imports/files/commit', () => {
    it('422 when the title field is not a text one', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { slug, fileFieldId } = await seedBatchTable(user._id.toString())

      const response = await supertest(kernel.server)
        .post(`/tables/${slug}/rows/imports/files/commit`)
        .set('Cookie', cookies)
        .send({
          // The attachment field in place of the title one.
          titleFieldId: fileFieldId,
          fileFieldId,
          entries: [{ storage: fileFieldId, name: 'a.pdf', title: 'a' }],
        })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('ROW_FILE_BATCH_TITLE_FIELD_INVALID')
    })

    it('422 when the attachment field is not a file one', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { slug, titleFieldId } = await seedBatchTable(user._id.toString())

      const response = await supertest(kernel.server)
        .post(`/tables/${slug}/rows/imports/files/commit`)
        .set('Cookie', cookies)
        .send({
          titleFieldId,
          fileFieldId: titleFieldId,
          entries: [{ storage: titleFieldId, name: 'a.pdf', title: 'a' }],
        })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('ROW_FILE_BATCH_FILE_FIELD_INVALID')
    })

    it('404 on a batch of another person -- and not 403, so as not to confirm it exists', async () => {
      const owner = await createAuthenticatedUser()
      const { slug, titleFieldId, fileFieldId } = await seedBatchTable(
        owner.user._id.toString(),
      )

      const created = await uploadArchive(slug, owner.cookies)

      const stranger = await createAuthenticatedUser({
        email: 'outro@lowcodejs.org',
      })

      const response = await supertest(kernel.server)
        .post(`/tables/${slug}/rows/imports/files/commit`)
        .set('Cookie', stranger.cookies)
        .send({
          batchId: created.body._id,
          titleFieldId,
          fileFieldId,
          entries: [
            { path: 'contrato.pdf', name: 'contrato.pdf', title: 'contrato' },
          ],
        })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('ROW_FILE_BATCH_NOT_FOUND')
    })

    it('422 when the `path` is not part of the batch -- the guard against a forged body', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { slug, titleFieldId, fileFieldId } = await seedBatchTable(
        user._id.toString(),
      )

      const created = await uploadArchive(slug, cookies)

      const response = await supertest(kernel.server)
        .post(`/tables/${slug}/rows/imports/files/commit`)
        .set('Cookie', cookies)
        .send({
          batchId: created.body._id,
          titleFieldId,
          fileFieldId,
          entries: [
            {
              path: '../../../etc/passwd',
              name: 'passwd',
              title: 'passwd',
            },
          ],
        })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('ROW_FILE_BATCH_ENTRY_UNKNOWN')
    })

    it('deletes the batch it created when enqueueing the job fails', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const own = await stores.storages.create({
        filename: 'proprio.pdf',
        mimetype: 'application/pdf',
        originalName: 'proprio.pdf',
        size: 10,
        location: STORAGE_LOCATION.LOCAL,
        owner: user._id,
      })
      const { slug, titleFieldId, fileFieldId } = await seedBatchTable(
        user._id.toString(),
      )
      const enqueue = vi
        .spyOn(
          getInstanceByToken<FileBatchQueueContract>(FileBatchQueueService),
          'enqueue',
        )
        .mockRejectedValue(new Error('queue down'))

      const response = await supertest(kernel.server)
        .post(`/tables/${slug}/rows/imports/files/commit`)
        .set('Cookie', cookies)
        .send({
          titleFieldId,
          fileFieldId,
          entries: [
            { storage: own._id.toString(), name: 'proprio.pdf', title: 'p' },
          ],
        })
      enqueue.mockRestore()

      expect(response.statusCode).toBe(500)
      expect(response.body.code).toBe('WORKSPACE_FILE_BATCH_COMMIT_ERROR')
      expect(await stores.rowFileBatches.collection().countDocuments({})).toBe(
        0,
      )
    })

    it('422 when the folder field is not a CATEGORY of the table', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { slug, titleFieldId, fileFieldId } = await seedBatchTable(
        user._id.toString(),
      )

      const response = await supertest(kernel.server)
        .post(`/tables/${slug}/rows/imports/files/commit`)
        .set('Cookie', cookies)
        .send({
          titleFieldId,
          fileFieldId,
          categoryFieldId: titleFieldId,
          categoryIds: ['pasta'],
          entries: [{ storage: fileFieldId, name: 'a.pdf', title: 'a' }],
        })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('ROW_FILE_BATCH_CATEGORY_FIELD_INVALID')
    })

    it('stores the open folder on the batch, for every row it creates', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const own = await stores.storages.create({
        filename: 'pasta.pdf',
        mimetype: 'application/pdf',
        originalName: 'pasta.pdf',
        size: 10,
        location: STORAGE_LOCATION.LOCAL,
        owner: user._id,
      })
      const { table, fields } = await seedTable({
        owner: user._id.toString(),
        fields: [
          fieldPayload({ name: 'Nome', slug: 'nome' }),
          fieldPayload({
            name: 'Arquivo',
            slug: 'arquivo',
            type: FIELD_TYPE.FILE,
          }),
          fieldPayload({
            name: 'Pastas',
            slug: 'pastas',
            type: FIELD_TYPE.CATEGORY,
            multiple: true,
            category: [{ id: 'artigos', label: 'Artigos', children: [] }],
          }),
        ],
      })
      const fieldId = (slugOf: string): string =>
        String(fields.find((field) => field.slug === slugOf)?._id)
      const enqueue = vi
        .spyOn(
          getInstanceByToken<FileBatchQueueContract>(FileBatchQueueService),
          'enqueue',
        )
        .mockResolvedValue('job-pasta')

      const response = await supertest(kernel.server)
        .post(`/tables/${table.slug}/rows/imports/files/commit`)
        .set('Cookie', cookies)
        .send({
          titleFieldId: fieldId('nome'),
          fileFieldId: fieldId('arquivo'),
          categoryFieldId: fieldId('pastas'),
          categoryIds: ['artigos'],
          entries: [
            { storage: own._id.toString(), name: 'pasta.pdf', title: 'p' },
          ],
        })
      enqueue.mockRestore()

      expect(response.statusCode).toBe(202)
      const stored = await stores.rowFileBatches.collection().findOne({})
      expect(String(stored?.categoryFieldId)).toBe(fieldId('pastas'))
      expect(stored?.categoryIds).toEqual(['artigos'])
    })

    it('422 when the `storage` belongs to another person -- the guard against IDOR', async () => {
      // Without this proof of possession, sending someone else's attachment id created a record
      // that populated it. And worse: the worker's sweep calls `destroyBuffer` on the
      // entries of an old batch, so a forged batch that never ran
      // **deleted** the victim's file.
      const victim = await createAuthenticatedUser({
        email: 'vitima@lowcodejs.org',
      })
      const alien = await stores.storages.create({
        filename: 'alheio.pdf',
        mimetype: 'application/pdf',
        originalName: 'alheio.pdf',
        size: 10,
        // `location` is required and has no default: whoever writes resolves the
        // destination. Without it `create` throws on validation, and the spec died in the
        // arrangement instead of measuring the file possession.
        location: STORAGE_LOCATION.LOCAL,
        owner: victim.user._id,
      })

      const attacker = await createAuthenticatedUser({
        email: 'atacante@lowcodejs.org',
      })
      const { slug, titleFieldId, fileFieldId } = await seedBatchTable(
        attacker.user._id.toString(),
      )

      const response = await supertest(kernel.server)
        .post(`/tables/${slug}/rows/imports/files/commit`)
        .set('Cookie', attacker.cookies)
        .send({
          titleFieldId,
          fileFieldId,
          entries: [
            {
              storage: alien._id.toString(),
              name: 'alheio.pdf',
              title: 'alheio',
            },
          ],
        })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('ROW_FILE_BATCH_ENTRY_UNKNOWN')
    })

    it('422 when the table has another required field the batch does not fill', async () => {
      // Without this pre-check the job was enqueued and produced 500 identical
      // failures, with a `PARTIAL` that lies -- nothing was partially created.
      const { cookies, user } = await createAuthenticatedUser()
      const { table, fields } = await seedTable({
        owner: user._id.toString(),
        slug: 'com-obrigatorio',
        name: 'Com obrigatório',
        fields: [
          fieldPayload({ name: 'Nome', slug: 'nome' }),
          fieldPayload({
            name: 'Anexo',
            slug: 'anexo',
            type: FIELD_TYPE.FILE,
          }),
          fieldPayload({ name: 'Setor', slug: 'setor', required: true }),
        ],
      })

      const response = await supertest(kernel.server)
        .post(`/tables/${table.slug}/rows/imports/files/commit`)
        .set('Cookie', cookies)
        .send({
          titleFieldId: itemAt(fields, 0)._id.toString(),
          fileFieldId: itemAt(fields, 1)._id.toString(),
          entries: [
            {
              storage: itemAt(fields, 0)._id.toString(),
              name: 'a.pdf',
              title: 'a',
            },
          ],
        })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('ROW_FILE_BATCH_REQUIRED_FIELDS')
      expect(response.body.message).toMatch(/Setor/)
    })

    it('422 when the entry arrives without `path` and without `storage`', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { slug, titleFieldId, fileFieldId } = await seedBatchTable(
        user._id.toString(),
      )

      const response = await supertest(kernel.server)
        .post(`/tables/${slug}/rows/imports/files/commit`)
        .set('Cookie', cookies)
        .send({
          titleFieldId,
          fileFieldId,
          entries: [{ name: 'a.pdf', title: 'a' }],
        })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('ROW_FILE_BATCH_ENTRY_EMPTY')
    })

    it('422 with an empty list -- the validator requires `minLength(1)`', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { slug, titleFieldId, fileFieldId } = await seedBatchTable(
        user._id.toString(),
      )

      const response = await supertest(kernel.server)
        .post(`/tables/${slug}/rows/imports/files/commit`)
        .set('Cookie', cookies)
        .send({ titleFieldId, fileFieldId, entries: [] })

      expect(response.statusCode).toBe(422)
    })

    it('401 without a session', async () => {
      const { user } = await createAuthenticatedUser()
      const { slug } = await seedBatchTable(user._id.toString())

      const response = await supertest(kernel.server)
        .post(`/tables/${slug}/rows/imports/files/commit`)
        .send({})

      expect(response.statusCode).toBe(401)
    })

    it('repeated entry 422, non-existent batch 404, and the repeated commit returns the same job', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { slug, titleFieldId, fileFieldId } = await seedBatchTable(
        user._id.toString(),
      )
      const created = await uploadArchive(slug, cookies)
      const entry = itemAt<{ path: string; name: string }>(
        created.body.entries,
        0,
      )
      const commit = (body: Record<string, unknown>): supertest.Test =>
        supertest(kernel.server)
          .post(`/tables/${slug}/rows/imports/files/commit`)
          .set('Cookie', cookies)
          .send({
            batchId: created.body._id,
            titleFieldId,
            fileFieldId,
            entries: [{ path: entry.path, name: entry.name, title: 'A' }],
            ...body,
          })
      const twice = {
        path: entry.path,
        name: entry.name,
        title: 'A',
      }

      const duplicated = await commit({ entries: [twice, twice] })
      const missing = await commit({ batchId: '507f1f77bcf86cd799439011' })
      const first = await commit({})
      const again = await commit({})

      expect(duplicated.statusCode).toBe(422)
      expect(duplicated.body.code).toBe('ROW_FILE_BATCH_ENTRY_DUPLICATED')
      expect(missing.statusCode).toBe(404)
      expect(missing.body.code).toBe('ROW_FILE_BATCH_NOT_FOUND')
      expect(first.statusCode).toBe(202)
      expect(first.body.batchId).toBe(created.body._id)
      expect(again.statusCode).toBe(202)
      expect(again.body.jobId).toBe(first.body.jobId)
    })

    it('quando o mesmo Idempotency-Key chega 4 vezes ao mesmo tempo e depois de novo, cria 1 lote e devolve o mesmo job', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const own = await stores.storages.create({
        filename: 'd.pdf',
        mimetype: 'application/pdf',
        originalName: 'd.pdf',
        size: 10,
        location: STORAGE_LOCATION.LOCAL,
        owner: user._id,
      })
      const { slug, titleFieldId, fileFieldId } = await seedBatchTable(
        user._id.toString(),
      )
      const key = 'c0ffee00-1111-4222-8333-444455556666'
      const send = (): Promise<supertest.Response> =>
        supertest(kernel.server)
          .post(`/tables/${slug}/rows/imports/files/commit`)
          .set('Cookie', cookies)
          .set('Idempotency-Key', key)
          .send({
            titleFieldId,
            fileFieldId,
            entries: [
              { storage: own._id.toString(), name: 'd.pdf', title: 'D' },
            ],
          })

      const responses = await Promise.all(Array.from({ length: 4 }, send))
      const later = await send()

      for (const response of [...responses, later])
        expect(response.statusCode).toBe(202)
      expect(
        new Set([...responses, later].map((r) => r.body.batchId)).size,
      ).toBe(1)
      expect(new Set([...responses, later].map((r) => r.body.jobId)).size).toBe(
        1,
      )
      expect(await stores.rowFileBatches.collection().countDocuments({})).toBe(
        1,
      )
    })

    it('422 when the Idempotency-Key is not a plain token', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { slug, titleFieldId, fileFieldId } = await seedBatchTable(
        user._id.toString(),
      )

      const response = await supertest(kernel.server)
        .post(`/tables/${slug}/rows/imports/files/commit`)
        .set('Cookie', cookies)
        .set('Idempotency-Key', 'a b')
        .send({
          titleFieldId,
          fileFieldId,
          entries: [{ storage: fileFieldId, name: 'a.pdf', title: 'a' }],
        })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('IDEMPOTENCY_KEY_INVALID')
    })

    it('accepts the batch with only the actor own storage, without a zip', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const own = await stores.storages.create({
        filename: 'c.pdf',
        mimetype: 'application/pdf',
        originalName: 'c.pdf',
        size: 10,
        location: STORAGE_LOCATION.LOCAL,
        owner: user._id,
      })
      const { slug, titleFieldId, fileFieldId } = await seedBatchTable(
        user._id.toString(),
      )

      const response = await supertest(kernel.server)
        .post(`/tables/${slug}/rows/imports/files/commit`)
        .set('Cookie', cookies)
        .send({
          titleFieldId,
          fileFieldId,
          entries: [{ storage: own._id.toString(), name: 'c.pdf', title: 'C' }],
        })

      expect(response.statusCode).toBe(202)
      expect(response.body.batchId).toBeTruthy()
    })
  })
})
