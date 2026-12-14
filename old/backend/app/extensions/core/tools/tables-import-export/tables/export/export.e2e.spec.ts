import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { relateTables } from '#tests/relationship-api-fixtures'
import { stores } from '#tests/stores-fixtures'
import { addField, addRow, provisionTable } from '#tests/table-api-fixtures'

const EXPORT = '/tools/export-table'

/**
 * Export in the API suite (TOOL-02): the structure without the related one asks for the
 * consent and comes out as a v2 package without the methods code; the full one carries the
 * rows with the source id and without attachments; the data-only one carries neither structure nor
 * menu; and a body out of place is refused.
 */
describe('E2E Tables Import Export Export', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  function exportTables(cookies: string[], body: object): supertest.Test {
    return supertest(kernel.server)
      .post(EXPORT)
      .set('Cookie', cookies)
      .send(body)
  }

  it('structure without the related one asks for consent; with it, a v2 package without methods nor data', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const customers = await provisionTable(cookies, 'Clientes')
    const orders = await provisionTable(cookies, 'Pedidos')
    await relateTables(cookies, orders, customers, { name: 'Cliente' })

    const missing = await exportTables(cookies, {
      slug: orders.slug,
      exportType: 'structure',
    })
    const acknowledged = await exportTables(cookies, {
      slug: orders.slug,
      exportType: 'structure',
      acknowledgeMissingRelationships: true,
    })

    expect(`${missing.statusCode} ${missing.body.code}`).toBe(
      '400 MISSING_RELATED_TABLES',
    )
    expect(String(missing.body.errors?.missingTables)).toContain(customers.slug)
    expect(acknowledged.statusCode).toBe(200)
    expect(acknowledged.body.header).toMatchObject({
      version: '2.0',
      platform: 'lowcodejs',
      tableSlug: orders.slug,
      exportType: 'structure',
      tablesCount: 1,
      exportedBy: user.email,
    })
    expect(acknowledged.body.tables[0].structure.methods).toEqual({
      onLoad: { code: null },
      beforeSave: { code: null },
      afterSave: { code: null },
    })
    expect(acknowledged.body.tables[0]).not.toHaveProperty('data')
  })

  it('full carries the rows with the source id and without attachments; data only carries neither structure nor menu', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Dados')
    await addField(cookies, table.slug, { name: 'Anexo', type: 'FILE' })
    await addRow(cookies, table.slug, { nome: 'a' })
    await addRow(cookies, table.slug, { nome: 'b' })

    const full = await exportTables(cookies, {
      slugs: [table.slug],
      exportType: 'full',
    })
    const data = await exportTables(cookies, {
      slug: table.slug,
      exportType: 'data',
    })
    const exported = full.body.tables[0].data

    expect(full.statusCode).toBe(200)
    expect(exported.totalRows).toBe(2)
    expect(exported.rows[0]).toHaveProperty('_originalId')
    expect(exported.rows[0]).not.toHaveProperty('anexo')
    expect(data.statusCode).toBe(200)
    expect(data.body.tables[0]).not.toHaveProperty('structure')
    expect(data.body.menus).toEqual([])
  })

  it('non-existent slug 404 with the slug; body outside the schema 422; visitor 401', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Publica')
    const invalid = [
      { slug: table.slug },
      { exportType: 'full' },
      { slugs: [], exportType: 'full' },
      { slug: table.slug, exportType: 'tudo' },
    ]

    const missing = await exportTables(cookies, {
      slugs: ['nao-existe-exp', table.slug],
      exportType: 'structure',
    })
    for (const body of invalid) {
      const response = await exportTables(cookies, body)
      expect(
        `${response.statusCode} ${response.body.code}`,
        JSON.stringify(body),
      ).toBe('422 VALIDATION_ERROR')
    }
    const anonymous = await supertest(kernel.server)
      .post(EXPORT)
      .send({ slug: table.slug, exportType: 'structure' })

    expect(`${missing.statusCode} ${missing.body.code}`).toBe(
      '404 TABLE_NOT_FOUND',
    )
    expect(String(missing.body.errors?.slugs)).toContain('nao-existe-exp')
    expect(`${anonymous.statusCode} ${anonymous.body.code}`).toBe(
      '401 AUTHENTICATION_REQUIRED',
    )
  })

  // backend.md §4.6: a table the actor cannot see answers like a missing slug,
  // and before the related-tables check, whose 400 would name the
  // relationships of the hidden table.
  it('hidden table 404 like a missing slug, without naming its related tables', async () => {
    const { cookies } = await createAuthenticatedUser()
    const customers = await provisionTable(cookies, 'Clientes')
    const orders = await provisionTable(cookies, 'Pedidos')
    await relateTables(cookies, orders, customers, { name: 'Cliente' })
    await stores.tables
      .collection()
      .updateOne(
        { slug: orders.slug },
        { $set: { members: [], permissions: null } },
      )
    const intruder = await createAuthenticatedUserInGroup({
      groupSlug: 'exportador-oculta',
      groupName: 'Exportador',
      permissionSlugs: ['USE_TABLE_IMPORT_EXPORT'],
      email: 'exportador-oculta@lowcodejs.test',
    })

    const hidden = await exportTables(intruder.cookies, {
      slug: orders.slug,
      exportType: 'structure',
    })
    const missing = await exportTables(intruder.cookies, {
      slug: 'nao-existe-exp',
      exportType: 'structure',
    })

    expect(`${missing.statusCode} ${missing.body.code}`).toBe(
      '404 TABLE_NOT_FOUND',
    )
    expect(`${hidden.statusCode} ${hidden.body.code}`).toBe(
      '404 TABLE_NOT_FOUND',
    )
    expect(hidden.body.message).toBe(missing.body.message)
    expect(hidden.body.errors).toEqual({ slugs: orders.slug })
    expect(JSON.stringify(hidden.body)).not.toContain(customers.slug)
  })
})
