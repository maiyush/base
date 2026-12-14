import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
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
import { bindExtensionState } from '#tests/extension-seed-fixtures'
import { provisionAuthorsBooks } from '#tests/relationship-api-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'
import {
  addRow,
  provisionTable,
  PUBLIC_FIELD_PERMISSIONS,
} from '#tests/table-api-fixtures'
import { seedSampleTable, seedTable } from '#tests/table-seed-fixtures'

describe('E2E Table Delete Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  describe('DELETE /tables/:slug', () => {
    it('must delete the table successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const { table } = await seedSampleTable(user._id)

      // Active: only from the trash.
      const active = await supertest(kernel.server)
        .delete(`/tables/${table.slug}`)
        .set('Cookie', cookies)
      expect(active.statusCode).toBe(409)
      expect(active.body.code).toBe('TABLE_NOT_ARCHIVED')

      await supertest(kernel.server)
        .patch(`/tables/${table.slug}/archive`)
        .set('Cookie', cookies)

      const response = await supertest(kernel.server)
        .delete(`/tables/${table.slug}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(204)

      const deletedTable = await stores.tables
        .collection()
        .findOne({ slug: table.slug })
      expect(deletedTable).toBeNull()
    })

    /**
     * The extensions' per-table scope kept the id of the deleted table: the
     * Workshop kept counting "N tabelas selecionadas" with one that no longer
     * exists. `table.removed` cleans scope and per-table settings.
     */
    it('removes the deleted table from the extensions scope', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const { table } = await seedTable({
        owner: user._id,
        fields: [],
        name: 'Escopo',
        slug: 'escopo',
      })
      const tableId = String(table._id)
      const otherId = '68b0000000000000000000aa'

      const extension = await orFail(stores.extensions.collection().findOne({}))
      await bindExtensionState(
        extension._id,
        {
          enabled: true,
          tableScope: { mode: 'specific', tableIds: [tableId, otherId] },
          tableSettings: { [tableId]: {}, [otherId]: {} },
        },
        { installationScope: true },
      )

      await supertest(kernel.server)
        .patch(`/tables/${table.slug}/archive`)
        .set('Cookie', cookies)
      const response = await supertest(kernel.server)
        .delete(`/tables/${table.slug}`)
        .set('Cookie', cookies)
      expect(response.statusCode).toBe(204)

      const state = await orFail(
        TenantScope.runInInstallationScope(() =>
          stores.extensionWorkspaceStates
            .collection()
            .findOne({ extension: extension._id }),
        ),
      )
      expect(state.tableScope?.tableIds).toEqual([otherId])
      expect(Object.keys(state.tableSettings ?? {})).toEqual([otherId])
    })
  })
})

describe('E2E Table Delete refusals', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('answers 404 TABLE_NOT_FOUND for a slug that does not exist', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .delete('/tables/nao-existe')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('TABLE_NOT_FOUND')
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and keeps the table', async () => {
    const owner = await createAuthenticatedUser()
    const viewer = await createAuthenticatedUserInGroup({
      groupSlug: 'LEITOR',
      groupName: 'Leitor',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.REMOVE_TABLE,
      ],
    })
    const { table } = await seedSampleTable(owner.user._id, {
      trashed: true,
      permissions: groupBinding(viewer.groupId, [TABLE_PERMISSION.VIEW_TABLE]),
    })

    const response = await supertest(kernel.server)
      .delete(`/tables/${table.slug}`)
      .set('Cookie', viewer.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(
      await stores.tables.collection().countDocuments({ _id: table._id }),
    ).toBe(1)
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server).delete('/tables/my-table')

    expect(response.statusCode).toBe(401)
  })
})

/**
 * The trash cycle end to end (TBL-05 of the API suite), over a table
 * created through the route: with rows, a menu and a relationship pointing to it.
 */
describe('E2E Table trash cycle', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await dropDynamicCollections(['descartavel', 'origem-rel', 'neg-lixeira'])
    await stores.menus.collection().deleteMany({})
  })

  const provision = provisionTable

  it('trash hides the menu, restore keeps the rows, delete turns off the relationship and recreating starts empty', async () => {
    const master = await createAuthenticatedUser()
    const reader = await createAuthenticatedUserInGroup({
      groupSlug: 'LEITOR_MENU',
      groupName: 'Leitor menu',
      permissionSlugs: [TABLE_PERMISSION.VIEW_TABLE],
    })
    const target = await provision(master.cookies, 'Descartavel')
    for (const name of ['um', 'dois'])
      await addRow(master.cookies, target.slug, { nome: name })
    const source = await provision(master.cookies, 'Origem Rel')
    const relation = await supertest(kernel.server)
      .post(`/tables/${source.slug}/fields`)
      .set('Cookie', master.cookies)
      .send({
        name: 'Aponta',
        type: 'RELATIONSHIP',
        permissions: PUBLIC_FIELD_PERMISSIONS,
        relationship: {
          table: { _id: target._id, slug: target.slug },
          field: { _id: target.nameId, slug: 'nome' },
          order: 'asc',
          onDelete: 'SET_NULL',
          mirror: { multiple: true, visible: true },
        },
      })
    expect(relation.statusCode).toBe(201)
    await supertest(kernel.server)
      .post('/menu')
      .set('Cookie', master.cookies)
      .send({ name: 'Menu Descartavel', type: 'TABLE', table: target._id })
      .expect(201)
    const menuText = async (): Promise<string> =>
      (
        await supertest(kernel.server)
          .get('/menu')
          .set('Cookie', reader.cookies)
      ).text

    const trash = await supertest(kernel.server)
      .patch(`/tables/${target.slug}/archive`)
      .set('Cookie', master.cookies)
    expect(trash.statusCode).toBe(200)
    expect(trash.body.trashed).toBe(true)
    expect(trash.body.trashedAt).toBeTruthy()
    expect(await menuText()).not.toContain('Menu Descartavel')

    const restore = await supertest(kernel.server)
      .patch(`/tables/${target.slug}/unarchive`)
      .set('Cookie', master.cookies)
    expect(restore.statusCode).toBe(200)
    expect(restore.body.trashed).toBe(false)
    const rows = await supertest(kernel.server)
      .get(`/tables/${target.slug}/rows/paginated`)
      .set('Cookie', master.cookies)
    expect(rows.body.meta.total).toBe(2)

    await supertest(kernel.server)
      .patch(`/tables/${target.slug}/archive`)
      .set('Cookie', master.cookies)
      .expect(200)
    const removed = await supertest(kernel.server)
      .delete(`/tables/${target.slug}`)
      .set('Cookie', master.cookies)
    expect(removed.statusCode).toBe(204)
    expect(removed.text).toBe('')
    const gone = await supertest(kernel.server)
      .get(`/tables/${target.slug}`)
      .set('Cookie', master.cookies)
    expect(gone.statusCode).toBe(404)
    expect(gone.body.code).toBe('TABLE_NOT_FOUND')
    const field = await supertest(kernel.server)
      .get(`/tables/${source.slug}/fields/${relation.body._id}`)
      .set('Cookie', master.cookies)
    expect(field.statusCode).toBe(404)
    expect(field.body.code).toBe('FIELD_NOT_FOUND')
    expect(await menuText()).not.toContain('Menu Descartavel')

    await provision(master.cookies, 'Descartavel')
    const fresh = await supertest(kernel.server)
      .get(`/tables/${target.slug}/rows/paginated`)
      .set('Cookie', master.cookies)
    expect(fresh.body.meta.total).toBe(0)
  })

  it('trash, restore and delete with a slug above 255 answer 400 INVALID_PARAMETERS', async () => {
    const { cookies } = await createAuthenticatedUser()
    const long = `/tables/${'s'.repeat(256)}`

    const responses = [
      await supertest(kernel.server)
        .patch(`${long}/archive`)
        .set('Cookie', cookies),
      await supertest(kernel.server)
        .patch(`${long}/unarchive`)
        .set('Cookie', cookies),
      await supertest(kernel.server).delete(long).set('Cookie', cookies),
    ]

    for (const response of responses) {
      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('INVALID_PARAMETERS')
    }
  })

  it('an UPDATE_TABLE binding restores, but neither sends to the trash nor deletes', async () => {
    const master = await createAuthenticatedUser()
    const editor = await createAuthenticatedUserInGroup({
      groupSlug: 'EDITOR_LIXEIRA',
      groupName: 'Editor lixeira',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.UPDATE_TABLE,
      ],
    })
    const { table } = await seedSampleTable(master.user._id, {
      permissions: groupBinding(editor.groupId, [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.UPDATE_TABLE,
      ]),
    })

    const trash = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/archive`)
      .set('Cookie', editor.cookies)
    const remove = await supertest(kernel.server)
      .delete(`/tables/${table.slug}`)
      .set('Cookie', editor.cookies)
    await supertest(kernel.server)
      .patch(`/tables/${table.slug}/archive`)
      .set('Cookie', master.cookies)
      .expect(200)
    const restore = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/unarchive`)
      .set('Cookie', editor.cookies)

    expect(trash.statusCode).toBe(403)
    expect(trash.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(remove.statusCode).toBe(403)
    expect(remove.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(restore.statusCode).toBe(200)
  })
})

/**
 * Deleting the target table of a relationship (REL-05 of the API suite): the
 * FK owner table stays readable and the definition goes away.
 */
describe('E2E Table Delete relationship target', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  it('deleting Autores keeps Livros readable and turns off the relationship', async () => {
    const { cookies } = await createAuthenticatedUser()
    const env = await provisionAuthorsBooks(cookies)
    await supertest(kernel.server)
      .patch(`/tables/${env.autores.slug}/archive`)
      .set('Cookie', cookies)
      .expect(200)

    const removed = await supertest(kernel.server)
      .delete(`/tables/${env.autores.slug}`)
      .set('Cookie', cookies)
    const books = await supertest(kernel.server)
      .get(`/tables/${env.livros.slug}/rows/paginated`)
      .set('Cookie', cookies)
    const links = await supertest(kernel.server)
      .get(`/tables/${env.livros.slug}/relationships/${env.relId}/links`)
      .query({ side: 'source', recordId: env.L1 })
      .set('Cookie', cookies)
    const table = await supertest(kernel.server)
      .get(`/tables/${env.livros.slug}`)
      .set('Cookie', cookies)
    const author = table.body.fields.find(
      (field: { slug: string }) => field.slug === 'autor',
    )

    expect(removed.statusCode).toBe(204)
    expect(books.statusCode).toBe(200)
    expect(books.body.meta.total).toBe(2)
    expect(links.statusCode).toBe(404)
    expect(links.body.code).toBe('RELATIONSHIP_NOT_FOUND')
    expect(
      author === undefined ||
        Boolean(author.trashed) ||
        !author.relationship?.relationshipId,
    ).toBe(true)
  })
})
