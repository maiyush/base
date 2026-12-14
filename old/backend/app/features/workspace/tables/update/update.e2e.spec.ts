import {
  PERMISSION_TARGET,
  RELATIONSHIP_ON_DELETE,
  TABLE_PERMISSION,
  TABLE_PROFILE,
  TABLE_STYLE,
  USER_STATUS,
  TablePresets,
} from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import TableMongoRepository from '#repositories/table/table.mongo.repository'
import type { TableRepository } from '#repositories/table/table.repository'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  groupBinding,
} from '#tests/auth-fixtures'
import {
  dropDynamicCollections,
  resetTableSuite,
} from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'
import { MINIMAL_TABLE_PUT, provisionTable } from '#tests/table-api-fixtures'
import {
  fieldPayload,
  rowRepository,
  seedEndpointTable,
  seedSampleTable,
  seedTable,
} from '#tests/table-seed-fixtures'

/** The PUT body without name and description, which each case chooses. */
const BASE_PUT = {
  // Required in the PUT validator: without it every PUT from here came back 422.
  description: 'Tabela de teste',
  logo: null,
  style: TABLE_STYLE.LIST,
  fieldOrderList: [],
  fieldOrderForm: [],
  methods: {
    beforeSave: { code: null },
    afterSave: { code: null },
    onLoad: { code: null },
  },
}

describe('E2E Table Update Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await dropDynamicCollections([
      'my-table',
      'updated-table',
      'clientes',
      'clientes-2',
    ])
  })

  describe('PUT /tables/:slug', () => {
    // The definitions kept the old slug, and the relationship
    // routes match a definition to the route table by slug.
    it('moves the relationship definitions to the new slug on rename', async () => {
      await resetTableSuite({ relationships: true })
      const { cookies, user } = await createAuthenticatedUser()
      const customers = await seedEndpointTable({
        name: 'Clientes',
        slug: 'clientes',
        ownerId: user._id,
        multiple: false,
      })
      const orders = await seedEndpointTable({
        name: 'Pedidos',
        slug: 'pedidos',
        ownerId: user._id,
        multiple: false,
      })
      const created = await supertest(kernel.server)
        .post('/tables/clientes/relationships')
        .set('Cookie', cookies)
        .send({
          name: 'Clientes ↔ Pedidos',
          source: customers,
          target: orders,
          onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
        })
      expect(created.statusCode).toBe(201)
      const table = await stores.tables.read({ _id: customers.table._id })
      if (table) await rowRepository().sync(table)

      const renamed = await supertest(kernel.server)
        .put('/tables/clientes')
        .set('Cookie', cookies)
        .send({ ...BASE_PUT, name: 'Clientes 2', description: null })
      expect(renamed.statusCode).toBe(200)

      const definition = await stores.relationshipDefinitions
        .collection()
        .findOne({ _id: String(created.body._id) })
      expect(definition?.source?.table?.slug).toBe('clientes-2')
    })

    it('must update the table successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const { table, fields } = await seedSampleTable(user._id)
      const field = itemAt(fields, 0)

      // Create the dynamic collection so the rename works
      await rowRepository().sync({
        ...stores.tables.entity(table),
        fields: [stores.fields.entity(field)],
      })

      const response = await supertest(kernel.server)
        .put(`/tables/${table.slug}`)
        .set('Cookie', cookies)
        .send({
          ...BASE_PUT,
          name: 'Updated Table',
          description: 'Updated description',
        })

      expect(response.statusCode).toBe(200)
      expect(response.body.name).toBe('Updated Table')
      expect(response.body.description).toBe('Updated description')
    })

    it('changing the slug field redoes the slug of the existing rows', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const { table, fields } = await seedSampleTable(user._id, {
        fields: [fieldPayload({ name: 'Codigo', slug: 'codigo' })],
      })
      const field = itemAt(fields, 0)

      await rowRepository().sync({
        ...stores.tables.entity(table),
        fields: [stores.fields.entity(field)],
      })

      const created = await supertest(kernel.server)
        .post('/tables/my-table/rows')
        .set('Cookie', cookies)
        .send({ codigo: 'Pedido Audit 2' })
      expect(created.statusCode).toBe(201)

      const response = await supertest(kernel.server)
        .put('/tables/my-table')
        .set('Cookie', cookies)
        .send({
          ...BASE_PUT,
          name: 'My Table',
          description: 'My description',
          rowSlugFieldId: String(field._id),
        })
      expect(response.statusCode).toBe(200)

      const bySlug = await supertest(kernel.server)
        .get('/tables/my-table/rows/by-slug/pedido-audit-2')
        .set('Cookie', cookies)
      expect(bySlug.statusCode).toBe(200)
      expect(bySlug.body._id).toBe(created.body._id)
    })

    it('renames the data collection back when saving the table fails', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { table, fields } = await seedSampleTable(user._id, {
        fields: [fieldPayload({ name: 'Codigo', slug: 'codigo' })],
      })
      await rowRepository().sync({
        ...stores.tables.entity(table),
        fields: [stores.fields.entity(itemAt(fields, 0))],
      })
      const created = await supertest(kernel.server)
        .post('/tables/my-table/rows')
        .set('Cookie', cookies)
        .send({ codigo: 'Antes do rename' })
      expect(created.statusCode).toBe(201)

      const failing = vi
        .spyOn(
          getInstanceByToken<TableRepository>(TableMongoRepository),
          'save',
        )
        .mockRejectedValueOnce(new Error('save failed on purpose'))
      const response = await supertest(kernel.server)
        .put('/tables/my-table')
        .set('Cookie', cookies)
        .send({ ...BASE_PUT, name: 'Renamed Table', description: null })
      failing.mockRestore()

      expect(response.statusCode).toBe(500)
      expect(response.body.code).toBe('WORKSPACE_TABLE_UPDATE_ERROR')
      const stored = await stores.tables
        .collection()
        .findOne({ _id: table._id })
      expect(stored?.slug).toBe('my-table')

      // The row is still read through the old slug: the collection is back.
      const row = await supertest(kernel.server)
        .get(`/tables/my-table/rows/${created.body._id}`)
        .set('Cookie', cookies)
      expect(row.statusCode).toBe(200)
      expect(row.body.codigo).toBe('Antes do rename')
    })

    it('a failed collection rename rolls back the table and the references', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { table } = await seedSampleTable(user._id, {
        fields: [fieldPayload({ name: 'Codigo', slug: 'codigo' })],
      })

      // The rename runs last, after every write of the transaction: its
      // failure has to take the saved table back with it.
      const failing = vi
        .spyOn(
          getInstanceByToken<TableLifecycleService>(TableLifecycleService),
          'rename',
        )
        .mockRejectedValueOnce(new Error('rename failed on purpose'))
      const response = await supertest(kernel.server)
        .put('/tables/my-table')
        .set('Cookie', cookies)
        .send({ ...BASE_PUT, name: 'Renamed Table' })
      failing.mockRestore()

      expect(response.statusCode).toBe(500)
      const stored = await stores.tables
        .collection()
        .findOne({ _id: table._id })
      expect(stored?.slug).toBe('my-table')
      expect(stored?.name).not.toBe('Renamed Table')
    })

    it('answers 404 to a MANAGER on a table owned by someone else that he reaches by no action', async () => {
      // The table owner is someone else; the MANAGER is neither owner nor member and the
      // UPDATE_TABLE binding is NOBODY (default): "edit only yours".
      const owner = await stores.users.create({
        name: 'Owner',
        email: `owner-${Date.now()}@example.com`,
        password: 'irrelevant',
        status: USER_STATUS.ACTIVE,
      })

      const { cookies } = await createAuthenticatedUserInGroup({
        groupSlug: 'manager',
        groupName: 'Manager',
        // The manager has the UPDATE_TABLE capability, but it is not enough: per-table
        // actions go through owner/member/binding, not through the capability.
        permissionSlugs: [
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.UPDATE_TABLE,
          TABLE_PERMISSION.REMOVE_TABLE,
          TABLE_PERMISSION.CREATE_TABLE,
        ],
      })

      const { table } = await seedTable({
        owner: owner._id.toString(),
        fields: [fieldPayload({ name: 'Other Field', slug: 'other-field' })],
        name: 'Foreign Table',
        slug: 'foreign-table',
        description: 'Owned by someone else',
      })

      const response = await supertest(kernel.server)
        .put(`/tables/${table.slug}`)
        .set('Cookie', cookies)
        .send({ ...BASE_PUT, name: 'Hijacked Table', description: 'nope' })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    // C7: `members[].profile` was stored raw, and the guard also recognizes the owner
    // by membership -- whoever reached `UPDATE_TABLE` through the binding
    // declared themselves `OWNER` and took over the table.
    it('must ignore members[].profile from whoever is not the current owner', async () => {
      const owner = await createAuthenticatedUser()
      const intruder = await createAuthenticatedUserInGroup({
        groupSlug: 'colaborador',
        groupName: 'Colaborador',
        permissionSlugs: [
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.UPDATE_TABLE,
        ],
      })

      // The binding is evaluated in the installation plane, which is the request's.
      const permissions = {
        ...TablePresets.defaultPermissions(intruder.groupId),
        ...groupBinding(intruder.groupId, [TABLE_PERMISSION.UPDATE_TABLE]),
      }

      const { table } = await seedTable({
        owner: owner.user._id,
        name: 'My Table',
        slug: 'my-table',
        permissions,
      })

      const response = await supertest(kernel.server)
        .put(`/tables/${table.slug}`)
        .set('Cookie', intruder.cookies)
        .send({
          ...BASE_PUT,
          name: 'My Table',
          description: 'My description',
          members: [{ user: intruder.user._id, profile: TABLE_PROFILE.OWNER }],
        })

      expect(response.statusCode).toBe(200)

      const saved = await stores.tables.collection().findOne({ _id: table._id })
      const member = saved?.members?.find(
        (item: { user: unknown; profile: string }) =>
          String(item.user) === intruder.user._id,
      )
      expect(member?.profile).toBe(TABLE_PROFILE.VIEWER)
    })

    /**
     * Whoever reaches UPDATE_TABLE through a binding opened the table to the public
     * (`permissions` went raw into the `$set`) and rewrote the `_schema` of a
     * group (`groups` likewise). Only the current owner or a privileged one changes
     * `permissions`; of `groups` only the order of the fields the group already has.
     */
    it('a collaborator neither changes permissions nor rewrites groups', async () => {
      const owner = await createAuthenticatedUser()
      const intruder = await createAuthenticatedUserInGroup({
        groupSlug: 'colaborador-perm',
        groupName: 'Colaborador',
        permissionSlugs: [
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.UPDATE_TABLE,
        ],
      })
      const permissions = {
        ...TablePresets.defaultPermissions(intruder.groupId),
        ...groupBinding(intruder.groupId, [TABLE_PERMISSION.UPDATE_TABLE]),
      }
      const { table } = await seedTable({
        owner: owner.user._id,
        name: 'My Table',
        slug: 'my-table',
        permissions,
      })
      await stores.tables.collection().updateOne(
        { _id: table._id },
        {
          $set: {
            groups: [
              { slug: 'itens', name: 'Itens', fields: [], _schema: { a: 1 } },
            ],
          },
        },
      )

      const opened = { ...permissions }
      opened[TABLE_PERMISSION.VIEW_ROW] = {
        kind: PERMISSION_TARGET.PUBLIC,
        group: null,
      }
      const response = await supertest(kernel.server)
        .put(`/tables/${table.slug}`)
        .set('Cookie', intruder.cookies)
        .send({
          ...BASE_PUT,
          name: 'My Table',
          description: 'My description',
          permissions: opened,
          groups: [
            {
              slug: 'itens',
              name: 'Sequestrado',
              fields: [],
              _schema: { injetado: { type: 'String' } },
            },
          ],
        })

      expect(response.statusCode).toBe(200)
      const saved = await stores.tables.collection().findOne({ _id: table._id })
      expect(saved?.permissions?.[TABLE_PERMISSION.VIEW_ROW]?.kind).not.toBe(
        PERMISSION_TARGET.PUBLIC,
      )
      expect(saved?.groups?.[0]?.name).toBe('Itens')
      expect(saved?.groups?.[0]?._schema).toEqual({ a: 1 })
    })
  })
})

describe('E2E Table Update refusals', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('answers 409 TABLE_ALREADY_EXISTS when the new slug is taken and writes nothing', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedSampleTable(user._id)
    await seedTable({
      owner: user._id,
      slug: 'outra',
      name: 'Outra',
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
    })

    const response = await supertest(kernel.server)
      .put(`/tables/${table.slug}`)
      .set('Cookie', cookies)
      .send({ ...BASE_PUT, name: 'Outra', description: null })

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('TABLE_ALREADY_EXISTS')
    const stored = await stores.tables.collection().findOne({ _id: table._id })
    expect(stored?.name).toBe('My Table')
    expect(stored?.slug).toBe('my-table')
  })

  it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedSampleTable(user._id)

    const response = await supertest(kernel.server)
      .put(`/tables/${table.slug}`)
      .set('Cookie', cookies)
      .send({ ...BASE_PUT, name: 'Nova', description: null, style: 'MURAL' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('style')
    const stored = await stores.tables.collection().findOne({ _id: table._id })
    expect(stored?.name).toBe('My Table')
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and writes nothing', async () => {
    const owner = await createAuthenticatedUser()
    const viewer = await createAuthenticatedUserInGroup({
      groupSlug: 'LEITOR',
      groupName: 'Leitor',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.UPDATE_TABLE,
      ],
    })
    const { table } = await seedSampleTable(owner.user._id, {
      permissions: groupBinding(viewer.groupId, [TABLE_PERMISSION.VIEW_TABLE]),
    })

    const response = await supertest(kernel.server)
      .put(`/tables/${table.slug}`)
      .set('Cookie', viewer.cookies)
      .send({ ...BASE_PUT, name: 'Sequestrada', description: null })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    const stored = await stores.tables.collection().findOne({ _id: table._id })
    expect(stored?.name).toBe('My Table')
  })

  it('answers 404 TABLE_NOT_FOUND for a slug that does not exist', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .put('/tables/nao-existe')
      .set('Cookie', cookies)
      .send({ ...BASE_PUT, name: 'Nova', description: null })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('TABLE_NOT_FOUND')
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server)
      .put('/tables/my-table')
      .send({ ...BASE_PUT, name: 'Nova', description: null })

    expect(response.statusCode).toBe(401)
  })

  it.each([
    ['sem methods', { description: null, logo: null }],
    ['sem description', { logo: null, methods: BASE_PUT.methods }],
    [
      'membro que nao e id',
      {
        ...BASE_PUT,
        description: null,
        members: [{ user: 'x', profile: 'OWNER' }],
      },
    ],
    [
      'tipo de binding desconhecido',
      {
        ...BASE_PUT,
        description: null,
        permissions: { VIEW_TABLE: { kind: 'ALGUNS', group: null } },
      },
    ],
  ])('answers 422 VALIDATION_ERROR %s', async (_label, body) => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedSampleTable(user._id)

    const response = await supertest(kernel.server)
      .put(`/tables/${table.slug}`)
      .set('Cookie', cookies)
      .send({ name: 'My Table', ...body })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 422 INVALID_TABLE_SLUG for a name with no slug', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedSampleTable(user._id)

    const response = await supertest(kernel.server)
      .put(`/tables/${table.slug}`)
      .set('Cookie', cookies)
      .send({ ...BASE_PUT, name: '___', description: null })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('INVALID_TABLE_SLUG')
  })

  it('a slug above 255 answers 400 INVALID_PARAMETERS and a table in the trash 404', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedSampleTable(user._id, { trashed: true })

    const long = await supertest(kernel.server)
      .put(`/tables/${'s'.repeat(256)}`)
      .set('Cookie', cookies)
      .send({ ...BASE_PUT, name: 'x', description: null })
    const trashed = await supertest(kernel.server)
      .put('/tables/my-table')
      .set('Cookie', cookies)
      .send({ ...BASE_PUT, name: 'My Table', description: null })

    expect(long.statusCode).toBe(400)
    expect(long.body.code).toBe('INVALID_PARAMETERS')
    expect(trashed.statusCode).toBe(404)
    expect(trashed.body.code).toBe('TABLE_NOT_FOUND')
  })
})

/**
 * Cases of the API suite (TBL-04) over a table created through the route: provisioned
 * with the `nome` field, the natives and the data collection.
 */
describe('E2E Table Update over a provisioned table', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await dropDynamicCollections([
      'atualizar',
      'renomeada',
      'conflito',
      'alvo-lixeira',
      'binding',
      'varios-donos',
    ])
  })

  const provision = provisionTable

  function put(
    cookies: string[],
    slug: string,
    body: Record<string, unknown>,
  ): supertest.Test {
    return supertest(kernel.server)
      .put(`/tables/${slug}`)
      .set('Cookie', cookies)
      .send({ name: 'Atualizar', ...MINIMAL_TABLE_PUT, ...body })
  }

  it('stores description and style; the minimal PUT afterwards does not reset style, order, fieldOrder nor members', async () => {
    const master = await createAuthenticatedUser()
    const other = await createAuthenticatedUserInGroup({
      groupSlug: 'EDITOR_TABELA',
      groupName: 'Editor tabela',
      permissionSlugs: [],
    })
    const table = await provision(master.cookies, 'Atualizar')
    const reversed = [...table.fieldOrderList].reverse()

    await put(master.cookies, table.slug, {
      description: 'd',
      style: TABLE_STYLE.GALLERY,
      fieldOrderList: reversed,
      order: { field: 'nome', direction: 'desc' },
      members: [
        { user: master.user._id, profile: TABLE_PROFILE.OWNER },
        { user: other.user._id, profile: TABLE_PROFILE.EDITOR },
      ],
    }).expect(200)
    const described = await supertest(kernel.server)
      .get(`/tables/${table.slug}`)
      .set('Cookie', master.cookies)
    expect(described.body).toMatchObject({ description: 'd', style: 'GALLERY' })

    await put(master.cookies, table.slug, {}).expect(200)

    const after = await supertest(kernel.server)
      .get(`/tables/${table.slug}`)
      .set('Cookie', master.cookies)
    expect(after.body.style).toBe('GALLERY')
    expect(after.body.fieldOrderList.map(String)).toEqual(reversed)
    expect(after.body.order?.field).toBe('nome')
    expect(
      after.body.members.map((member: { user: string }) => String(member.user)),
    ).toContain(other.user._id)
  })

  it('renaming swaps the slug, keeps the rows and the old slug answers 404', async () => {
    const master = await createAuthenticatedUser()
    const table = await provision(master.cookies, 'Atualizar')
    await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .set('Cookie', master.cookies)
      .send({ nome: 'sobrevive' })
      .expect(201)

    const response = await put(master.cookies, table.slug, {
      name: 'Renomeada',
    })

    expect(response.statusCode).toBe(200)
    expect(response.body.slug).toBe('renomeada')
    const old = await supertest(kernel.server)
      .get(`/tables/${table.slug}`)
      .set('Cookie', master.cookies)
    expect(old.statusCode).toBe(404)
    expect(old.body.code).toBe('TABLE_NOT_FOUND')
    const rows = await supertest(kernel.server)
      .get('/tables/renomeada/rows/paginated')
      .set('Cookie', master.cookies)
    expect(rows.body.meta.total).toBe(1)
  })

  it('the slug of a table in the trash also answers 409 and the table stays on the old slug', async () => {
    const master = await createAuthenticatedUser()
    const table = await provision(master.cookies, 'Conflito')
    const target = await provision(master.cookies, 'Alvo Lixeira')
    await supertest(kernel.server)
      .patch(`/tables/${target.slug}/archive`)
      .set('Cookie', master.cookies)
      .expect(200)

    const response = await put(master.cookies, table.slug, {
      name: 'Conflito',
      slug: target.slug,
    })

    expect(response.statusCode).toBe(409)
    const kept = await supertest(kernel.server)
      .get(`/tables/${table.slug}`)
      .set('Cookie', master.cookies)
    expect(kept.statusCode).toBe(200)
  })

  it('row order, rowSlugFieldId and layoutFields', async () => {
    const master = await createAuthenticatedUser()
    const table = await provision(master.cookies, 'Atualizar')
    for (const nameValue of ['Bravo', 'Alfa', 'Charlie'])
      await supertest(kernel.server)
        .post(`/tables/${table.slug}/rows`)
        .set('Cookie', master.cookies)
        .send({ nome: nameValue })
        .expect(201)

    await put(master.cookies, table.slug, {
      order: { field: 'nome', direction: 'desc' },
    }).expect(200)
    const rows = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/paginated`)
      .set('Cookie', master.cookies)
    expect(rows.body.data.map((row: { nome: string }) => row.nome)).toEqual([
      'Charlie',
      'Bravo',
      'Alfa',
    ])

    await put(master.cookies, table.slug, {
      rowSlugFieldId: table.nameId,
    }).expect(200)
    const withSlug = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .set('Cookie', master.cookies)
      .send({ nome: 'Com Slug De Linha' })
    expect(withSlug.statusCode).toBe(201)
    expect(withSlug.body.sharedRowSlug).toBeTruthy()

    await put(master.cookies, table.slug, {
      layoutFields: { title: table.nameId },
    }).expect(200)
    const show = await supertest(kernel.server)
      .get(`/tables/${table.slug}`)
      .set('Cookie', master.cookies)
    const layout: Record<string, { _id?: string } | string | null> =
      show.body.layoutFields
    expect(JSON.stringify(layout.title)).toContain(table.nameId)
    for (const key of [
      'description',
      'cover',
      'category',
      'startDate',
      'endDate',
      'color',
      'participants',
      'reminder',
    ])
      expect(layout[key] ?? null, key).toBeNull()
  })

  it('a partial permissions map leaves the omitted actions without a binding', async () => {
    const master = await createAuthenticatedUser()
    const reader = await createAuthenticatedUserInGroup({
      groupSlug: 'LEITOR_LINHAS',
      groupName: 'Leitor linhas',
      permissionSlugs: [TABLE_PERMISSION.VIEW_TABLE, TABLE_PERMISSION.VIEW_ROW],
    })
    const table = await provision(master.cookies, 'Atualizar')

    await put(master.cookies, table.slug, {
      permissions: {
        VIEW_TABLE: { kind: PERMISSION_TARGET.PUBLIC, group: null },
      },
    }).expect(200)

    const anonymous = await supertest(kernel.server).get(
      `/tables/${table.slug}`,
    )
    const rows = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/paginated`)
      .set('Cookie', reader.cookies)
    expect(anonymous.statusCode).toBe(200)
    expect(rows.statusCode).toBe(403)
    expect(rows.body.code).toBe('INSUFFICIENT_PERMISSIONS')
  })

  it('a member with UPDATE_TABLE through a binding: does not become OWNER, does not change the owner nor rewrite the scripts', async () => {
    const master = await createAuthenticatedUser()
    const editor = await createAuthenticatedUserInGroup({
      groupSlug: 'EDITOR_BINDING',
      groupName: 'Editor binding',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.UPDATE_TABLE,
      ],
    })
    const table = await provision(master.cookies, 'Binding')
    await put(master.cookies, table.slug, {
      name: 'Binding',
      methods: {
        beforeSave: { code: '// original' },
        afterSave: { code: null },
        onLoad: { code: null },
      },
      permissions: {
        ...TablePresets.defaultPermissions(null),
        ...groupBinding(editor.groupId, [
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.UPDATE_TABLE,
        ]),
      },
    }).expect(200)

    await put(editor.cookies, table.slug, {
      name: 'Binding',
      members: [
        { user: master.user._id, profile: TABLE_PROFILE.OWNER },
        { user: editor.user._id, profile: TABLE_PROFILE.OWNER },
      ],
    }).expect(200)
    const owner = await put(editor.cookies, table.slug, {
      name: 'Binding',
      owner: editor.user._id,
    })
    await put(editor.cookies, table.slug, {
      name: 'Binding',
      methods: {
        beforeSave: { code: 'throw new Error("injetado")' },
        afterSave: { code: null },
        onLoad: { code: null },
      },
    })

    expect(owner.statusCode).toBe(403)
    expect(owner.body.code).toBe('OWNER_CHANGE_FORBIDDEN')
    const saved = await stores.tables.collection().findOne({ slug: table.slug })
    const members: Array<{ user: unknown; profile: string }> =
      saved?.members ?? []
    const mine = members.find(
      (member) => String(member.user) === editor.user._id,
    )
    expect(mine?.profile).toBe(TABLE_PROFILE.VIEWER)
    expect(saved?.methods?.beforeSave?.code).toBe('// original')
  })

  it('an owner change by MASTER leaves only the new owner as OWNER in members', async () => {
    const master = await createAuthenticatedUser()
    const next = await createAuthenticatedUserInGroup({
      groupSlug: 'NOVO_DONO',
      groupName: 'Novo dono',
      permissionSlugs: [],
    })
    const table = await provision(master.cookies, 'Atualizar')

    await put(master.cookies, table.slug, { owner: next.user._id }).expect(200)

    const saved = await stores.tables.collection().findOne({ slug: table.slug })
    expect(String(saved?.owner)).toBe(next.user._id)
    const members: Array<{ user: unknown; profile: string }> =
      saved?.members ?? []
    expect(
      members
        .filter((member) => member.profile === TABLE_PROFILE.OWNER)
        .map((member) => String(member.user)),
    ).toEqual([next.user._id])
  })

  it('a co-OWNER named by the owner does not send the table to the trash', async () => {
    await createAuthenticatedUser()
    const owner = await createAuthenticatedUserInGroup({
      groupSlug: 'DONO_TABELA',
      groupName: 'Dono tabela',
      permissionSlugs: [
        TABLE_PERMISSION.CREATE_TABLE,
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.UPDATE_TABLE,
        TABLE_PERMISSION.REMOVE_TABLE,
      ],
    })
    const coOwner = await createAuthenticatedUserInGroup({
      groupSlug: 'CO_DONO',
      groupName: 'Co-dono',
      permissionSlugs: [TABLE_PERMISSION.VIEW_TABLE],
    })
    const table = await provision(owner.cookies, 'Varios Donos')

    await put(owner.cookies, table.slug, {
      name: 'Varios Donos',
      members: [
        { user: owner.user._id, profile: TABLE_PROFILE.OWNER },
        { user: coOwner.user._id, profile: TABLE_PROFILE.OWNER },
      ],
    }).expect(200)
    const response = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/archive`)
      .set('Cookie', coOwner.cookies)

    expect(response.statusCode).toBe(403)
  })
})
