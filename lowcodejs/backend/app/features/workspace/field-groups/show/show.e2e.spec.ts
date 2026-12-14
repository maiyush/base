import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { provisionGroupTable } from '#tests/table-api-fixtures'
import { seedGroupTable } from '#tests/table-seed-fixtures'

const base = '/tables/pedidos/groups/itens/fields'

describe('E2E Group Field Show Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('GET /tables/:slug/groups/:groupSlug/fields/:fieldId', () => {
    it('shows the group field', async () => {
      const { cookies, inner } = await seedGroupTable('pedidos')

      const response = await supertest(kernel.server)
        .get(`${base}/${itemAt(inner, 0)._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.slug).toBe('descricao')
    })

    it('404 for a parent table field: the group does not reach an outside field', async () => {
      const { cookies, table } = await seedGroupTable('pedidos')

      const response = await supertest(kernel.server)
        .get(`${base}/${itemAt(table.fields, 0)._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('FIELD_NOT_FOUND')
    })

    it('404 GROUP_NOT_FOUND for a group the table does not have', async () => {
      const { cookies, inner } = await seedGroupTable('pedidos')

      const response = await supertest(kernel.server)
        .get(`/tables/pedidos/groups/nao-existe/fields/${itemAt(inner, 0)._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('GROUP_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { inner } = await seedGroupTable('pedidos')
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get(`${base}/${itemAt(inner, 0)._id}`)
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const { inner } = await seedGroupTable('pedidos')

      const response = await supertest(kernel.server).get(
        `${base}/${itemAt(inner, 0)._id}`,
      )

      expect(response.statusCode).toBe(401)
    })

    it('opens the trashed subfield; missing and "abc" 404; long id refused', async () => {
      const { cookies } = await createAuthenticatedUser()
      const table = await provisionGroupTable(cookies, 'Grupo Show')
      const base = `/tables/${table.slug}/groups/itens/fields`
      await supertest(kernel.server)
        .post(`${base}/${table.sub.qtd}/archive`)
        .set('Cookie', cookies)
        .expect(200)
      const read = (id: string): supertest.Test =>
        supertest(kernel.server).get(`${base}/${id}`).set('Cookie', cookies)

      const trashed = await read(table.sub.qtd)
      const missing = await read('000000000000000000000000')
      const word = await read('abc')
      const long = await read('a'.repeat(256))

      expect(trashed.statusCode).toBe(200)
      expect(trashed.body.trashed).toBe(true)
      for (const response of [missing, word]) {
        expect(response.statusCode).toBe(404)
        expect(response.body.code).toBe('FIELD_NOT_FOUND')
      }
      expect([400, 422]).toContain(long.statusCode)
    })
  })
})
