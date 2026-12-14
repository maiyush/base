import {
  PERMISSION_TARGET,
  TABLE_PERMISSION,
  FieldPresets,
  FIELD_NATIVE_LIST,
} from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ImportMenuService from '#extensions/core/tools/tables-import-export/import-menu.service'
import { ObjectIds } from '#repositories/shared/object-id'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { cleanDynamicCollections } from '#tests/database-fixtures'
import { bindDisabledRowGuard } from '#tests/extension-seed-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'
import {
  exportedField,
  packageHeader,
  packagedTable,
} from '#tests/table-package-fixtures'
import {
  fieldPayload,
  grantGroup,
  rowCollection,
  seedTable,
} from '#tests/table-seed-fixtures'

import type { ExportedField } from './export-table.types'

/**
 * The import package is arbitrary source JSON: a direct upload, or a download
 * from the remote catalog through `repository-install`. It carried `methods`, which is a
 * script executed by the runner on the server — `MANAGE_TOOLS` turned into code
 * execution by file upload.
 */
describe('E2E Import Table Controller', () => {
  beforeEach(async () => {
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await stores.menus.collection().deleteMany({})
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})
  })

  const PAYLOAD_CODE = "require('child_process').execSync('id')"

  type RowSeed = {
    _originalId: string
    _originalCreator: string
    titulo: string
  }

  function packageWithMethods(
    rows: RowSeed[] = [],
    extraFields: ExportedField[] = [],
  ): Record<string, unknown> {
    let exportType = 'structure'
    if (rows.length > 0) exportType = 'full'

    return {
      header: packageHeader({
        tableName: 'Pacote Malicioso',
        tableSlug: 'pacote-malicioso',
        exportType,
      }),
      tables: [
        packagedTable({
          slug: 'pacote-malicioso',
          name: 'Pacote Malicioso',
          extra: {
            tableName: 'Pacote Malicioso',
            data: { totalRows: rows.length, rows },
          },
          structure: {
            fields: [exportedField(), ...extraFields],
            fieldOrderList: ['titulo'],
            fieldOrderForm: ['titulo'],
            fieldOrderDetail: ['titulo'],
            methods: {
              onLoad: { code: PAYLOAD_CODE },
              beforeSave: { code: PAYLOAD_CODE },
              afterSave: { code: PAYLOAD_CODE },
            },
          },
        }),
      ],
      menus: [],
    }
  }

  it('imports the table without the package `methods` code', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post('/tools/import-table')
      .set('Cookie', cookies)
      .send({ fileContent: packageWithMethods() })

    expect(response.statusCode).toBe(201)

    const createdDoc = await stores.tables
      .collection()
      .findOne({ _id: response.body.tableId })
    const created = stores.tables.entityOrNull(createdDoc)

    expect(created).not.toBeNull()
    expect(created?.methods.onLoad.code).toBeNull()
    expect(created?.methods.beforeSave.code).toBeNull()
    expect(created?.methods.afterSave.code).toBeNull()
  })

  it('refuses with 422 a package out of the export shape, naming the value', async () => {
    const { cookies } = await createAuthenticatedUser()
    // A package of an older version: the field has no `showInFilter`.
    const { showInFilter: _dropped, ...oldField } = exportedField()
    const table = packagedTable({
      slug: 'pacote-antigo',
      name: 'Pacote Antigo',
    })
    const oldPackage = {
      header: packageHeader({ tableSlug: 'pacote-antigo' }),
      tables: [
        { ...table, structure: { ...table.structure, fields: [oldField] } },
      ],
      menus: [],
    }

    const refused = await supertest(kernel.server)
      .post('/tools/import-table')
      .set('Cookie', cookies)
      .send({ fileContent: oldPackage })
    const accepted = await supertest(kernel.server)
      .post('/tools/import-table')
      .set('Cookie', cookies)
      .send({ fileContent: packageWithMethods() })

    expect(refused.statusCode).toBe(422)
    expect(refused.body.code).toBe('INVALID_IMPORT_STRUCTURE')
    expect(Object.keys(refused.body.errors)).toContain(
      'tables.0.structure.fields.0.showInFilter',
    )
    expect(accepted.statusCode).toBe(201)
  })

  it('removes the tables and fields it created when a later phase fails', async () => {
    const { cookies } = await createAuthenticatedUser()
    const fieldsBefore = await stores.fields.collection().countDocuments({})
    const menus = vi
      .spyOn(getInstanceByToken<ImportMenuService>(ImportMenuService), 'apply')
      .mockRejectedValue(new Error('menus failed'))

    const response = await supertest(kernel.server)
      .post('/tools/import-table')
      .set('Cookie', cookies)
      .send({ fileContent: packageWithMethods() })
    menus.mockRestore()

    expect(response.statusCode).toBe(500)
    expect(response.body.code).toBe('IMPORT_TABLE_ERROR')
    expect(
      await stores.tables
        .collection()
        .countDocuments({ slug: 'pacote-malicioso' }),
    ).toBe(0)
    expect(await stores.fields.collection().countDocuments({})).toBe(
      fieldsBefore,
    )
  })

  it('stores whoever imported as the creator, ignoring `_originalCreator`', async () => {
    const { cookies, user } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post('/tools/import-table')
      .set('Cookie', cookies)
      .send({
        fileContent: packageWithMethods([
          {
            _originalId: '507f1f77bcf86cd799439011',
            _originalCreator: '507f1f77bcf86cd799439012',
            titulo: 'linha do pacote',
          },
        ]),
      })

    expect(response.statusCode).toBe(201)
    expect(response.body.importedRows).toBe(1)

    const imported = await orFail(
      stores.tables.read({ slug: 'pacote-malicioso' }),
    )
    const rows = await (await rowCollection(imported)).find({}).toArray()

    expect(rows).toHaveLength(1)
    const [row] = rows
    expect(String(row?.creator)).toBe(user._id.toString())
    expect(row?._originalCreator).toBeUndefined()
  })

  it('refuses a data import into a table where the account cannot create a row', async () => {
    const { user } = await createAuthenticatedUser()

    // `permissions: null` leaves CREATE_ROW without a binding, and the absence of a binding
    // denies. The owner is another account, so there is no ownership shortcut.
    await stores.tables.create({
      name: 'Alvo',
      slug: 'alvo',
      type: 'TABLE',
      owner: user._id,
      style: 'LIST',
      permissions: null,
      fieldOrderList: [],
      fieldOrderForm: [],
    })

    const intruder = await createAuthenticatedUserInGroup({
      groupSlug: 'importador',
      groupName: 'Importador',
      permissionSlugs: ['USE_TABLE_IMPORT_EXPORT'],
      email: 'importador@lowcodejs.test',
    })

    const response = await supertest(kernel.server)
      .post('/tools/import-table')
      .set('Cookie', intruder.cookies)
      .send({
        fileContent: {
          header: packageHeader({
            tableName: 'Alvo',
            tableSlug: 'alvo',
            exportType: 'data',
          }),
          tables: [
            {
              tableSlug: 'alvo',
              tableName: 'Alvo',
              data: {
                totalRows: 1,
                rows: [{ _originalId: '507f1f77bcf86cd799439011' }],
              },
            },
          ],
          menus: [],
        },
      })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('TABLE_NOT_FOUND')
  })

  /**
   * A non-string `tableSlug` went into the Mongo filter as an
   * operator, and 400 vs 403/201 told which hidden table slugs exist.
   */
  it('refuses a non-string tableSlug before it reaches any query', async () => {
    const { user } = await createAuthenticatedUser()
    await seedTable({ owner: user._id, slug: 'folha-oculta' })
    const prober = await createAuthenticatedUserInGroup({
      groupSlug: 'sonda',
      groupName: 'Sonda',
      permissionSlugs: ['USE_TABLE_IMPORT_EXPORT'],
      email: 'sonda@lowcodejs.test',
    })

    const response = await supertest(kernel.server)
      .post('/tools/import-table')
      .set('Cookie', prober.cookies)
      .send({
        fileContent: {
          header: packageHeader({
            tableName: 'X',
            tableSlug: 'x',
            exportType: 'data',
          }),
          tables: [
            {
              tableSlug: { $regex: '^fo' },
              data: { totalRows: 0, rows: [] },
            },
          ],
          menus: [],
        },
      })

    // The package shape refuses it before any filter: the slug is no text.
    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('INVALID_IMPORT_STRUCTURE')
  })

  /**
   * The data-only branch left before the package inspection, so its tables
   * and rows had no ceiling: one lookup per table and every row inserted
   * (F7-10). The same limits as the full import now hold.
   */
  it('data-only package passes the same package limits', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post('/tools/import-table')
      .set('Cookie', cookies)
      .send({
        fileContent: {
          header: packageHeader({
            tableName: 'X',
            tableSlug: 'x',
            exportType: 'data',
          }),
          tables: Array.from({ length: 51 }, (_, index) => ({
            tableSlug: `tabela-${index}`,
            data: { totalRows: 0, rows: [] },
          })),
          menus: [],
        },
      })

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('PACKAGE_TOO_LARGE')
  })

  /**
   * The package comes from outside (upload or remote catalog) and the menus went straight
   * to `insert`: `javascript:` in the `url` became a clickable link in the menu, and
   * a `parent` cycle (A -> B -> A) recursed endlessly.
   */
  it('the package menus go through the screen rules and a cycle does not hang', async () => {
    const { cookies } = await createAuthenticatedUser()
    const menu = (
      id: string,
      parent: string | null,
      url: string | null,
    ): Record<string, unknown> => ({
      _originalId: id,
      name: 'Menu '.concat(id),
      slug: 'menu-'.concat(id),
      type: 'EXTERNAL',
      parent,
      url,
      html: null,
      order: 0,
      isInitial: false,
      tableSlug: null,
      extension: null,
    })
    const pkg = packageWithMethods()
    pkg.menus = [
      menu('a', 'b', 'javascript:alert(document.cookie)'),
      menu('b', 'a', 'https://exemplo.com'),
    ]

    const response = await supertest(kernel.server)
      .post('/tools/import-table')
      .set('Cookie', cookies)
      .send({ fileContent: pkg })

    expect(response.statusCode).toBe(201)
    const imported = await stores.menus
      .collection()
      .find({ slug: { $in: ['menu-a', 'menu-b'] } })
      .toArray()
    expect(imported).toHaveLength(2)
    const urls = imported.map((item) => item.url)
    expect(urls).not.toContain('javascript:alert(document.cookie)')
  })

  /** Creating a menu through the screen requires MANAGE_MENU; the package is not a side door. */
  it('without MANAGE_MENU the import brings the table and not the menus', async () => {
    await createAuthenticatedUser()
    const importador = await createAuthenticatedUserInGroup({
      groupSlug: 'importador-sem-menu',
      groupName: 'Importador',
      permissionSlugs: ['USE_TABLE_IMPORT_EXPORT', 'CREATE_TABLE'],
      email: 'importador-sem-menu@lowcodejs.test',
    })
    const pkg = packageWithMethods()
    pkg.menus = [
      {
        _originalId: 'x',
        name: 'Menu x',
        slug: 'menu-x',
        type: 'EXTERNAL',
        parent: null,
        url: 'https://exemplo.com',
        html: null,
        order: 0,
        isInitial: false,
        tableSlug: null,
        extension: null,
      },
    ]

    const response = await supertest(kernel.server)
      .post('/tools/import-table')
      .set('Cookie', importador.cookies)
      .send({ fileContent: pkg })

    expect(response.statusCode).toBe(201)
    expect(
      await stores.menus.collection().countDocuments({ slug: 'menu-x' }),
    ).toBe(0)
  })
  /**
   * The package's relationship field pointed, by slug, to any
   * table of the environment outside the package -- and the import bound it without asking whether
   * whoever imports sees that table. From then on the field populated its
   * rows.
   */
  function packageLinkingTo(
    tableSlug: string,
    rows: RowSeed[] = [],
  ): Record<string, unknown> {
    return packageWithMethods(rows, [
      exportedField({
        name: 'Cliente',
        slug: 'cliente',
        type: 'RELATIONSHIP',
        relationship: { tableSlug, fieldSlug: 'name', order: 'asc' },
      }),
    ])
  }

  async function importedRelationship(tableId: string): Promise<unknown> {
    const field = await stores.fields.collection().findOne({
      slug: 'cliente',
      _id: {
        $in: (
          await orFail(stores.tables.collection().findOne({ _id: tableId }))
        ).fields,
      },
    })
    return field?.relationship ?? null
  }

  it('does not bind the relationship to an outside table that whoever imports does not see', async () => {
    const master = await createAuthenticatedUser()
    const nobody = { kind: PERMISSION_TARGET.NOBODY, group: null }
    await seedTable({
      owner: master.user._id,
      slug: 'alheia',
      name: 'Alheia',
      permissions: { VIEW_TABLE: nobody, VIEW_ROW: nobody },
    })
    const importador = await createAuthenticatedUserInGroup({
      groupSlug: 'importador-rel',
      groupName: 'Importador',
      permissionSlugs: ['USE_TABLE_IMPORT_EXPORT', 'CREATE_TABLE'],
      email: 'importador-rel@lowcodejs.test',
    })

    const response = await supertest(kernel.server)
      .post('/tools/import-table')
      .set('Cookie', importador.cookies)
      .send({ fileContent: packageLinkingTo('alheia') })

    expect(response.statusCode).toBe(201)
    expect(await importedRelationship(response.body.tableId)).toBeNull()
  })

  it('binds the relationship when whoever imports sees the outside table', async () => {
    const master = await createAuthenticatedUser()
    await seedTable({
      owner: master.user._id,
      slug: 'visivel',
      name: 'Visivel',
    })

    const response = await supertest(kernel.server)
      .post('/tools/import-table')
      .set('Cookie', master.cookies)
      .send({ fileContent: packageLinkingTo('visivel') })

    expect(response.statusCode).toBe(201)
    expect(await importedRelationship(response.body.tableId)).toMatchObject({
      table: { slug: 'visivel' },
    })
  })

  /**
   * A data-only import into an existing table went straight to
   * insertRaw. Whoever could only create rows set form-hidden fields, native
   * keys (`updater`, `status`) and skipped the row-access write guard.
   */
  describe('data-only import by an account that only creates rows', () => {
    const MANAGER_ID = '507f1f77bcf86cd799439099'

    async function seedOrders(): Promise<{
      tableId: string
      ownerCookies: string[]
      contributorCookies: string[]
    }> {
      await cleanDynamicCollections()
      const owner = await createAuthenticatedUser()
      const { table } = await seedTable({
        owner: owner.user._id,
        slug: 'pedidos',
        fields: [
          ...FIELD_NATIVE_LIST,
          fieldPayload({ name: 'Titulo', slug: 'titulo' }),
          fieldPayload({
            name: 'Aprovado',
            slug: 'aprovado',
            // Out of the form: only who manages the table sets it.
            permissions: FieldPresets.permissions(true, false, true),
          }),
        ],
      })
      const contributor = await createAuthenticatedUserInGroup({
        groupSlug: 'importador-pedidos',
        groupName: 'Importador',
        permissionSlugs: [
          'USE_TABLE_IMPORT_EXPORT',
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.VIEW_ROW,
          TABLE_PERMISSION.CREATE_ROW,
        ],
        email: 'importador-pedidos@lowcodejs.test',
      })
      await grantGroup(String(table._id), 'importador-pedidos', [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.CREATE_ROW,
      ])
      return {
        tableId: String(table._id),
        ownerCookies: owner.cookies,
        contributorCookies: contributor.cookies,
      }
    }

    function dataPackage(): Record<string, unknown> {
      return {
        header: packageHeader({
          tableName: 'Pedidos',
          tableSlug: 'pedidos',
          exportType: 'data',
        }),
        tables: [
          {
            tableSlug: 'pedidos',
            tableName: 'Pedidos',
            data: {
              totalRows: 1,
              rows: [
                {
                  _originalId: '507f1f77bcf86cd799439011',
                  titulo: 'pedido',
                  aprovado: 'sim',
                  updater: MANAGER_ID,
                  status: 'draft',
                },
              ],
            },
          },
        ],
        menus: [],
      }
    }

    async function importedRows(): Promise<Record<string, unknown>[]> {
      const table = await orFail(stores.tables.read({ slug: 'pedidos' }))
      return (await rowCollection(table)).find({}).toArray()
    }

    it('drops form-hidden fields and native keys from the package rows', async () => {
      const { contributorCookies } = await seedOrders()

      const response = await supertest(kernel.server)
        .post('/tools/import-table')
        .set('Cookie', contributorCookies)
        .send({ fileContent: dataPackage() })

      expect(response.statusCode).toBe(201)
      expect(response.body.importedRows).toBe(1)
      const [row] = await importedRows()
      expect(row?.titulo).toBe('pedido')
      expect(row?.aprovado ?? null).toBeNull()
      expect(ObjectIds.idOfOrNull(row?.updater)).not.toBe(MANAGER_ID)
      expect(row?.status ?? null).not.toBe('draft')
    })

    it('does not insert rows the row-access write guard denies', async () => {
      const { tableId, contributorCookies } = await seedOrders()
      await bindDisabledRowGuard(tableId)

      const response = await supertest(kernel.server)
        .post('/tools/import-table')
        .set('Cookie', contributorCookies)
        .send({ fileContent: dataPackage() })

      expect(response.statusCode).toBe(201)
      expect(response.body.importedRows).toBe(0)
      expect(await importedRows()).toHaveLength(0)
    })

    it('whoever manages the table still imports every field', async () => {
      const { ownerCookies } = await seedOrders()

      const response = await supertest(kernel.server)
        .post('/tools/import-table')
        .set('Cookie', ownerCookies)
        .send({ fileContent: dataPackage() })

      expect(response.statusCode).toBe(201)
      const [row] = await importedRows()
      expect(row?.aprovado).toBe('sim')
      expect(ObjectIds.idOfOrNull(row?.updater)).not.toBe(MANAGER_ID)
    })
  })

  /**
   * `structure.slug` came from the file and became the physical
   * table name unchecked. On Postgres `<forum>__mensagens` sat on another
   * table's group storage, `_rel_<id>` on a relationship pivot.
   */
  describe('imported table slug', () => {
    function packageWithSlug(slug: string): Record<string, unknown> {
      return {
        header: packageHeader({ tableName: 'X', tableSlug: slug }),
        tables: [
          packagedTable({
            slug,
            name: 'X',
            structure: { fields: [exportedField()] },
          }),
        ],
        menus: [],
      }
    }

    it.each([
      'canais__mensagens',
      '_rel_507f1f77bcf86cd799439011',
      'paginated',
    ])('refuses the slug %s', async (slug) => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/tools/import-table')
        .set('Cookie', cookies)
        .send({ fileContent: packageWithSlug(slug) })

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('INVALID_TABLE_SLUG')
      expect(await stores.tables.collection().countDocuments({ slug })).toBe(0)
    })

    it('a legacy slug still imports when the table is renamed', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/tools/import-table')
        .set('Cookie', cookies)
        .send({
          fileContent: packageWithSlug('tabela_antiga'),
          tables: [{ slug: 'tabela_antiga', name: 'Tabela Antiga' }],
        })

      expect(response.statusCode).toBe(201)
      expect(response.body.slug).toBe('tabela-antiga')
    })
  })
})
