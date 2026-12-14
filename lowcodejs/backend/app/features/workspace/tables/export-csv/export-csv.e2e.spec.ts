import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedTable } from '#tests/table-seed-fixtures'

describe('E2E Table Export CSV Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.tables)
  })

  describe('GET /tables/exports/csv', () => {
    it('must return 401 without a token', async () => {
      const response = await supertest(kernel.server).get('/tables/exports/csv')
      expect(response.statusCode).toBe(401)
    })

    // F2-11: the denial came from the table guard's 400 `TABLE_REQUIRED`, a
    // side effect of the route having no `:slug`. Now it is the explicit guard.
    it('403 FORBIDDEN for whoever is not privileged', async () => {
      await createAuthenticatedUser()
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get('/tables/exports/csv')
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('FORBIDDEN')
    })

    it('must return CSV with the correct headers for MASTER', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/tables/exports/csv')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.headers['content-type']).toContain('text/csv')
      expect(response.headers['content-disposition']).toContain('tabelas-')
    })

    it('opens with BOM and the fixed header; search and _ids filter the rows', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { table: clients } = await seedTable({
        owner: user._id,
        name: 'Clientes',
        slug: 'clientes',
      })
      await seedTable({
        owner: user._id,
        name: 'Estilo List',
        slug: 'estilo-list',
      })

      const searched = await supertest(kernel.server)
        .get('/tables/exports/csv')
        .query({ search: 'estilo' })
        .set('Cookie', cookies)
      const byIds = await supertest(kernel.server)
        .get('/tables/exports/csv')
        .query({ _ids: clients._id })
        .set('Cookie', cookies)

      expect(searched.statusCode).toBe(200)
      expect(searched.headers['content-disposition']).toMatch(
        /attachment; filename="tabelas-\d{4}-\d{2}-\d{2}\.csv"/,
      )
      expect(searched.text.charCodeAt(0)).toBe(0xfeff)
      const [header] = searched.text.trim().split(/\r?\n/)
      expect(header).toBe(
        '"ID","Nome","Slug","Tipo","Estilo","Proprietário","Lixeira","Criado em","Atualizado em"',
      )
      expect(searched.text).toContain('estilo-list')
      expect(searched.text).not.toContain('"clientes"')
      expect(byIds.text.trim().split(/\r?\n/).filter(Boolean)).toHaveLength(2)
    })

    it.each([{ trashed: 'talvez' }, { 'order-name': 'up' }])(
      'answers 422 VALIDATION_ERROR for the query %o',
      async (query) => {
        const { cookies } = await createAuthenticatedUser()

        const response = await supertest(kernel.server)
          .get('/tables/exports/csv')
          .query(query)
          .set('Cookie', cookies)

        expect(response.statusCode).toBe(422)
        expect(response.body.code).toBe('VALIDATION_ERROR')
      },
    )
  })
})
