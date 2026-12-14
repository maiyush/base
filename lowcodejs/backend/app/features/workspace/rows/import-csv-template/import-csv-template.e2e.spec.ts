import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createOutsider } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { seedCsvImportTable } from '#tests/table-seed-fixtures'

describe('E2E Row Import CSV Template Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('GET /tables/:slug/rows/imports/csv/template', () => {
    it('brings the header with the importable fields and an example row', async () => {
      const { cookies } = await seedCsvImportTable()

      const response = await supertest(kernel.server)
        .get('/tables/products/rows/imports/csv/template')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.headers['content-type']).toMatch(/text\/csv/)
      expect(response.headers['content-disposition']).toContain(
        'template-products',
      )
      const lines = response.text.trim().split(/\r?\n/)
      expect(lines).toHaveLength(2)
      expect(lines[0]).toContain('Nome')
      expect(lines[0]).toContain('E-mail')
      expect(lines[1]).toContain('Exemplo')
    })

    it('404 TABLE_NOT_FOUND for a non-existent table', async () => {
      const { cookies } = await seedCsvImportTable()

      const response = await supertest(kernel.server)
        .get('/tables/nao-existe/rows/imports/csv/template')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      await seedCsvImportTable()
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get('/tables/products/rows/imports/csv/template')
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      await seedCsvImportTable()

      const response = await supertest(kernel.server).get(
        '/tables/products/rows/imports/csv/template',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})
