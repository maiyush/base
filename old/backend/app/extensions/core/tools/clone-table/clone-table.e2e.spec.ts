import {
  FIELD_FORMAT,
  FIELD_TYPE,
  TABLE_PERMISSION,
  FieldPresets,
} from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import CloneRelationshipRemapperService from '#extensions/core/tools/clone-table/clone-relationship-remapper.service'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  expectCapabilityGate,
} from '#tests/auth-fixtures'
import { cleanDynamicCollections } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'
import {
  fieldPayload,
  grantGroup,
  rowCollection,
  seedForumTable,
  seedTable,
} from '#tests/table-seed-fixtures'

describe('E2E Clone Table Controller', () => {
  beforeEach(async () => {
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})
  })

  describe('POST /tools/clone-table', () => {
    it('must clone the table successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const baseTable = await stores.tables.create({
        name: 'Tabela Original',
        slug: 'tabela-original',
        type: 'TABLE',
        owner: user._id,
        style: 'LIST',
        fieldOrderList: [],
        fieldOrderForm: [],
      })

      const response = await supertest(kernel.server)
        .post('/tools/clone-table')
        .set('Cookie', cookies)
        .send({
          baseTableId: baseTable._id.toString(),
          name: 'Tabela Clonada',
        })

      expect(response.statusCode).toBe(201)
      expect(response.body.tableId).toBeDefined()
      expect(response.body.slug).toBe('tabela-clonada')
    })

    it('removes the tables and fields it created when a later step fails', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const baseTable = await stores.tables.create({
        name: 'Tabela Original',
        slug: 'tabela-original',
        type: 'TABLE',
        owner: user._id,
        style: 'LIST',
        fieldOrderList: [],
        fieldOrderForm: [],
      })
      const tablesBefore = await stores.tables.collection().countDocuments({})
      const fieldsBefore = await stores.fields.collection().countDocuments({})
      const remap = vi
        .spyOn(
          getInstanceByToken<CloneRelationshipRemapperService>(
            CloneRelationshipRemapperService,
          ),
          'remap',
        )
        .mockRejectedValue(new Error('remap failed'))

      const response = await supertest(kernel.server)
        .post('/tools/clone-table')
        .set('Cookie', cookies)
        .send({ baseTableId: baseTable._id.toString(), name: 'Clone Falho' })
      remap.mockRestore()

      expect(response.statusCode).toBe(500)
      expect(response.body.code).toBe('CLONE_TABLE_ERROR')
      expect(await stores.tables.collection().countDocuments({})).toBe(
        tablesBefore,
      )
      expect(await stores.fields.collection().countDocuments({})).toBe(
        fieldsBefore,
      )
    })

    it('the Documento template creates the Indice with the Geral section', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/tools/clone-table')
        .set('Cookie', cookies)
        .send({ baseTableId: 'DOCUMENT_TEMPLATE', name: 'Manual' })

      expect(response.statusCode).toBe(201)
      const indice = await stores.fields
        .collection()
        .findOne({ slug: 'indice', trashed: false })
      expect(indice?.category).toEqual([
        { id: 'geral', label: 'Geral', children: [] },
      ])
    })

    it('must return 404 when the base table does not exist', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/tools/clone-table')
        .set('Cookie', cookies)
        .send({
          baseTableId: '507f1f77bcf86cd799439011',
          name: 'Nova Tabela',
        })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('must return 409 when a table with the same slug already exists', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      // Two tables: the one that serves as the base for the clone and the one that already takes the slug.
      // The use case resolves the base **before** checking the name conflict, and
      // with a made-up id the spec stopped at the 404 without ever reaching the 409 it
      // meant to measure.
      const baseTable = await stores.tables.create({
        name: 'Tabela Base',
        slug: 'tabela-base',
        type: 'TABLE',
        owner: user._id,
        style: 'LIST',
        fieldOrderList: [],
        fieldOrderForm: [],
      })

      await stores.tables.create({
        name: 'Tabela Existente',
        slug: 'tabela-existente',
        type: 'TABLE',
        owner: user._id,
        style: 'LIST',
        fieldOrderList: [],
        fieldOrderForm: [],
      })

      const response = await supertest(kernel.server)
        .post('/tools/clone-table')
        .set('Cookie', cookies)
        .send({
          baseTableId: baseTable._id.toString(),
          name: 'Tabela Existente',
        })

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('TABLE_ALREADY_EXISTS')
      expect(response.body.errors?.name).toBeDefined()
    })

    /**
     * Cloning reads the structure and, with `copyDataTableIds`, the rows of any
     * table by id -- without a row guard and without `TableAccessMiddleware`.
     * `MANAGE_TOOLS` covered the five tools at once, so whoever
     * needed to export a table also got the right to clone others'
     * tables. Now the capability is per tool.
     *
     * Cloning creates a table: the accepted case also requires CREATE_TABLE (F-102). With the guard
     * letting it through, the next status is the 404 of the non-existent table.
     */
    expectCapabilityGate({
      allowed: ['USE_CLONE_TABLE', 'CREATE_TABLE'],
      request: (cookies) =>
        supertest(kernel.server)
          .post('/tools/clone-table')
          .set('Cookie', cookies)
          .send({
            baseTableId: '507f1f77bcf86cd799439011',
            name: 'Nova Tabela',
          }),
    })

    it('must return 401 when not authenticated', async () => {
      const response = await supertest(kernel.server)
        .post('/tools/clone-table')
        .send({
          baseTableId: '507f1f77bcf86cd799439011',
          name: 'Nova Tabela',
        })

      expect(response.statusCode).toBe(401)
    })

    /**
     * The clone pulls the related tables along, and the guard only saw the requested
     * ids: structure -- and rows -- of a table the actor does not see
     * came out cloned for being the neighbour of one they do see.
     */
    it('refuses to clone when the expansion reaches a table the actor does not see', async () => {
      const master = await createAuthenticatedUser()
      const clonador = await createAuthenticatedUserInGroup({
        groupSlug: 'clonador-vizinho',
        groupName: 'Clonador',
        permissionSlugs: [
          'USE_CLONE_TABLE',
          'CREATE_TABLE',
          'VIEW_TABLE',
          'VIEW_ROW',
        ],
        email: 'clonador-vizinho@lowcodejs.test',
      })
      const segredo = await seedTable({
        owner: master.user._id,
        slug: 'segredos',
        fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
      })
      const propria = await seedTable({
        owner: clonador.user._id,
        slug: 'propria',
        fields: [
          fieldPayload({ name: 'Nome', slug: 'nome' }),
          fieldPayload({
            name: 'Segredo',
            slug: 'segredo',
            type: FIELD_TYPE.RELATIONSHIP,
            relationship: {
              table: { _id: segredo.table._id, slug: 'segredos' },
              field: { _id: itemAt(segredo.fields, 0)._id, slug: 'nome' },
              order: 'asc',
              visible: true,
            },
          }),
        ],
      })

      const response = await supertest(kernel.server)
        .post('/tools/clone-table')
        .set('Cookie', clonador.cookies)
        .send({
          baseTableId: String(propria.table._id),
          name: 'Copia',
          copyDataTableIds: [String(propria.table._id)],
        })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
      expect(
        await stores.tables.collection().countDocuments({ slug: 'copia' }),
      ).toBe(0)
    })

    it('refuses to clone a base table of another owner the actor cannot see', async () => {
      const master = await createAuthenticatedUser()
      const clonador = await createAuthenticatedUserInGroup({
        groupSlug: 'clonador-alheio',
        groupName: 'Clonador',
        permissionSlugs: [
          'USE_CLONE_TABLE',
          'CREATE_TABLE',
          'VIEW_TABLE',
          'VIEW_ROW',
        ],
        email: 'clonador-alheio@lowcodejs.test',
      })
      const alheia = await seedTable({
        owner: master.user._id,
        slug: 'salarios',
        fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
      })

      const response = await supertest(kernel.server)
        .post('/tools/clone-table')
        .set('Cookie', clonador.cookies)
        .send({
          baseTableId: String(alheia.table._id),
          name: 'Copia alheia',
          copyDataTableIds: [String(alheia.table._id)],
        })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
      expect(
        await stores.tables
          .collection()
          .countDocuments({ slug: 'copia-alheia' }),
      ).toBe(0)
    })

    /** A cloner who may view (not edit) the source and copy its rows. */
    async function viewerCloner(
      groupSlug: string,
    ): Promise<{ cookies: string[]; userId: string; groupId: string }> {
      const account = await createAuthenticatedUserInGroup({
        groupSlug,
        groupName: 'Clonador',
        permissionSlugs: [
          'USE_CLONE_TABLE',
          'CREATE_TABLE',
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.VIEW_ROW,
        ],
        email: `${groupSlug}@lowcodejs.test`,
      })
      return {
        cookies: account.cookies,
        userId: account.user._id,
        groupId: account.groupId,
      }
    }

    async function cloneRows(slug: string): Promise<Record<string, unknown>[]> {
      const clone = await orFail(stores.tables.read({ slug }))
      return (await rowCollection(clone)).find({}).toArray()
    }

    /** The data copy skipped field visibility. */
    it('does not copy values of fields hidden from the cloner', async () => {
      await cleanDynamicCollections()
      const master = await createAuthenticatedUser()
      const cloner = await viewerCloner('clonador-oculto')
      const { table } = await seedTable({
        owner: master.user._id,
        slug: 'funcionarios',
        fields: [
          fieldPayload({ name: 'Nome', slug: 'nome' }),
          fieldPayload({
            name: 'Salario',
            slug: 'salario',
            permissions: FieldPresets.permissions(false, false, false),
          }),
        ],
      })
      await grantGroup(String(table._id), 'clonador-oculto', [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
      ])
      await (
        await rowCollection(table)
      ).insertOne({ nome: 'Ana', salario: '99999' })

      const response = await supertest(kernel.server)
        .post('/tools/clone-table')
        .set('Cookie', cloner.cookies)
        .send({
          baseTableId: String(table._id),
          name: 'Copia',
          copyDataTableIds: [String(table._id)],
        })

      expect(response.statusCode).toBe(201)
      const rows = await cloneRows('copia')
      expect(rows).toHaveLength(1)
      expect(itemAt(rows, 0).nome).toBe('Ana')
      expect(itemAt(rows, 0).salario ?? null).toBeNull()
    })

    /** The data copy carried PASSWORD hashes into an actor-owned clone. */
    it('does not copy password hashes for a cloner who does not own the source', async () => {
      await cleanDynamicCollections()
      const master = await createAuthenticatedUser()
      const cloner = await viewerCloner('clonador-senha')
      const { table } = await seedTable({
        owner: master.user._id,
        slug: 'contas',
        fields: [
          fieldPayload({ name: 'Nome', slug: 'nome' }),
          fieldPayload({
            name: 'Senha',
            slug: 'senha',
            format: FIELD_FORMAT.PASSWORD,
          }),
        ],
      })
      await grantGroup(String(table._id), 'clonador-senha', [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
      ])
      await (
        await rowCollection(table)
      ).insertOne({ nome: 'Ana', senha: '$2b$12$abcdefghijklmnopqrstuv' })

      const response = await supertest(kernel.server)
        .post('/tools/clone-table')
        .set('Cookie', cloner.cookies)
        .send({
          baseTableId: String(table._id),
          name: 'Copia',
          copyDataTableIds: [String(table._id)],
        })

      expect(response.statusCode).toBe(201)
      const rows = await cloneRows('copia')
      expect(rows).toHaveLength(1)
      expect(itemAt(rows, 0).nome).toBe('Ana')
      expect(itemAt(rows, 0).senha ?? null).toBeNull()
    })

    /** The data copy skipped the private forum channel filter. */
    it('does not copy private forum channels the cloner cannot read', async () => {
      await cleanDynamicCollections()
      const cloner = await viewerCloner('clonador-forum')
      // `members: true` closes every channel: only creator and members see it.
      const { table } = await seedForumTable({
        members: true,
        viewerGroupId: cloner.groupId,
      })
      await (
        await rowCollection(table)
      ).insertOne({ nome: 'Do clonador', creator: cloner.userId })

      const response = await supertest(kernel.server)
        .post('/tools/clone-table')
        .set('Cookie', cloner.cookies)
        .send({
          baseTableId: String(table._id),
          name: 'Copia',
          copyDataTableIds: [String(table._id)],
        })

      expect(response.statusCode).toBe(201)
      const names = (await cloneRows('copia')).map((row) => row.nome)
      expect(names).toEqual(['Do clonador'])
    })

    /** The clone carried server-side code the cloner may not read. */
    it('blanks the source methods for a cloner who cannot edit the source', async () => {
      const master = await createAuthenticatedUser()
      const cloner = await viewerCloner('clonador-metodos')
      const { table } = await seedTable({
        owner: master.user._id,
        slug: 'com-script',
        fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
      })
      await grantGroup(String(table._id), 'clonador-metodos', [
        TABLE_PERMISSION.VIEW_TABLE,
      ])
      await stores.tables
        .collection()
        .updateOne(
          { _id: table._id },
          { $set: { 'methods.beforeSave.code': "const key = 'segredo'" } },
        )

      const denied = await supertest(kernel.server)
        .post('/tools/clone-table')
        .set('Cookie', cloner.cookies)
        .send({ baseTableId: String(table._id), name: 'Copia Leitor' })
      expect(denied.statusCode).toBe(201)
      const readerCopy = await orFail(
        stores.tables.read({ slug: 'copia-leitor' }),
      )
      expect(readerCopy.methods.beforeSave.code ?? '').toBe('')

      // Whoever may edit the source keeps cloning it with its scripts.
      const allowed = await supertest(kernel.server)
        .post('/tools/clone-table')
        .set('Cookie', master.cookies)
        .send({ baseTableId: String(table._id), name: 'Copia Dono' })
      expect(allowed.statusCode).toBe(201)
      const ownerCopy = await orFail(stores.tables.read({ slug: 'copia-dono' }))
      expect(ownerCopy.methods.beforeSave.code).toBe("const key = 'segredo'")
    })
  })
})
