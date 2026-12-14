import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createOutsider,
  createTableViewer,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  publicPermissions,
  seedCsvImportTable,
  seedTable,
  uploadCsvImport,
} from '#tests/table-seed-fixtures'

/**
 * CSV upload (`POST .../imports/csv`): a multipart that enqueues the job and
 * answers 202 with the `jobId`. The processing itself belongs to the worker, outside this
 * route.
 */
describe('E2E Row Import CSV Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('POST /tables/:slug/rows/imports/csv', () => {
    it('enqueues the job and answers 202 with the jobId', async () => {
      const { cookies } = await seedCsvImportTable()

      const jobId = await uploadCsvImport(cookies)

      expect(jobId.length).toBeGreaterThan(0)
    })

    it('without a file it is refused', async () => {
      const { cookies } = await seedCsvImportTable()

      const response = await supertest(kernel.server)
        .post('/tables/products/rows/imports/csv')
        .set('Cookie', cookies)
        .set('Origin', 'http://localhost:5173')
        .set('Content-Type', 'multipart/form-data; boundary=x')
        .send('--x--\r\n')

      expect([400, 415, 422]).toContain(response.statusCode)
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      await seedCsvImportTable()
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .post('/tables/products/rows/imports/csv')
        .set('Cookie', outsider.cookies)
        .set('Origin', 'http://localhost:5173')
        .attach('file', Buffer.from('nome,email\nAna,ana@x.com\n'), {
          filename: 'rows.csv',
          contentType: 'text/csv',
        })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('403 to whom creates rows but lacks IMPORT_ROW_CSV', async () => {
      const { user } = await createAuthenticatedUser()
      await seedTable({
        owner: user._id,
        permissions: publicPermissions(
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.VIEW_ROW,
          TABLE_PERMISSION.CREATE_ROW,
        ),
      })
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .post('/tables/products/rows/imports/csv')
        .set('Cookie', outsider.cookies)
        .set('Origin', 'http://localhost:5173')
        .attach('file', Buffer.from('nome,email\nAna,ana@x.com\n'), {
          filename: 'rows.csv',
          contentType: 'text/csv',
        })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    })

    it('401 without a session', async () => {
      await seedCsvImportTable()

      const response = await supertest(kernel.server)
        .post('/tables/products/rows/imports/csv')
        .set('Origin', 'http://localhost:5173')
        .attach('file', Buffer.from('nome,email\n'), {
          filename: 'rows.csv',
          contentType: 'text/csv',
        })

      expect(response.statusCode).toBe(401)
    })

    it('refuses a blank CSV, above 20 MB, a foreign origin, whoever does not create and a non-multipart body', async () => {
      const { cookies, table } = await seedCsvImportTable()
      const viewer = await createTableViewer([])
      await stores.tables
        .collection()
        .updateOne(
          { _id: table._id },
          { $set: { permissions: viewer.permissions } },
        )
      const upload = (
        who: string[],
        csv: Buffer,
        origin = 'http://localhost:5173',
      ): supertest.Test =>
        supertest(kernel.server)
          .post('/tables/products/rows/imports/csv')
          .set('Cookie', who)
          .set('Origin', origin)
          .attach('file', csv, {
            filename: 'rows.csv',
            contentType: 'text/csv',
          })
      const valid = Buffer.from('nome\nx\n')

      const blank = await upload(cookies, Buffer.from('   \n'))
      const big = await upload(cookies, Buffer.alloc(21 * 1024 * 1024, 'a'))
      const foreign = await upload(cookies, valid, 'https://malicioso.example')
      const denied = await upload(viewer.cookies, valid)
      const json = await supertest(kernel.server)
        .post('/tables/products/rows/imports/csv')
        .set('Cookie', cookies)
        .send({ a: 1 })

      expect(blank.statusCode).toBe(400)
      expect(blank.body.code).toBe('INVALID_CSV_FILE')
      expect(big.statusCode).toBe(413)
      expect(big.body.code).toBe('CSV_FILE_TOO_LARGE')
      expect(foreign.statusCode).toBe(403)
      expect(foreign.body.code).toBe('FORBIDDEN')
      expect(denied.statusCode).toBe(403)
      expect(denied.body.code).toBe('INSUFFICIENT_PERMISSIONS')
      expect([400, 406, 415]).toContain(json.statusCode)
    })
  })
})
