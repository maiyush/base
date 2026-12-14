import type { Merge } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { ObjectIds } from '#repositories/shared/object-id'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { createMenu } from '#tests/menu-seed-fixtures'
import { resetAllRateLimits } from '#tests/rate-limit-fixtures'
import { relateTables } from '#tests/relationship-api-fixtures'
import { stores } from '#tests/stores-fixtures'
import type { ProvisionedTable } from '#tests/table-api-fixtures'
import { addRow, provisionTable } from '#tests/table-api-fixtures'

const EXPORT = '/tools/export-table'
const IMPORT = '/tools/import-table'

type Structure = {
  slug: string
  name: string
  fields: Array<Record<string, unknown>>
}

type PackagedTable = {
  tableSlug?: string
  structure?: Structure
  data?: unknown
}

type Package = {
  header: Record<string, unknown>
  tables: PackagedTable[]
  menus?: unknown[]
}

/** The package table with structure; the structure export always brings it. */
function structured(
  table: PackagedTable | undefined,
): Merge<PackagedTable, { structure: Structure }> {
  if (!table?.structure) throw new Error('pacote sem estrutura')
  return { ...table, structure: table.structure }
}

/**
 * Import in the API suite (TOOL-02): the colliding package asks to rename and,
 * renamed, goes in as new tables of the actor with the relationship and the
 * rows reconnected; the data-only package appends rows; whoever does not manage
 * menus is not blocked by a conflicting menu; each package outside the rule has
 * its code.
 */
describe('E2E Tables Import Export Import', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
    await stores.menus.collection().deleteMany({})
  })

  function importPackage(cookies: string[], body: object): supertest.Test {
    return supertest(kernel.server)
      .post(IMPORT)
      .set('Cookie', cookies)
      .send(body)
  }

  async function exportPackage(
    cookies: string[],
    body: object,
  ): Promise<Package> {
    const response = await supertest(kernel.server)
      .post(EXPORT)
      .set('Cookie', cookies)
      .send(body)
    expect(response.statusCode).toBe(200)
    return response.body
  }

  type ListedRow = {
    _id: string
    /** 1:N arrives populated; N:N, only the id. */
    cliente?: Array<{ _id: string } | string>
    creator: { _id: string }
  }

  async function listed(cookies: string[], slug: string): Promise<ListedRow[]> {
    const response = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/paginated?perPage=100`)
      .set('Cookie', cookies)
    return response.body.data
  }

  function pick<T extends { name: string }>(items: T[], name: string): T {
    const found = items.find((item) => item.name === name)
    if (!found) throw new Error(`tabela ${name} fora do import`)
    return found
  }

  /**
   * Clientes and Pedidos (P1 -> Ana) exported full and imported again:
   * first without renaming (conflict), then with the two new names.
   */
  async function importRenamedOrders(
    cookies: string[],
    multiple = false,
  ): Promise<{
    conflict: supertest.Response
    imported: supertest.Response
    orders: { slug: string; name: string }
    clients: { slug: string; name: string }
  }> {
    const customers = await provisionTable(cookies, 'Clientes')
    const ordersValue = await provisionTable(cookies, 'Pedidos')
    await relateTables(cookies, ordersValue, customers, {
      name: 'Cliente',
      multiple,
    })
    const ana = await addRow(cookies, customers.slug, { nome: 'Ana' })
    await addRow(cookies, ordersValue.slug, { nome: 'P1', cliente: [ana] })
    const pkg = await exportPackage(cookies, {
      slugs: [ordersValue.slug, customers.slug],
      exportType: 'full',
    })

    const conflict = await importPackage(cookies, { fileContent: pkg })
    const imported = await importPackage(cookies, {
      fileContent: pkg,
      tables: [
        { slug: ordersValue.slug, name: 'Pedidos Imp' },
        { slug: customers.slug, name: 'Clientes Imp' },
      ],
    })
    const tables: Array<{ slug: string; name: string }> =
      imported.body.tables ?? []
    return {
      conflict,
      imported,
      orders: pick(tables, 'Pedidos Imp'),
      clients: pick(tables, 'Clientes Imp'),
    }
  }

  it('the colliding package asks to rename; renamed, it becomes tables of the actor with the link pointing to the new one', async () => {
    const { cookies, user } = await createAuthenticatedUser()

    const { conflict, imported, orders, clients } =
      await importRenamedOrders(cookies)
    const shown = await supertest(kernel.server)
      .get(`/tables/${orders.slug}`)
      .set('Cookie', cookies)
    const rows = await listed(cookies, orders.slug)
    const relation = shown.body.fields.find(
      (field: { slug: string }) => field.slug === 'cliente',
    )

    expect(conflict.statusCode).toBe(400)
    expect(['TABLE_SLUG_ALREADY_EXISTS', 'IMPORT_CONFLICTS']).toContain(
      conflict.body.code,
    )
    expect(conflict.body.errors?.tables).toBeTruthy()
    expect(imported.statusCode).toBe(201)
    expect(Object.keys(imported.body).sort()).toEqual([
      'importedFields',
      'importedMenus',
      'importedRows',
      'slug',
      'tableId',
      'tables',
    ])
    expect(shown.body.methods?.beforeSave?.code ?? null).toBeNull()
    expect(shown.body.owner._id ?? shown.body.owner).toBe(user._id)
    expect(relation.relationship.table.slug).toBe(clients.slug)
    expect(rows).toHaveLength(1)
    expect(itemAt(rows, 0).creator._id).toBe(user._id)
  })

  /**
   * 2.28: the package carries the hydrated Clientes mirror and the pair of fields of the
   * same definition; the import binds both to a new definition, and the backfill
   * stores the link in it.
   */
  it.each([
    ['1:N, a FK na linha', false],
    ['N:N, o vinculo na pivo', true],
  ])(
    'the imported row stays linked to the copy of the related one (%s)',
    async (_, multiple) => {
      const { cookies } = await createAuthenticatedUser()

      const { orders, clients } = await importRenamedOrders(cookies, multiple)
      const rows = await listed(cookies, orders.slug)
      const clientIds = (await listed(cookies, clients.slug)).map(
        (row) => row._id,
      )
      const refs = rows.flatMap((row) =>
        (row.cliente ?? []).map((ref) => ObjectIds.idOfOrNull(ref)),
      )

      expect(refs).toHaveLength(1)
      expect(clientIds).toContain(refs[0])
    },
  )

  it('a data-only package appends the rows to the table that already exists', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Dados')
    await addRow(cookies, table.slug, { nome: 'a' })
    await addRow(cookies, table.slug, { nome: 'b' })
    const pkg = await exportPackage(cookies, {
      slug: table.slug,
      exportType: 'data',
    })

    const imported = await importPackage(cookies, { fileContent: pkg })

    expect(imported.statusCode).toBe(201)
    expect(imported.body).toMatchObject({
      importedFields: 0,
      importedMenus: 0,
      importedRows: 2,
    })
    expect(await listed(cookies, table.slug)).toHaveLength(4)
  })

  it('whoever does not manage menus is not blocked by the conflicting menu and does not import menus', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Com Menu')
    await createMenu(cookies, {
      name: 'Menu Tool',
      type: 'TABLE',
      table: table._id,
    })
    const pkg = await exportPackage(cookies, {
      slug: table.slug,
      exportType: 'structure',
    })
    const importer = await createAuthenticatedUserInGroup({
      groupSlug: 'importa-sem-menu',
      groupName: 'Importa',
      permissionSlugs: ['USE_TABLE_IMPORT_EXPORT', 'CREATE_TABLE'],
      email: 'importa-sem-menu@lowcodejs.test',
    })

    const response = await importPackage(importer.cookies, {
      fileContent: pkg,
      tables: [{ slug: table.slug, name: 'Imp Menu' }],
    })

    expect(pkg.header.menusCount).toBe(1)
    expect(response.statusCode).toBe(201)
    expect(response.body.importedMenus).toBe(0)
  })

  it('each package outside the rule has its code; body outside the schema 422; visitor 401', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table: ProvisionedTable = await provisionTable(cookies, 'Base Imp')
    const pkg = await exportPackage(cookies, {
      slug: table.slug,
      exportType: 'full',
    })
    const copy = (): Package => structuredClone(pkg)
    const first = structured(pkg.tables[0])
    const renamed = (suffix: string): PackagedTable => ({
      ...structuredClone(first),
      tableSlug: `${table.slug}-${suffix}`,
      structure: {
        ...first.structure,
        slug: `${table.slug}-${suffix}`,
        name: `Big ${suffix}`,
      },
    })
    const withFields = (fields: unknown): object => ({
      ...copy(),
      tables: [{ ...first, structure: { ...first.structure, fields } }],
    })
    const nameValue = first.structure.fields.find(
      (field) => field.slug === 'nome',
    )
    const rename = { tables: [{ slug: table.slug, name: 'Renomeada' }] }
    const cases: Array<[object, string]> = [
      [
        {
          fileContent: { ...copy(), header: { ...pkg.header, platform: 'x' } },
        },
        '400 INVALID_PLATFORM',
      ],
      [
        { fileContent: { tables: pkg.tables, menus: [] } },
        '400 INVALID_PLATFORM',
      ],
      [
        {
          fileContent: {
            ...copy(),
            tables: [
              { tableSlug: 'x', data: { totalRows: 0, rows: [] } },
              first,
            ],
          },
        },
        '400 STRUCTURE_REQUIRED',
      ],
      [{ fileContent: { ...copy(), tables: [] } }, '400 STRUCTURE_REQUIRED'],
      [
        {
          fileContent: { ...copy(), tables: [first, renamed('b')] },
          tables: [
            { slug: table.slug, name: 'Mesmo Nome' },
            { slug: `${table.slug}-b`, name: 'Mesmo Nome' },
          ],
        },
        '400 DUPLICATE_TABLE_SLUGS',
      ],
      [
        {
          fileContent: withFields([
            ...first.structure.fields,
            { ...nameValue },
          ]),
          ...rename,
        },
        '400 DUPLICATE_FIELD_SLUGS',
      ],
      [
        {
          fileContent: withFields([
            ...first.structure.fields,
            { ...nameValue, slug: 'sem-nome', name: '' },
          ]),
          ...rename,
        },
        // The export always writes a name: an empty one is out of the shape.
        '422 INVALID_IMPORT_STRUCTURE',
      ],
      [
        { fileContent: withFields('x'), ...rename },
        '422 INVALID_IMPORT_STRUCTURE',
      ],
      [
        {
          fileContent: {
            ...copy(),
            tables: Array.from({ length: 51 }, (_, index) =>
              renamed(`${index}`),
            ),
          },
        },
        '400 PACKAGE_TOO_LARGE',
      ],
      [
        {
          fileContent: {
            header: pkg.header,
            tables: [
              {
                tableSlug: 'nao-existe-imp',
                data: { totalRows: 1, rows: [{ nome: 'x' }] },
              },
            ],
          },
        },
        '400 IMPORT_TABLES_NOT_FOUND',
      ],
      [
        {
          fileContent: {
            header: pkg.header,
            tables: [{ data: { totalRows: 1, rows: [{ nome: 'x' }] } }],
          },
        },
        '400 DATA_TABLE_IDENTITY_MISSING',
      ],
      [{}, '422 VALIDATION_ERROR'],
      [{ fileContent: [] }, '422 VALIDATION_ERROR'],
      [{ fileContent: pkg, name: 'n'.repeat(41) }, '422 VALIDATION_ERROR'],
      [{ fileContent: pkg, jobId: 'j'.repeat(101) }, '422 VALIDATION_ERROR'],
    ]

    for (const [body, expected] of cases) {
      // The route has a quota per window; the loop is a single actor.
      await resetAllRateLimits()
      const response = await importPackage(cookies, body)
      expect(`${response.statusCode} ${response.body.code}`, expected).toBe(
        expected,
      )
    }
    const anonymous = await supertest(kernel.server)
      .post(IMPORT)
      .send({ fileContent: pkg })

    expect(`${anonymous.statusCode} ${anonymous.body.code}`).toBe(
      '401 AUTHENTICATION_REQUIRED',
    )
  })

  it('importing structure without CREATE_TABLE is denied', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Sem CT')
    const pkg = await exportPackage(cookies, {
      slug: table.slug,
      exportType: 'structure',
    })
    const importer = await createAuthenticatedUserInGroup({
      groupSlug: 'importa-sem-create',
      groupName: 'Importa',
      permissionSlugs: ['USE_TABLE_IMPORT_EXPORT'],
      email: 'importa-sem-create@lowcodejs.test',
    })

    const response = await importPackage(importer.cookies, {
      fileContent: pkg,
      tables: [{ slug: table.slug, name: 'Custom Imp' }],
    })

    expect(response.statusCode).toBe(403)
  })
})
