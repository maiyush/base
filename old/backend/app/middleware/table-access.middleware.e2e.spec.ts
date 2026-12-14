import {
  PERMISSION_TARGET,
  ROLE,
  TABLE_PERMISSION,
  TABLE_PROFILE,
  USER_STATUS,
  type ValueOf,
  TablePresets,
} from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createOutsider,
  grantBinding,
  groupBinding,
} from '#tests/auth-fixtures'
import {
  dropDynamicCollections,
  resetTableSuite,
} from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  addField,
  addGroupField,
  addItemsGroup,
  addRow,
  MINIMAL_TABLE_PUT,
  provisionTable,
  PUBLIC_FIELD_PERMISSIONS,
} from '#tests/table-api-fixtures'
import { publicPermissions, seedTable } from '#tests/table-seed-fixtures'
import {
  installationGroup,
  openRecoverySession,
} from '#tests/user-seed-fixtures'

/**
 * Per-table access (`TableAccessMiddleware`): the action permission against the
 * `:slug` table. Route: `GET /tables/:slug/rows/paginated` (VIEW_ROW).
 */
describe('TableAccessMiddleware', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('the table owner passes', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedTable({ owner: user._id })

    const response = await supertest(kernel.server)
      .get('/tables/products/rows/paginated')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
  })

  it('answers a table the actor reaches by no action exactly like a missing slug', async () => {
    const { user } = await createAuthenticatedUser()
    await seedTable({ owner: user._id })
    const outsider = await createOutsider()

    const hidden = await supertest(kernel.server)
      .get('/tables/products/rows/paginated')
      .set('Cookie', outsider.cookies)
    const missing = await supertest(kernel.server)
      .get('/tables/nao-existe/rows/paginated')
      .set('Cookie', outsider.cookies)

    expect(hidden.statusCode).toBe(404)
    expect(hidden.body.code).toBe('TABLE_NOT_FOUND')
    expect(hidden.body).toEqual(missing.body)
  })

  it('403 to whom sees the table but lacks the action', async () => {
    const { user } = await createAuthenticatedUser()
    await seedTable({
      owner: user._id,
      permissions: publicPermissions(TABLE_PERMISSION.VIEW_TABLE),
    })
    const outsider = await createOutsider()

    const response = await supertest(kernel.server)
      .get('/tables/products/rows/paginated')
      .set('Cookie', outsider.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
  })

  it('404 TABLE_NOT_FOUND for a slug that does not exist, with a session', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .get('/tables/nao-existe/rows/paginated')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('TABLE_NOT_FOUND')
  })

  it('401 for a visitor on a slug that does not exist: 404 would be an existence oracle', async () => {
    const response = await supertest(kernel.server).get(
      '/tables/nao-existe/rows/paginated',
    )

    expect(response.statusCode).toBe(401)
  })

  it('a visitor reads a table with the public action', async () => {
    const { user } = await createAuthenticatedUser()
    await seedTable({
      owner: user._id,
      permissions: publicPermissions(
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
      ),
    })

    const response = await supertest(kernel.server).get(
      '/tables/products/rows/paginated',
    )

    expect(response.statusCode).toBe(200)
  })
})

/**
 * The access matrix of the API suite (TACC-01..04) over a table created through the
 * route: member profiles on a closed table, a group binding, a public table
 * and a privileged account. The members come from a group with the capabilities of
 * REGISTERED (the collaborators add the edit and remove of rows): it is the profile that
 * allows the rest.
 */
describe('TableAccessMiddleware: profiles, binding and visitor', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await dropDynamicCollections(['privada', 'por-grupo', 'publica'])
  })

  const REGISTERED_LIKE = [
    TABLE_PERMISSION.VIEW_TABLE,
    TABLE_PERMISSION.VIEW_FIELD,
    TABLE_PERMISSION.VIEW_ROW,
    TABLE_PERMISSION.CREATE_ROW,
  ]
  async function member(
    slug: string,
    extra: ReadonlyArray<ValueOf<typeof TABLE_PERMISSION>> = [],
  ): ReturnType<typeof createAuthenticatedUserInGroup> {
    return createAuthenticatedUserInGroup({
      groupSlug: `PERFIL_${slug}`,
      groupName: `Perfil ${slug}`,
      permissionSlugs: [...REGISTERED_LIKE, ...extra],
    })
  }
  // A collaborator profile only grants what the account group also has (DECISIONS #65).
  const COLLABORATOR = [
    TABLE_PERMISSION.UPDATE_ROW,
    TABLE_PERMISSION.REMOVE_ROW,
  ] as const

  const provision = provisionTable

  it('profiles on the closed table: table, fields and rows', async () => {
    const master = await createAuthenticatedUser()
    const admin = await member('ADMIN', COLLABORATOR)
    const editor = await member('EDITOR', COLLABORATOR)
    const contributor = await member('CONTRIB', COLLABORATOR)
    const viewer = await member('VIEWER', COLLABORATOR)
    const stranger = await member('ESTRANHO')
    const table = await provision(master.cookies, 'Privada', {
      permissions: TablePresets.defaultPermissions(null),
      members: [
        { user: master.user._id, profile: TABLE_PROFILE.OWNER },
        { user: admin.user._id, profile: TABLE_PROFILE.ADMIN },
        { user: editor.user._id, profile: TABLE_PROFILE.EDITOR },
        { user: contributor.user._id, profile: TABLE_PROFILE.CONTRIBUTOR },
        { user: viewer.user._id, profile: TABLE_PROFILE.VIEWER },
      ],
    })
    const ownerRow = await addRow(master.cookies, table.slug, {
      nome: 'L_OWNER',
    })
    const contributorRow = await addRow(contributor.cookies, table.slug, {
      nome: 'L_CONTRIB',
    })
    const actors = [
      { name: 'ADMIN', cookies: admin.cookies },
      { name: 'EDITOR', cookies: editor.cookies },
      { name: 'CONTRIB', cookies: contributor.cookies },
      { name: 'VIEWER', cookies: viewer.cookies },
      { name: 'ESTRANHO', cookies: stranger.cookies },
    ]
    // [view table, edit table, create field, view field, create row,
    //  edit foreign row, edit the contributor own row, delete, list]. The delete
    //  hits a row already in the trash, which only the MASTER removes for good.
    const expected: Record<string, number[]> = {
      ADMIN: [200, 403, 201, 200, 201, 200, 200, 403, 200],
      EDITOR: [200, 403, 403, 403, 201, 200, 200, 403, 200],
      CONTRIB: [200, 403, 403, 403, 201, 403, 200, 403, 200],
      VIEWER: [200, 403, 403, 403, 403, 403, 403, 403, 200],
      ESTRANHO: [404, 404, 404, 404, 404, 404, 404, 404, 404],
    }

    for (const actor of actors) {
      const disposable = await addRow(master.cookies, table.slug, {
        nome: 'descartavel',
      })
      await supertest(kernel.server)
        .patch(`/tables/${table.slug}/rows/${disposable}/archive`)
        .set('Cookie', master.cookies)
        .expect(200)
      const statuses = [
        (
          await supertest(kernel.server)
            .get(`/tables/${table.slug}`)
            .set('Cookie', actor.cookies)
        ).statusCode,
        (
          await supertest(kernel.server)
            .put(`/tables/${table.slug}`)
            .set('Cookie', actor.cookies)
            .send({ name: 'Privada', ...MINIMAL_TABLE_PUT })
        ).statusCode,
        (
          await supertest(kernel.server)
            .post(`/tables/${table.slug}/fields`)
            .set('Cookie', actor.cookies)
            .send({
              name: `Campo ${actor.name}`,
              type: 'TEXT_SHORT',
              permissions: PUBLIC_FIELD_PERMISSIONS,
            })
        ).statusCode,
        (
          await supertest(kernel.server)
            .get(`/tables/${table.slug}/fields/${table.nameId}`)
            .set('Cookie', actor.cookies)
        ).statusCode,
        (
          await supertest(kernel.server)
            .post(`/tables/${table.slug}/rows`)
            .set('Cookie', actor.cookies)
            .send({ nome: `nova ${actor.name}` })
        ).statusCode,
        (
          await supertest(kernel.server)
            .put(`/tables/${table.slug}/rows/${ownerRow}`)
            .set('Cookie', actor.cookies)
            .send({ nome: 'L_OWNER' })
        ).statusCode,
        (
          await supertest(kernel.server)
            .put(`/tables/${table.slug}/rows/${contributorRow}`)
            .set('Cookie', actor.cookies)
            .send({ nome: 'L_CONTRIB' })
        ).statusCode,
        (
          await supertest(kernel.server)
            .delete(`/tables/${table.slug}/rows/${disposable}`)
            .set('Cookie', actor.cookies)
        ).statusCode,
        (
          await supertest(kernel.server)
            .get(`/tables/${table.slug}/rows/paginated`)
            .set('Cookie', actor.cookies)
        ).statusCode,
      ]
      expect(statuses, actor.name).toEqual(expected[actor.name])
    }

    const refused = await supertest(kernel.server)
      .put(`/tables/${table.slug}/rows/${ownerRow}`)
      .set('Cookie', contributor.cookies)
      .send({ nome: 'L_OWNER' })
    expect(refused.body.code).toBe('OWN_ROW_ONLY')
    const batch = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/rows/bulk-archive`)
      .set('Cookie', contributor.cookies)
      .send({ ids: [ownerRow, contributorRow] })
    expect(batch.statusCode).toBe(200)
    expect(batch.body.modified).toBe(1)
  })

  it('the CONTRIBUTOR OWN profile beats a more permissive group binding', async () => {
    const master = await createAuthenticatedUser()
    const custom = await createAuthenticatedUserInGroup({
      groupSlug: 'CUSTOM_OWN',
      groupName: 'Custom own',
      permissionSlugs: [...REGISTERED_LIKE, TABLE_PERMISSION.UPDATE_ROW],
    })
    const table = await provision(master.cookies, 'Privada', {
      permissions: {
        ...TablePresets.defaultPermissions(null),
        ...groupBinding(custom.groupId, [TABLE_PERMISSION.UPDATE_ROW]),
      },
      members: [
        { user: master.user._id, profile: TABLE_PROFILE.OWNER },
        { user: custom.user._id, profile: TABLE_PROFILE.CONTRIBUTOR },
      ],
    })
    const ownerRow = await addRow(master.cookies, table.slug, {
      nome: 'do dono',
    })

    const response = await supertest(kernel.server)
      .put(`/tables/${table.slug}/rows/${ownerRow}`)
      .set('Cookie', custom.cookies)
      .send({ nome: 'via binding' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('OWN_ROW_ONLY')
  })

  it('group binding: reads, creates and edits; without REMOVE_ROW does not delete; outside the group 404', async () => {
    const master = await createAuthenticatedUser()
    const custom = await createAuthenticatedUserInGroup({
      groupSlug: 'CUSTOM_GRUPO',
      groupName: 'Custom grupo',
      permissionSlugs: [
        ...REGISTERED_LIKE,
        TABLE_PERMISSION.UPDATE_ROW,
        TABLE_PERMISSION.REMOVE_ROW,
      ],
    })
    const outside = await member('FORA')
    const table = await provision(master.cookies, 'Por Grupo', {
      permissions: {
        ...TablePresets.defaultPermissions(null),
        ...groupBinding(custom.groupId, [
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.VIEW_ROW,
          TABLE_PERMISSION.CREATE_ROW,
          TABLE_PERMISSION.UPDATE_ROW,
        ]),
      },
    })

    const list = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/paginated`)
      .set('Cookie', custom.cookies)
    const rowId = await addRow(custom.cookies, table.slug, { nome: 'custom' })
    const edit = await supertest(kernel.server)
      .put(`/tables/${table.slug}/rows/${rowId}`)
      .set('Cookie', custom.cookies)
      .send({ nome: 'editado' })
    // Permanent deletion only from the trash: MASTER sends it first.
    await supertest(kernel.server)
      .patch(`/tables/${table.slug}/rows/${rowId}/archive`)
      .set('Cookie', master.cookies)
      .expect(200)
    const removal = await supertest(kernel.server)
      .delete(`/tables/${table.slug}/rows/${rowId}`)
      .set('Cookie', custom.cookies)
    const foreign = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/paginated`)
      .set('Cookie', outside.cookies)

    expect(list.statusCode).toBe(200)
    expect(edit.statusCode).toBe(200)
    expect(removal.statusCode).toBe(403)
    expect(removal.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(foreign.statusCode).toBe(404)
    expect(foreign.body.code).toBe('TABLE_NOT_FOUND')
  })

  it('in the binding group without the capability, the action answers 403 (intersection)', async () => {
    const master = await createAuthenticatedUser()
    const writer = await member('SEM_UPDATE')
    const binding = groupBinding(writer.groupId, [
      TABLE_PERMISSION.VIEW_TABLE,
      TABLE_PERMISSION.VIEW_ROW,
      TABLE_PERMISSION.CREATE_ROW,
      TABLE_PERMISSION.UPDATE_ROW,
    ])
    const table = await provision(master.cookies, 'Por Grupo', {
      permissions: { ...TablePresets.defaultPermissions(null), ...binding },
    })
    const rowId = await addRow(writer.cookies, table.slug, { nome: 'minha' })

    const response = await supertest(kernel.server)
      .put(`/tables/${table.slug}/rows/${rowId}`)
      .set('Cookie', writer.cookies)
      .send({ nome: 'x' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
  })

  it('a group binding without a group or with a deleted group answers 404, without 500', async () => {
    const master = await createAuthenticatedUser()
    const reader = await member('LEITOR_GRUPO')
    const gone = await createAuthenticatedUserInGroup({
      groupSlug: 'GRUPO_APAGADO',
      groupName: 'Grupo apagado',
      permissionSlugs: [TABLE_PERMISSION.VIEW_ROW],
    })
    await TenantScope.runInInstallationScope(() =>
      stores.userGroups.collection().deleteOne({ _id: gone.groupId }),
    )

    for (const group of [null, gone.groupId]) {
      await stores.tables.collection().deleteMany({})
      await dropDynamicCollections(['privada'])
      const table = await provision(master.cookies, 'Privada', {
        permissions: {
          ...TablePresets.defaultPermissions(null),
          [TABLE_PERMISSION.VIEW_ROW]: {
            kind: PERMISSION_TARGET.GROUP,
            group,
          },
        },
      })

      const response = await supertest(kernel.server)
        .get(`/tables/${table.slug}/rows/paginated`)
        .set('Cookie', reader.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    }
  })

  it('a visitor on the public table reads and creates without creator, but does not edit nor read the field', async () => {
    const master = await createAuthenticatedUser()
    const open = grantBinding({ kind: PERMISSION_TARGET.PUBLIC, group: null }, [
      TABLE_PERMISSION.VIEW_TABLE,
      TABLE_PERMISSION.VIEW_ROW,
      TABLE_PERMISSION.CREATE_ROW,
    ])
    const table = await provision(master.cookies, 'Publica', {
      permissions: { ...TablePresets.defaultPermissions(null), ...open },
    })

    const list = await supertest(kernel.server).get(
      `/tables/${table.slug}/rows/paginated`,
    )
    const created = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .send({ nome: 'anonimo' })
    const read = await supertest(kernel.server).get(
      `/tables/${table.slug}/rows/${created.body._id}`,
    )
    const forged = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .send({ nome: 'x', creator: master.user._id })
    const edit = await supertest(kernel.server)
      .put(`/tables/${table.slug}/rows/${created.body._id}`)
      .send({ nome: 'y' })
    const field = await supertest(kernel.server).get(
      `/tables/${table.slug}/fields/${table.nameId}`,
    )

    expect(list.statusCode).toBe(200)
    expect(created.statusCode).toBe(201)
    expect(created.body.creator ?? null).toBeNull()
    expect(read.statusCode).toBe(200)
    expect(forged.statusCode).toBe(422)
    expect(edit.statusCode).toBe(401)
    expect(edit.body.code).toBe('AUTHENTICATION_REQUIRED')
    expect(field.statusCode).toBe(401)
    expect(field.body.code).toBe('AUTHENTICATION_REQUIRED')
  })

  it('a visitor opens the row by the slug on a public table with rowSlugFieldId', async () => {
    const master = await createAuthenticatedUser()
    const created = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', master.cookies)
      .send({ name: 'Publica' })
    const fields: Array<{ _id: string; slug: string }> = (
      await supertest(kernel.server)
        .get(`/tables/${created.body.slug}`)
        .set('Cookie', master.cookies)
    ).body.fields
    const nameId = String(fields.find((field) => field.slug === 'nome')?._id)
    await supertest(kernel.server)
      .put(`/tables/${created.body.slug}`)
      .set('Cookie', master.cookies)
      .send({
        name: 'Publica',
        ...MINIMAL_TABLE_PUT,
        rowSlugFieldId: nameId,
        permissions: {
          ...TablePresets.defaultPermissions(null),
          ...grantBinding({ kind: PERMISSION_TARGET.PUBLIC, group: null }, [
            TABLE_PERMISSION.VIEW_TABLE,
            TABLE_PERMISSION.VIEW_FIELD,
            TABLE_PERMISSION.VIEW_ROW,
            TABLE_PERMISSION.CREATE_ROW,
          ]),
        },
      })
      .expect(200)
    const row = await supertest(kernel.server)
      .post(`/tables/${created.body.slug}/rows`)
      .set('Cookie', master.cookies)
      .send({ nome: 'Linha Publica' })

    const response = await supertest(kernel.server).get(
      `/tables/${created.body.slug}/rows/by-slug/${row.body.sharedRowSlug}`,
    )

    expect(row.body.sharedRowSlug).toBeTruthy()
    expect(response.statusCode).toBe(200)
    expect(response.body._id).toBe(row.body._id)
  })

  it('an ADMINISTRATOR outside members passes every action of the closed table', async () => {
    const master = await createAuthenticatedUser()
    const admin = await createAuthenticatedUserInGroup({
      groupSlug: 'VIRA_ADMIN',
      groupName: 'Vira admin',
      permissionSlugs: [],
    })
    const administrator = await installationGroup(ROLE.ADMINISTRATOR)
    await stores.users
      .collection()
      .updateOne(
        { _id: admin.user._id },
        { $set: { group: administrator._id, groups: [administrator._id] } },
      )
    const table = await provision(master.cookies, 'Privada', {
      permissions: TablePresets.defaultPermissions(null),
    })

    const show = await supertest(kernel.server)
      .get(`/tables/${table.slug}`)
      .set('Cookie', admin.cookies)
    const rows = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/paginated`)
      .set('Cookie', admin.cookies)
    const field = await supertest(kernel.server)
      .get(`/tables/${table.slug}/fields/${table.nameId}`)
      .set('Cookie', admin.cookies)
    const rowId = await addRow(admin.cookies, table.slug, { nome: 'admin' })
    const edit = await supertest(kernel.server)
      .put(`/tables/${table.slug}/rows/${rowId}`)
      .set('Cookie', admin.cookies)
      .send({ nome: 'admin editou' })
    const trash = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/rows/${rowId}/archive`)
      .set('Cookie', admin.cookies)
    const removal = await supertest(kernel.server)
      .delete(`/tables/${table.slug}/rows/${rowId}`)
      .set('Cookie', admin.cookies)
    const update = await supertest(kernel.server)
      .put(`/tables/${table.slug}`)
      .set('Cookie', admin.cookies)
      .send({ name: 'Privada', ...MINIMAL_TABLE_PUT })

    expect(
      [show, rows, field, edit, trash, removal, update].map(
        (response) => response.statusCode,
      ),
    ).toEqual([200, 200, 200, 200, 200, 403, 200])
  })

  it('a deactivated account with an open session loses access on the next call', async () => {
    const master = await createAuthenticatedUser()
    const target = await member('DESATIVA')
    const table = await provision(master.cookies, 'Privada', {
      permissions: TablePresets.defaultPermissions(null),
    })
    const before = await supertest(kernel.server)
      .get('/tables/paginated')
      .set('Cookie', target.cookies)
    await supertest(kernel.server)
      .patch(`/users/${target.user._id}`)
      .set('Cookie', master.cookies)
      .send({ status: USER_STATUS.INACTIVE })
      .expect(200)

    const list = await supertest(kernel.server)
      .get('/tables/paginated')
      .set('Cookie', target.cookies)
    const closed = await supertest(kernel.server)
      .get(`/tables/${table.slug}`)
      .set('Cookie', target.cookies)

    expect(before.statusCode).toBe(200)
    expect(list.statusCode).toBe(401)
    expect(closed.statusCode).toBe(401)
    expect(closed.body.code).toBe('AUTHENTICATION_REQUIRED')
  })
})

/**
 * The common guards of every field and subfield route (FLD-01..06 and
 * GFLD-01 of the API suite): without a session 401, a whitespace-only slug 422, a slug
 * above 255 400, a non-existent slug 404, a table without any action for the actor
 * 404 and a table in the trash 404.
 */
describe('TableAccessMiddleware: guards of the field routes', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  type Route = {
    method: 'get' | 'post' | 'put' | 'patch' | 'delete'
    path: (slug: string, ids: Record<string, string>) => string
    body?: Record<string, unknown>
  }
  const TEXT = { name: 'Guarda', type: 'TEXT_SHORT' }
  const ROUTES: Record<string, Route> = {
    'POST fields': {
      method: 'post',
      path: (s) => `/tables/${s}/fields`,
      body: TEXT,
    },
    'POST suggest-slug': {
      method: 'post',
      path: (s) => `/tables/${s}/fields/suggest-slug`,
      body: { name: 'Guarda' },
    },
    'GET field': {
      method: 'get',
      path: (s, i) => `/tables/${s}/fields/${i.txt}`,
    },
    'PUT field': {
      method: 'put',
      path: (s, i) => `/tables/${s}/fields/${i.txt}`,
      body: { ...TEXT, slug: 'txt' },
    },
    'DELETE field': {
      method: 'delete',
      path: (s, i) => `/tables/${s}/fields/${i.txt}`,
    },
    'PATCH trash': {
      method: 'patch',
      path: (s, i) => `/tables/${s}/fields/${i.txt}/archive`,
    },
    'PATCH restore': {
      method: 'patch',
      path: (s, i) => `/tables/${s}/fields/${i.txt}/unarchive`,
    },
    'POST category': {
      method: 'post',
      path: (s, i) => `/tables/${s}/fields/${i.cat}/category`,
      body: { label: 'Z' },
    },
    'DELETE category': {
      method: 'delete',
      path: (s, i) => `/tables/${s}/fields/${i.cat}/category/a`,
    },
    'POST dropdown-option': {
      method: 'post',
      path: (s, i) => `/tables/${s}/fields/${i.dd}/dropdown-option`,
      body: { label: 'Z' },
    },
    'GET group fields': {
      method: 'get',
      path: (s) => `/tables/${s}/groups/grp/fields`,
    },
    'POST group field': {
      method: 'post',
      path: (s) => `/tables/${s}/groups/grp/fields`,
      body: TEXT,
    },
    'GET group field': {
      method: 'get',
      path: (s, i) => `/tables/${s}/groups/grp/fields/${i.sub}`,
    },
    'PUT group field': {
      method: 'put',
      path: (s, i) => `/tables/${s}/groups/grp/fields/${i.sub}`,
      body: { name: 'Sub', type: 'TEXT_SHORT' },
    },
    'PATCH group restore': {
      method: 'patch',
      path: (s, i) => `/tables/${s}/groups/grp/fields/${i.sub}/unarchive`,
    },
    'POST group send-to-trash': {
      method: 'post',
      path: (s, i) => `/tables/${s}/groups/grp/fields/${i.sub}/archive`,
    },
  }

  async function guardTable(
    cookies: string[],
    name: string,
  ): Promise<{ slug: string; ids: Record<string, string> }> {
    const table = await provisionTable(cookies, name)
    const txt = await addField(cookies, table.slug, {
      name: 'Txt',
      type: 'TEXT_SHORT',
    })
    const cat = await addField(cookies, table.slug, {
      name: 'Cat',
      type: 'CATEGORY',
      category: [{ id: 'a', label: 'A', children: [] }],
    })
    const dd = await addField(cookies, table.slug, {
      name: 'Dd',
      type: 'DROPDOWN',
      allowCustomDropdownOptions: true,
      dropdown: [{ id: 'x', label: 'X' }],
    })
    await addField(cookies, table.slug, {
      name: 'Grp',
      type: 'FIELD_GROUP',
      multiple: true,
    })
    const sub = await addGroupField(cookies, table.slug, 'grp', {
      name: 'Sub',
      type: 'TEXT_SHORT',
    })
    return {
      slug: table.slug,
      ids: { txt: txt._id, cat: cat._id, dd: dd._id, sub: sub._id },
    }
  }

  it.each(Object.keys(ROUTES))('%s', async (key) => {
    const route = ROUTES[key]
    if (!route) throw new Error(`rota ${key} fora do mapa`)
    const master = await createAuthenticatedUser()
    const stranger = await createOutsider()
    const live = await guardTable(master.cookies, 'Guarda Viva')
    await supertest(kernel.server)
      .put(`/tables/${live.slug}`)
      .set('Cookie', master.cookies)
      .send({
        name: 'Guarda Viva',
        ...MINIMAL_TABLE_PUT,
        permissions: TablePresets.defaultPermissions(null),
      })
      .expect(200)
    const dead = await guardTable(master.cookies, 'Guarda Morta')
    await supertest(kernel.server)
      .patch(`/tables/${dead.slug}/archive`)
      .set('Cookie', master.cookies)
      .expect(200)
    const send = (
      cookies: string[] | null,
      slug: string,
      ids: Record<string, string>,
    ): supertest.Test => {
      const request = supertest(kernel.server)[route.method](
        route.path(slug, ids),
      )
      if (cookies) request.set('Cookie', cookies)
      return request.send(route.body)
    }

    const anonymous = await send(null, live.slug, live.ids)
    const blank = await send(master.cookies, '%20', live.ids)
    const long = await send(master.cookies, 's'.repeat(256), live.ids)
    const missing = await send(master.cookies, 'nao-existe-fld', live.ids)
    const hidden = await send(stranger.cookies, live.slug, live.ids)
    const trashed = await send(master.cookies, dead.slug, dead.ids)

    expect(anonymous.statusCode).toBe(401)
    expect(blank.statusCode).toBe(422)
    expect(long.statusCode).toBe(400)
    expect(long.body.code).toBe('INVALID_PARAMETERS')
    for (const response of [missing, hidden, trashed]) {
      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    }
  })
})

/**
 * The common guards of the row, group item, batch and forum routes (ROW-01
 * of the API suite): visitor 401, recovery session 403 on the routes that
 * require a session (and 401 on those that accept visitors), whoever does not reach the table,
 * a non-existent table and a table in the trash 404 TABLE_NOT_FOUND.
 */
describe('TableAccessMiddleware: guards of the row routes', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  type RowRoute = {
    method: 'get' | 'post' | 'put' | 'patch' | 'delete'
    /** The segment after `/tables/:slug`; `{r}` is the row. */
    path: string
    body?: Record<string, unknown>
    upload?: { name: string; data: Buffer }
    /** `optional`: the route accepts visitors, and the recovery session falls into 401. */
    session: 'required' | 'optional'
    /** The 404 of the table in the trash when it is not the middleware one. */
    trashedCode?: string
  }
  const ID = '507f1f77bcf86cd799439011'
  const ROW_ROUTES: RowRoute[] = [
    { method: 'post', path: '/rows', body: { nome: 'x' }, session: 'optional' },
    {
      method: 'patch',
      path: '/rows/auto-save',
      body: { nome: 'x' },
      session: 'required',
    },
    {
      method: 'delete',
      path: '/rows/bulk-delete',
      body: { ids: [ID] },
      session: 'required',
    },
    {
      method: 'patch',
      path: '/rows/bulk-move-list',
      body: { from: 'a', to: 'b' },
      session: 'required',
    },
    {
      method: 'patch',
      path: '/rows/bulk-unarchive',
      body: { ids: [ID] },
      session: 'required',
    },
    {
      method: 'patch',
      path: '/rows/bulk-archive',
      body: { ids: [ID] },
      session: 'required',
    },
    {
      method: 'patch',
      path: '/rows/bulk-update',
      body: { ids: [ID], data: { nome: 'x' } },
      session: 'required',
    },
    { method: 'get', path: '/rows/by-slug/x', session: 'optional' },
    { method: 'delete', path: '/rows/purge', session: 'required' },
    { method: 'get', path: '/rows/exports/csv', session: 'required' },
    {
      method: 'post',
      path: '/rows/imports/csv',
      upload: { name: 'rows.csv', data: Buffer.from('nome\nx\n') },
      session: 'required',
    },
    { method: 'get', path: '/rows/imports/csv/template', session: 'required' },
    {
      method: 'post',
      path: '/rows/imports/files/archive',
      upload: { name: 'lote.zip', data: Buffer.from('PK') },
      session: 'required',
    },
    {
      method: 'post',
      path: '/rows/imports/files/commit',
      body: {
        titleFieldId: ID,
        fileFieldId: ID,
        entries: [{ storage: ID, name: 'a', title: 'a' }],
      },
      session: 'required',
    },
    {
      method: 'get',
      path: `/rows/imports/files/${ID}`,
      session: 'required',
      trashedCode: 'ROW_FILE_BATCH_NOT_FOUND',
    },
    { method: 'get', path: '/rows/paginated', session: 'optional' },
    {
      method: 'patch',
      path: '/rows/reorder',
      body: { field: 'ordem-kanban', items: [{ _id: ID, order: 0 }] },
      session: 'required',
    },
    { method: 'get', path: '/rows/{r}', session: 'optional' },
    {
      method: 'put',
      path: '/rows/{r}',
      body: { nome: 'x' },
      session: 'required',
    },
    { method: 'delete', path: '/rows/{r}', session: 'required' },
    {
      method: 'post',
      path: '/rows/{r}/evaluation',
      body: { value: 1, field: 'nota' },
      session: 'required',
    },
    {
      method: 'post',
      path: '/rows/{r}/reaction',
      body: { type: 'LIKE', field: 'curtidas' },
      session: 'required',
    },
    { method: 'patch', path: '/rows/{r}/unarchive', session: 'required' },
    { method: 'patch', path: '/rows/{r}/archive', session: 'required' },
    {
      method: 'post',
      path: '/rows/{r}/forum/messages',
      body: { text: 'x' },
      session: 'required',
    },
    {
      method: 'put',
      path: '/rows/{r}/forum/messages/x',
      body: { text: 'x' },
      session: 'required',
    },
    {
      method: 'delete',
      path: '/rows/{r}/forum/messages/x',
      session: 'required',
    },
    {
      method: 'put',
      path: '/rows/{r}/forum/messages/x/mention-read',
      session: 'required',
    },
    { method: 'get', path: '/rows/{r}/groups/itens', session: 'required' },
    {
      method: 'post',
      path: '/rows/{r}/groups/itens',
      body: { descricao: 'x' },
      session: 'required',
    },
    {
      method: 'patch',
      path: '/rows/{r}/groups/itens/auto-save',
      body: { descricao: 'x' },
      session: 'required',
    },
    {
      method: 'get',
      path: '/rows/{r}/groups/itens/exports/csv',
      session: 'required',
    },
    {
      method: 'get',
      path: '/rows/{r}/groups/itens/paginated',
      session: 'required',
    },
    {
      method: 'get',
      path: `/rows/{r}/groups/itens/${ID}`,
      session: 'required',
    },
    {
      method: 'patch',
      path: `/rows/{r}/groups/itens/${ID}`,
      body: { descricao: 'x' },
      session: 'required',
    },
    {
      method: 'delete',
      path: `/rows/{r}/groups/itens/${ID}`,
      session: 'required',
    },
  ]

  /** A closed table with the `itens` group and one row. */
  async function guardRowTable(
    cookies: string[],
    name: string,
  ): Promise<{ slug: string; rowId: string }> {
    const table = await provisionTable(cookies, name)
    await addItemsGroup(cookies, table.slug)
    const rowId = await addRow(cookies, table.slug, {
      nome: 'linha',
      itens: [{ descricao: 'x' }],
    })
    await supertest(kernel.server)
      .put(`/tables/${table.slug}`)
      .set('Cookie', cookies)
      .send({
        name,
        ...MINIMAL_TABLE_PUT,
        permissions: TablePresets.defaultPermissions(null),
      })
      .expect(200)
    return { slug: table.slug, rowId }
  }

  it('visitor, recovery session, whoever does not reach, non-existent table and in the trash', async () => {
    const master = await createAuthenticatedUser()
    const stranger = await createOutsider()
    const recovery = await openRecoverySession('recupera-linhas@example.com')
    const live = await guardRowTable(master.cookies, 'Linhas Vivas')
    const dead = await guardRowTable(master.cookies, 'Linhas Mortas')
    await supertest(kernel.server)
      .patch(`/tables/${dead.slug}/archive`)
      .set('Cookie', master.cookies)
      .expect(200)

    for (const route of ROW_ROUTES) {
      const label = `${route.method.toUpperCase()} ${route.path}`
      const send = (
        cookies: string[] | null,
        slug: string,
        rowId: string,
      ): supertest.Test => {
        const request = supertest(kernel.server)[route.method](
          `/tables/${slug}${route.path.replace('{r}', rowId)}`,
        )
        if (cookies) request.set('Cookie', cookies)
        if (route.upload)
          return request.attach('file', route.upload.data, route.upload.name)
        return request.send(route.body)
      }
      let recoveryAnswer = '401 AUTHENTICATION_REQUIRED'
      if (route.session === 'required')
        recoveryAnswer = '403 SESSION_SCOPE_FORBIDDEN'

      const anonymous = await send(null, live.slug, live.rowId)
      const scoped = await send(recovery, live.slug, live.rowId)
      const hidden = await send(stranger.cookies, live.slug, live.rowId)
      const missing = await send(master.cookies, 'nao-existe-linhas', ID)
      const trashed = await send(master.cookies, dead.slug, dead.rowId)

      expect(`${anonymous.statusCode} ${anonymous.body.code}`, label).toBe(
        '401 AUTHENTICATION_REQUIRED',
      )
      expect(`${scoped.statusCode} ${scoped.body.code}`, label).toBe(
        recoveryAnswer,
      )
      for (const response of [hidden, missing])
        expect(`${response.statusCode} ${response.body.code}`, label).toBe(
          '404 TABLE_NOT_FOUND',
        )
      expect(`${trashed.statusCode} ${trashed.body.code}`, label).toBe(
        `404 ${route.trashedCode ?? 'TABLE_NOT_FOUND'}`,
      )
    }

    const long = await supertest(kernel.server)
      .get(`/tables/${'a'.repeat(256)}/rows/paginated`)
      .set('Cookie', master.cookies)
    const preview = await supertest(kernel.server)
      .get(`/tables/${dead.slug}/rows/preview`)
      .query({ _id: dead.rowId })
    expect(long.statusCode).toBe(400)
    expect(long.body.code).toBe('INVALID_PARAMETERS')
    expect(preview.statusCode).toBe(404)
  }, 180_000)
})
