import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'

describe('E2E User Group Export CSV Controller', () => {
  beforeEach(() => resetSuite())

  describe('GET /user-group/exports/csv', () => {
    it('must return 401 without a token', async () => {
      const response = await supertest(kernel.server).get(
        '/user-group/exports/csv',
      )
      expect(response.statusCode).toBe(401)
    })

    it('must return CSV with the correct headers for MASTER', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/user-group/exports/csv')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.headers['content-type']).toContain('text/csv')
      expect(response.headers['content-disposition']).toContain('grupos-')
    })

    it('opens with the fixed header and the dated name', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/user-group/exports/csv')
        .set('Cookie', cookies)

      expect(response.headers['content-disposition']).toMatch(
        /attachment; filename="grupos-\d{4}-\d{2}-\d{2}\.csv"/,
      )
      // trim() removes the leading BOM along with the whitespace.
      const [header = ''] = response.text.trim().split(/\r?\n/)
      expect(
        header.split(/[;,]/).map((cell) => cell.replace(/"/g, '')),
      ).toEqual([
        'ID',
        'Nome',
        'Slug',
        'Descrição',
        'Quantidade de Permissões',
        'Criado em',
        'Atualizado em',
      ])
    })

    it.each([{ trashed: 'talvez' }, { 'order-name': 'x' }])(
      'answers 422 VALIDATION_ERROR for the query %o',
      async (query) => {
        const { cookies } = await createAuthenticatedUser()

        const response = await supertest(kernel.server)
          .get('/user-group/exports/csv')
          .query(query)
          .set('Cookie', cookies)

        expect(response.statusCode).toBe(422)
        expect(response.body.code).toBe('VALIDATION_ERROR')
      },
    )
  })
})
