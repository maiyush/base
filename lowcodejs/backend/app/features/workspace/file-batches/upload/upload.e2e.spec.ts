import JSZip from 'jszip'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createOutsider,
  createTableViewer,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import {
  archive,
  seedBatchTable,
  uploadArchive,
} from '#tests/file-batch-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Row File Batch Archive Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await stores.rowFileBatches.collection().deleteMany({})
  })

  describe('POST /tables/:slug/rows/imports/files/archive', () => {
    it('creates the session with one entry per useful file', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { slug } = await seedBatchTable(user._id.toString())

      const response = await uploadArchive(slug, cookies)

      expect(response.statusCode).toBe(201)
      // The fixture has 8 entries; 4 are a directory, `__MACOSX`, `.DS_Store` and a
      // dotfile.
      expect(response.body.entries).toHaveLength(4)
      expect(response.body.status).toBe('PENDING')
      expect(response.body.archiveStorage).toBeTruthy()
    })

    it('flattens the tree and proposes the title without extension', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { slug } = await seedBatchTable(user._id.toString())

      const response = await uploadArchive(slug, cookies)

      const deep = response.body.entries.find(
        (entry: { name: string }) => entry.name === 'relatorio.docx',
      )

      expect(deep.path).toBe('sub/pasta/relatorio.docx')
      expect(deep.title).toBe('relatorio')
    })

    it('refuses an extension that is not .zip saying what to do', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { slug } = await seedBatchTable(user._id.toString())

      const response = await uploadArchive(
        slug,
        cookies,
        'attachments-batch.rar',
      )

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('ARCHIVE_EXTENSION_INVALID')
      expect(response.body.message).toMatch(/Descompacte/)
    })

    it('refuses an empty file', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { slug } = await seedBatchTable(user._id.toString())

      const response = await supertest(kernel.server)
        .post(`/tables/${slug}/rows/imports/files/archive`)
        .set('Cookie', cookies)
        .attach('file', Buffer.alloc(0), 'vazio.zip')

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('ARCHIVE_EMPTY_FILE')
    })

    it('refuses what has the .zip extension but is not a zip', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { slug } = await seedBatchTable(user._id.toString())

      const response = await supertest(kernel.server)
        .post(`/tables/${slug}/rows/imports/files/archive`)
        .set('Cookie', cookies)
        .attach('file', Buffer.from('isto nao e um zip'), 'mentira.zip')

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('ARCHIVE_INVALID')
    })

    it('401 without a session', async () => {
      const { user } = await createAuthenticatedUser()
      const { slug } = await seedBatchTable(user._id.toString())

      const response = await supertest(kernel.server)
        .post(`/tables/${slug}/rows/imports/files/archive`)
        .attach('file', archive(), 'attachments-batch.zip')

      expect(response.statusCode).toBe(401)
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { user } = await createAuthenticatedUser()
      const { slug } = await seedBatchTable(user._id.toString())
      const outsider = await createOutsider()

      const response = await uploadArchive(slug, outsider.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('404 on a table that does not exist', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await uploadArchive('nao-existe', cookies)

      expect(response.statusCode).toBe(404)
    })

    it('refuses without a file, a zip of only folders and hidden files, more than 500 files, a JSON body, a foreign origin and whoever does not create', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { slug } = await seedBatchTable(user._id.toString())
      const viewer = await createTableViewer([])
      await stores.tables
        .collection()
        .updateOne({ slug }, { $set: { permissions: viewer.permissions } })
      const hollow = new JSZip()
      hollow.folder('so-pasta')
      hollow.file('.oculto', 'x')
      const crowded = new JSZip()
      for (let index = 0; index <= 500; index++)
        crowded.file(`f${index}.txt`, 'x')
      const path = `/tables/${slug}/rows/imports/files/archive`
      const send = (zip: Buffer, who = cookies): supertest.Test =>
        supertest(kernel.server)
          .post(path)
          .set('Cookie', who)
          .attach('file', zip, 'lote.zip')

      const noFile = await supertest(kernel.server)
        .post(path)
        .set('Cookie', cookies)
        .field('nota', 'x')
      const empty = await send(
        await hollow.generateAsync({ type: 'nodebuffer' }),
      )
      const tooMany = await send(
        await crowded.generateAsync({ type: 'nodebuffer' }),
      )
      const json = await supertest(kernel.server)
        .post(path)
        .set('Cookie', cookies)
        .send({ a: 1 })
      const foreign = await send(archive()).set(
        'Origin',
        'https://malicioso.example',
      )
      const denied = await send(archive(), viewer.cookies)

      const refusals: Array<[supertest.Response, number, string]> = [
        [noFile, 400, 'ARCHIVE_FILE_REQUIRED'],
        [empty, 400, 'ARCHIVE_EMPTY'],
        [tooMany, 400, 'ARCHIVE_TOO_MANY_FILES'],
        [json, 400, 'INVALID_PARAMETERS'],
        [foreign, 403, 'FORBIDDEN'],
        [denied, 403, 'INSUFFICIENT_PERMISSIONS'],
      ]
      for (const [response, status, code] of refusals) {
        expect(response.statusCode).toBe(status)
        expect(response.body.code).toBe(code)
      }
    })

    it('413 ARCHIVE_TOO_LARGE above 100 MB', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { slug } = await seedBatchTable(user._id.toString())

      const response = await supertest(kernel.server)
        .post(`/tables/${slug}/rows/imports/files/archive`)
        .set('Cookie', cookies)
        .attach('file', Buffer.alloc(101 * 1024 * 1024), 'grande.zip')

      expect(response.statusCode).toBe(413)
      expect(response.body.code).toBe('ARCHIVE_TOO_LARGE')
    }, 120_000)
  })
})
