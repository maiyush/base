import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import {
  addField,
  addRow,
  allTypesRow,
  provisionAllTypesTable,
  provisionTable,
  provisionVisibilityTable,
} from '#tests/table-api-fixtures'
import {
  publicPermissions,
  seedTable,
  seedTrashableRows,
} from '#tests/table-seed-fixtures'

describe('E2E Row Export CSV Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('GET /tables/:slug/rows/exports/csv', () => {
    it('exports the active rows with the fields header', async () => {
      const { cookies, ids } = await seedTrashableRows(['Alfa', 'Beta', 'Gama'])
      const trashed = await supertest(kernel.server)
        .patch('/tables/products/rows/bulk-archive')
        .set('Cookie', cookies)
        .send({ ids: [itemAt(ids, 2)] })
      expect(trashed.statusCode).toBe(200)

      const response = await supertest(kernel.server)
        .get('/tables/products/rows/exports/csv')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.headers['content-type']).toMatch(/text\/csv/)
      expect(response.text).toContain('Titulo')
      expect(response.text).toContain('Alfa')
      expect(response.text).toContain('Beta')
      // The trash does not come out in the export.
      expect(response.text).not.toContain('Gama')
    })

    it('404 TABLE_NOT_FOUND for a non-existent table', async () => {
      const { cookies } = await seedTrashableRows([])

      const response = await supertest(kernel.server)
        .get('/tables/nao-existe/rows/exports/csv')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      await seedTrashableRows([])
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get('/tables/products/rows/exports/csv')
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('403 to whom reads the rows but lacks EXPORT_ROW_CSV', async () => {
      const { user } = await createAuthenticatedUser()
      await seedTable({
        owner: user._id,
        permissions: publicPermissions(
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.VIEW_ROW,
        ),
      })
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get('/tables/products/rows/exports/csv')
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    })

    it('403 to whom has EXPORT_ROW_CSV but cannot read the rows', async () => {
      const { user } = await createAuthenticatedUser()
      await seedTable({
        owner: user._id,
        permissions: publicPermissions(
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.EXPORT_ROW_CSV,
        ),
      })
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get('/tables/products/rows/exports/csv')
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    })

    it('200 to whom has both EXPORT_ROW_CSV and VIEW_ROW', async () => {
      const { user } = await createAuthenticatedUser()
      await seedTable({
        owner: user._id,
        permissions: publicPermissions(
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.VIEW_ROW,
          TABLE_PERMISSION.EXPORT_ROW_CSV,
        ),
      })
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get('/tables/products/rows/exports/csv')
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(200)
    })

    it('401 without a session', async () => {
      await seedTrashableRows([])

      const response = await supertest(kernel.server).get(
        '/tables/products/rows/exports/csv',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The export of the API suite (ROW-09) over the "Todos os Tipos" table: the
 * filter holds, the password does not come out as a hash, the response is not cached and the
 * field in the trash does not become a column.
 */
describe('E2E Row Export CSV filtered', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  function exportCsv(
    cookies: string[],
    slug: string,
    query: Record<string, string> = {},
  ): supertest.Test {
    return supertest(kernel.server)
      .get(`/tables/${slug}/rows/exports/csv`)
      .query(query)
      .set('Cookie', cookies)
  }

  it('filters, does not cache, does not leak hash and refuses a long search and a filter with 201 values', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionAllTypesTable(cookies)
    await addRow(cookies, table.slug, allTypesRow({ nome: 'Azulada' }))
    await addRow(
      cookies,
      table.slug,
      allTypesRow({ nome: 'Esverdeada', cor: ['verde'] }),
    )

    const blue = await exportCsv(cookies, table.slug, { cor: 'azul' })
    const longSearch = await exportCsv(cookies, table.slug, {
      search: 'x'.repeat(256),
    })
    const tooMany = await exportCsv(cookies, table.slug, {
      cor: Array.from({ length: 201 }, (_, index) => `v${index}`).join(','),
    })

    expect(blue.statusCode).toBe(200)
    expect(blue.headers['cache-control']).toContain('no-store')
    const head = blue.text.split('\n')[0]
    for (const column of ['Nome', 'Texto', 'Senha', 'Cor'])
      expect(head).toContain(column)
    expect(blue.text).toContain('Azulada')
    expect(blue.text).not.toContain('Esverdeada')
    expect(blue.text).not.toMatch(/\$2[aby]\$/)
    expect(longSearch.statusCode).toBe(422)
    expect(longSearch.body.code).toBe('VALIDATION_ERROR')
    expect(tooMany.statusCode).toBe(400)
    expect(tooMany.body.code).toBe('FILTER_TOO_MANY_VALUES')
  })

  it('a field in the trash does not come out in the export nor in the import template', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Export Lixo')
    const dead = await addField(cookies, table.slug, {
      name: 'Coluna Morta',
      type: 'TEXT_SHORT',
    })
    await addRow(cookies, table.slug, { nome: 'x', 'coluna-morta': 'y' })
    await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/${dead._id}/archive`)
      .set('Cookie', cookies)
      .expect(200)

    const exported = await exportCsv(cookies, table.slug)
    const template = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/imports/csv/template`)
      .set('Cookie', cookies)

    expect(exported.text).not.toContain('Coluna Morta')
    expect(template.text).not.toContain('Coluna Morta')
    expect(template.text.split('\n')[0]).not.toContain('Criado')
  })
})

/**
 * The CSV under field visibility (FLD-09): the field without list does not become a column.
 */
describe('E2E Row Export CSV field visibility', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('the field without list does not become a column', async () => {
    const { cookies } = await createAuthenticatedUser()
    const vis = await provisionVisibilityTable(cookies)

    const response = await supertest(kernel.server)
      .get(`/tables/${vis.slug}/rows/exports/csv`)
      .set('Cookie', vis.custom.cookies)

    expect(response.statusCode).toBe(200)
    expect(response.text.split('\n')[0]).not.toMatch(/sigilo/i)
  })
})
