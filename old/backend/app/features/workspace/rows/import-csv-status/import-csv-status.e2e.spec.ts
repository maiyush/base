import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { seedCsvImportTable, uploadCsvImport } from '#tests/table-seed-fixtures'

describe('E2E Row Import CSV Status Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('GET /tables/:slug/rows/imports/csv/:jobId', () => {
    it('returns the job state to whoever enqueued it', async () => {
      const { cookies } = await seedCsvImportTable()
      const jobId = await uploadCsvImport(cookies)

      const response = await supertest(kernel.server)
        .get(`/tables/products/rows/imports/csv/${jobId}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(['processing', 'completed', 'error']).toContain(
        response.body.status,
      )
    })

    it('404 CSV_IMPORT_NOT_FOUND for a job of another account', async () => {
      // Ownership is the same rule as the socket `join`: only whoever enqueued reads.
      const { cookies } = await seedCsvImportTable()
      const jobId = await uploadCsvImport(cookies)
      const other = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get(`/tables/products/rows/imports/csv/${jobId}`)
        .set('Cookie', other.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('CSV_IMPORT_NOT_FOUND')
    })

    it('404 CSV_IMPORT_NOT_FOUND for a non-existent job', async () => {
      const { cookies } = await seedCsvImportTable()

      const response = await supertest(kernel.server)
        .get('/tables/products/rows/imports/csv/nao-existe')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('CSV_IMPORT_NOT_FOUND')
    })

    it('401 without a session', async () => {
      await seedCsvImportTable()

      const response = await supertest(kernel.server).get(
        '/tables/products/rows/imports/csv/qualquer',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})
