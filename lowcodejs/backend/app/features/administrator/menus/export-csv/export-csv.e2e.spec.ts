import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { createMenu } from '#tests/menu-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Menu Export CSV Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  describe('GET /menu/exports/csv', () => {
    it('must return 401 without a token', async () => {
      const response = await supertest(kernel.server).get('/menu/exports/csv')
      expect(response.statusCode).toBe(401)
    })

    it('must return CSV with the correct headers for MASTER', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/menu/exports/csv')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.headers['content-type']).toContain('text/csv')
      expect(response.headers['content-disposition']).toContain('menus-')
    })
  })
})

/**
 * The menu CSV in the API suite (MENU-04): attachment name, header and one
 * row per item; an invalid sort and whoever does not manage are refused.
 */
describe('E2E Menu Export CSV format', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  it('attachment name, header and one row per item; invalid query and whoever does not manage', async () => {
    const { cookies } = await createAuthenticatedUser()
    const outsider = await createOutsider()
    await createMenu(cookies, { name: 'csv um', type: 'SEPARATOR' })
    const exportCsv = (
      query: Record<string, string>,
      who = cookies,
    ): supertest.Test =>
      supertest(kernel.server)
        .get('/menu/exports/csv')
        .query(query)
        .set('Cookie', who)

    const response = await exportCsv({ search: 'csv' })
    const invalid = await exportCsv({ 'order-name': 'x' })
    const denied = await exportCsv({}, outsider.cookies)
    const lines = response.text.trim().split(/\r?\n/)

    expect(response.headers['content-disposition']).toMatch(
      /attachment; filename="menus-\d{4}-\d{2}-\d{2}\.csv"/,
    )
    expect(
      String(lines[0])
        .replace(/"/g, '')
        .replace(/^\uFEFF/, ''),
    ).toBe(
      'ID,Nome,Slug,Tipo,Tabela,Menu pai,URL,Ordem,Inicial,Criado em,Atualizado em',
    )
    expect(lines).toHaveLength(2)
    expect(invalid.statusCode).toBe(422)
    expect(denied.statusCode).toBe(403)
  })
})
