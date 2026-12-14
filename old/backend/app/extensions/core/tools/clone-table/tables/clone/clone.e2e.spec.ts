import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { relateTables } from '#tests/relationship-api-fixtures'
import type { ProvisionedTable } from '#tests/table-api-fixtures'
import { addRow, provisionTable } from '#tests/table-api-fixtures'
import { grantGroup } from '#tests/table-seed-fixtures'

type CloneTable = { tableId: string; slug: string; name: string }

/** The row as the listing returns it: the link comes populated. */
type ListedRow = { _id: string; cliente?: Array<{ _id: string }> }

/**
 * Clone table and template in the API suite (TOOL-01): the related table comes
 * along with the prefixed name and the relationship points to the copy; the
 * data only with `copyDataTableIds`; the batch prefixes and numbers on collision; the
 * templates are born in their style; whoever clones becomes owner and OWNER member.
 */
describe('E2E Clone Table Clone', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  function clone(cookies: string[], body: object): supertest.Test {
    return supertest(kernel.server)
      .post('/tools/clone-table')
      .set('Cookie', cookies)
      .send(body)
  }

  function show(cookies: string[], slug: string): supertest.Test {
    return supertest(kernel.server)
      .get(`/tables/${slug}`)
      .set('Cookie', cookies)
  }

  async function rowsOf(cookies: string[], slug: string): Promise<ListedRow[]> {
    const response = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/paginated?perPage=100`)
      .set('Cookie', cookies)
    return response.body.data
  }

  /** Clientes and Pedidos (`cliente` points to Clientes), one row each. */
  async function provisionOrders(cookies: string[]): Promise<{
    clientes: ProvisionedTable
    pedidos: ProvisionedTable
  }> {
    const customers = await provisionTable(cookies, 'Clientes')
    const orders = await provisionTable(cookies, 'Pedidos')
    await relateTables(cookies, orders, customers, { name: 'Cliente' })
    const ana = await addRow(cookies, customers.slug, { nome: 'Ana' })
    await addRow(cookies, orders.slug, { nome: 'P1', cliente: [ana] })
    return { clientes: customers, pedidos: orders }
  }

  function named(tables: CloneTable[], suffix: string): CloneTable {
    const found = tables.find((table) => table.name.endsWith(suffix))
    expect(found, suffix).toBeDefined()
    return found ?? { tableId: '', slug: '', name: '' }
  }

  it('the related one comes along; the relationship points to the copy; without rows', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { pedidos: orders } = await provisionOrders(cookies)

    const response = await clone(cookies, {
      baseTableId: orders._id,
      name: 'Copia',
    })
    const tables: CloneTable[] = response.body.tables
    const copy = named(tables, 'Pedidos')
    const client = named(tables, 'Clientes')
    const source = await show(cookies, orders.slug)
    const target = await show(cookies, copy.slug)
    const live = (
      fields: Array<{ slug: string; trashed?: boolean }>,
    ): string[] =>
      fields
        .filter((field) => !field.trashed)
        .map((field) => field.slug)
        .sort()
    const relation = target.body.fields.find(
      (field: { slug: string }) => field.slug === 'cliente',
    )

    expect(response.statusCode).toBe(201)
    expect(Object.keys(response.body).sort()).toEqual([
      'fieldIdMap',
      'fieldIdMaps',
      'slug',
      'tableId',
      'tables',
    ])
    expect(tables.map((table) => table.name).sort()).toEqual([
      'Copia Clientes',
      'Copia Pedidos',
    ])
    expect(response.body.tableId).toBe(copy.tableId)
    expect(live(target.body.fields)).toEqual(live(source.body.fields))
    expect(target.body.fieldOrderList).toHaveLength(
      source.body.fieldOrderList.length,
    )
    expect(target.body.owner._id ?? target.body.owner).toBe(user._id)
    expect(relation.relationship.table.slug).toBe(client.slug)
    expect(await rowsOf(cookies, copy.slug)).toEqual([])
  })

  it('copyDataTableIds copies the rows and the link points to the copy of the related one', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { pedidos: orders } = await provisionOrders(cookies)

    const response = await clone(cookies, {
      baseTableId: orders._id,
      name: 'Com Dados',
      copyDataTableIds: [orders._id],
    })
    const tables: CloneTable[] = response.body.tables
    const rows = await rowsOf(cookies, named(tables, 'Pedidos').slug)
    const clientIds = (
      await rowsOf(cookies, named(tables, 'Clientes').slug)
    ).map((row) => row._id)
    const refs = rows.flatMap((row) =>
      [row.cliente ?? []].flat().map((ref: { _id: string }) => ref._id),
    )

    expect(response.statusCode).toBe(201)
    expect(rows).toHaveLength(1)
    expect(refs).toHaveLength(1)
    for (const ref of refs) expect(clientIds).toContain(ref)
  })

  it('the batch prefixes the name and numbers on collision; a template also enters the batch', async () => {
    const { cookies } = await createAuthenticatedUser()
    const customers = await provisionTable(cookies, 'Clientes')
    const publica = await provisionTable(cookies, 'Publica')

    const batch = await clone(cookies, {
      baseTableIds: [customers._id, publica._id],
      name: 'Lote',
    })
    const again = await clone(cookies, {
      baseTableIds: [publica._id],
      name: 'Lote',
    })
    const template = await clone(cookies, {
      baseTableIds: ['CARDS_TEMPLATE'],
      name: 'Lote Modelo',
    })

    expect(
      batch.body.tables.map((table: CloneTable) => table.name).sort(),
    ).toEqual(['Lote Clientes', 'Lote Publica'])
    expect(again.body.tables[0].name).toBe('Lote Publica 2')
    expect(template.statusCode).toBe(201)
  })

  it('CARDS, MOSAIC, CALENDAR, FORUM and DOCUMENTS templates are born in their style; the forum with the welcome message', async () => {
    const { cookies } = await createAuthenticatedUser()
    const templates: Array<[string, string]> = [
      ['CARDS_TEMPLATE', 'CARD'],
      ['MOSAIC_TEMPLATE', 'MOSAIC'],
      ['CALENDAR_TEMPLATE', 'CALENDAR'],
      ['FORUM_TEMPLATE', 'FORUM'],
      ['DOCUMENTS_TEMPLATE', 'FILES'],
    ]

    for (const [baseTableId, style] of templates) {
      const created = await clone(cookies, { baseTableId, name: style })
      const table = await show(cookies, created.body.slug)
      expect(created.statusCode, baseTableId).toBe(201)
      expect(created.body.fieldIdMap, baseTableId).toEqual({})
      expect(table.body.style, baseTableId).toBe(style)
      expect(table.body.fields.length, baseTableId).toBeGreaterThan(7)
    }
    const forum = await rowsOf(cookies, 'forum')

    expect(forum).toHaveLength(1)
    expect(JSON.stringify(forum[0])).toContain('Bem-vindos')
  })

  it('an id that is not a table 404; body outside the schema 422; the expansion name does not cause 409', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { pedidos: orders } = await provisionOrders(cookies)
    const invalid = [
      { name: 'Sem base' },
      { baseTableIds: [], name: 'Sem base' },
      { baseTableId: orders._id, name: 'n'.repeat(41) },
      { baseTableId: orders._id, name: 'com@arroba' },
      { baseTableId: orders._id },
      { baseTableId: 'x'.repeat(256), name: 'Longo' },
    ]

    const notId = await clone(cookies, { baseTableId: 'nao-e-id', name: 'Nx' })
    for (const body of invalid) {
      const response = await clone(cookies, body)
      expect(
        `${response.statusCode} ${response.body.code}`,
        JSON.stringify(body),
      ).toBe('422 VALIDATION_ERROR')
    }
    // The copies would be "Clientes Pedidos" and "Clientes Clientes": none collides.
    const expanded = await clone(cookies, {
      baseTableId: orders._id,
      name: 'Clientes',
    })

    expect(`${notId.statusCode} ${notId.body.code}`).toBe('404 TABLE_NOT_FOUND')
    expect(expanded.statusCode).toBe(201)
  })

  it('whoever clones a table of another account becomes owner and OWNER member; the original owner stays out', async () => {
    const owner = await createAuthenticatedUser()
    const base = await provisionTable(owner.cookies, 'Do Dono')
    const cloner = await createAuthenticatedUserInGroup({
      groupSlug: 'clonador',
      groupName: 'Clonador',
      permissionSlugs: [
        'USE_CLONE_TABLE',
        'CREATE_TABLE',
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
      ],
      email: 'clonador@lowcodejs.test',
    })
    await grantGroup(base._id, 'clonador', [
      TABLE_PERMISSION.VIEW_TABLE,
      TABLE_PERMISSION.VIEW_ROW,
    ])

    const response = await clone(cloner.cookies, {
      baseTableId: base._id,
      name: 'Do Clonador',
    })
    const table = await show(cloner.cookies, response.body.slug)
    const members = (table.body.members ?? []).map(
      (member: { user: string; profile: string }) => ({
        user: member.user,
        profile: member.profile,
      }),
    )

    expect(response.statusCode).toBe(201)
    expect(table.body.owner._id ?? table.body.owner).toBe(cloner.user._id)
    expect(members).toContainEqual({ user: cloner.user._id, profile: 'OWNER' })
    expect(
      members.map((member: { user: string }) => member.user),
    ).not.toContain(owner.user._id)
  })
})
