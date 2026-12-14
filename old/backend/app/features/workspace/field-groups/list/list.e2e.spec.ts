import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { provisionGroupTable } from '#tests/table-api-fixtures'
import { seedGroupTable } from '#tests/table-seed-fixtures'

const base = '/tables/pedidos/groups/itens/fields'

describe('E2E Group Field List Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('GET /tables/:slug/groups/:groupSlug/fields', () => {
    it('lists the group fields in order', async () => {
      const { cookies } = await seedGroupTable('pedidos', [
        { name: 'Descrição', slug: 'descricao' },
        { name: 'Quantidade', slug: 'quantidade' },
      ])

      const response = await supertest(kernel.server)
        .get(base)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(
        response.body.map((field: { slug: string }) => field.slug),
      ).toEqual(['descricao', 'quantidade'])
    })

    it('404 GROUP_NOT_FOUND for a group the table does not have', async () => {
      const { cookies } = await seedGroupTable('pedidos')

      const response = await supertest(kernel.server)
        .get('/tables/pedidos/groups/nao-existe/fields')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('GROUP_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND for a non-existent table', async () => {
      const { cookies } = await seedGroupTable('pedidos')

      const response = await supertest(kernel.server)
        .get('/tables/nao-existe/groups/itens/fields')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      await seedGroupTable('pedidos')
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get(base)
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      await seedGroupTable('pedidos')

      const response = await supertest(kernel.server).get(base)

      expect(response.statusCode).toBe(401)
    })

    it('lists the 7 natives and the subfields, including the one in the trash; a long group slug is refused', async () => {
      const { cookies } = await createAuthenticatedUser()
      const table = await provisionGroupTable(cookies, 'Grupo Lista')
      await supertest(kernel.server)
        .post(
          `/tables/${table.slug}/groups/itens/fields/${table.sub.qtd}/archive`,
        )
        .set('Cookie', cookies)
        .expect(200)

      const response = await supertest(kernel.server)
        .get(`/tables/${table.slug}/groups/itens/fields`)
        .set('Cookie', cookies)
      const long = await supertest(kernel.server)
        .get(`/tables/${table.slug}/groups/${'g'.repeat(256)}/fields`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      const fields: Array<{
        slug: string
        native?: boolean
        trashed?: boolean
      }> = response.body
      expect(fields.filter((field) => field.native)).toHaveLength(7)
      expect(fields.map((field) => field.slug)).toEqual(
        expect.arrayContaining(['descricao', 'qtd', 'segredo']),
      )
      expect(fields.find((field) => field.slug === 'qtd')?.trashed).toBe(true)
      expect([400, 422]).toContain(long.statusCode)
    })
  })
})
