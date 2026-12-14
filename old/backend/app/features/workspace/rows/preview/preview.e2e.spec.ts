import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import {
  addField,
  addRow,
  MINIMAL_TABLE_PUT,
  provisionTable,
} from '#tests/table-api-fixtures'
import { seedTable } from '#tests/table-seed-fixtures'

describe('E2E Table Row Preview Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('GET /tables/:slug/rows/preview', () => {
    it('returns the title to the anonymous one, even with the table restricted', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      // `seedTable` is born in the restricted preset: `show` refuses the anonymous, and that is
      // exactly the case of the link preview crawler.
      await seedTable({ owner: user._id })

      const created = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ name: 'Product 1' })

      const response = await supertest(kernel.server).get(
        `/tables/products/rows/preview?_id=${created.body._id}`,
      )

      expect(response.statusCode).toBe(200)
      expect(response.body).toEqual({ title: 'Product 1', table: 'Products' })
    })

    it('requires _id or rowSlug', async () => {
      const { user } = await createAuthenticatedUser()
      await seedTable({ owner: user._id })

      const response = await supertest(kernel.server).get(
        '/tables/products/rows/preview',
      )

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('ROW_PREVIEW_TARGET_REQUIRED')
    })

    it('404 for a record that does not exist', async () => {
      const { user } = await createAuthenticatedUser()
      await seedTable({ owner: user._id })

      const response = await supertest(kernel.server).get(
        '/tables/products/rows/preview?_id=64b000000000000000000000',
      )

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('ROW_NOT_FOUND')
    })

    // TABLE_NOT_FOUND vs ROW_NOT_FOUND told an anonymous caller
    // which table slugs exist.
    it('answers an unknown table the same way as an unknown row', async () => {
      const response = await supertest(kernel.server).get(
        '/tables/nao-existe/rows/preview?_id=64b000000000000000000000',
      )

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('ROW_NOT_FOUND')
    })

    it('finds by rowSlug and refuses a malformed _id and a long rowSlug', async () => {
      const { cookies } = await createAuthenticatedUser()
      const table = await provisionTable(cookies, 'Previa Slug')
      await supertest(kernel.server)
        .put(`/tables/${table.slug}`)
        .set('Cookie', cookies)
        .send({
          name: 'Previa Slug',
          ...MINIMAL_TABLE_PUT,
          rowSlugFieldId: table.nameId,
        })
        .expect(200)
      await addRow(cookies, table.slug, { nome: 'Previa Um' })
      const preview = (query: Record<string, string>): supertest.Test =>
        supertest(kernel.server)
          .get(`/tables/${table.slug}/rows/preview`)
          .query(query)

      const bySlug = await preview({ rowSlug: 'previa-um' })
      const malformed = await preview({ _id: 'abc' })
      const long = await preview({ rowSlug: 'x'.repeat(256) })

      expect(bySlug.statusCode).toBe(200)
      expect(bySlug.body.title).toBe('Previa Um')
      for (const refused of [malformed, long]) {
        expect(refused.statusCode).toBe(422)
        expect(refused.body.code).toBe('VALIDATION_ERROR')
      }
    })

    it('does not use the password as the title', async () => {
      const { cookies } = await createAuthenticatedUser()
      const table = await provisionTable(cookies, 'Previa Senha')
      await supertest(kernel.server)
        .patch(`/tables/${table.slug}/fields/${table.nameId}/archive`)
        .set('Cookie', cookies)
        .expect(200)
      await addField(cookies, table.slug, {
        name: 'Segredo',
        type: 'TEXT_SHORT',
        format: 'PASSWORD',
      })
      const id = await addRow(cookies, table.slug, { segredo: 'minha-senha' })

      const response = await supertest(kernel.server)
        .get(`/tables/${table.slug}/rows/preview`)
        .query({ _id: id })

      expect(response.statusCode).toBe(200)
      expect(String(response.body.title ?? '')).not.toMatch(/^\$2[aby]\$/)
      expect(response.body.title).not.toBe('minha-senha')
    })
  })
})
