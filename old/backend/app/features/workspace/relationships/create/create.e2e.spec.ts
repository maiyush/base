import { PERMISSION_TARGET, TABLE_PERMISSION } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import FieldMongoRepository from '#repositories/field/field.mongo.repository'
import type { FieldRepository } from '#repositories/field/field.repository'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createIsolatedWorkspace,
  createTableViaApi,
  type IsolatedWorkspace,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import {
  bindPair,
  definitionBody,
  provisionUnboundPair,
  relationshipOf,
} from '#tests/relationship-api-fixtures'
import { stores } from '#tests/stores-fixtures'
import { addField, provisionTable } from '#tests/table-api-fixtures'
import {
  addRelationshipField,
  type RelationshipEndpoint,
  seedEndpointTable,
} from '#tests/table-seed-fixtures'

const CAPABILITIES = [
  TABLE_PERMISSION.CREATE_TABLE,
  TABLE_PERMISSION.VIEW_TABLE,
  TABLE_PERMISSION.UPDATE_TABLE,
  TABLE_PERMISSION.CREATE_FIELD,
  TABLE_PERMISSION.VIEW_FIELD,
]

/**
 * The two ends of the relationship, checked against the route.
 *
 * The body carried free `table.slug` and `field.slug` and they were stored as
 * they came. It is not harmless metadata: the definition `slug` becomes a **collection
 * name** in `relationship-fk.service.ts` and a comparison string in
 * `belongsToTable`. With `CREATE_FIELD` on an own table one could point the
 * two ends to any collection of the environment database.
 */
describe('E2E Relationship Create Endpoints', () => {
  beforeEach(async () => {
    await resetTableSuite({ relationships: true, workspaces: true })
  })

  /**
   * A table with a relationship field, created through the route (to be born with the
   * right permission preset and owner) and completed by the model — creating the
   * field through the API would require the whole relationship flow, which is what the
   * spec is exercising.
   */
  async function makeTable(
    target: IsolatedWorkspace,
    name: string,
  ): Promise<RelationshipEndpoint> {
    const table = await createTableViaApi(target, name)
    return addRelationshipField(target, table, { multiple: false })
  }

  async function makeWorkspace(slug: string): Promise<IsolatedWorkspace> {
    return createIsolatedWorkspace({ slug, permissionSlugs: CAPABILITIES })
  }

  it('deletes the definition when binding the fields to it fails', async () => {
    const alpha = await makeWorkspace('rel-undo')
    const customers = await makeTable(alpha, 'Clientes')
    const orders = await makeTable(alpha, 'Pedidos')
    const definitions = (): Promise<number> =>
      stores.relationshipDefinitions.collection().countDocuments({})
    const before = await definitions()
    const binding = vi
      .spyOn(
        getInstanceByToken<FieldRepository>(FieldMongoRepository),
        'setRelationship',
      )
      .mockRejectedValue(new Error('bind failed'))

    const response = await supertest(kernel.server)
      .post(`/tables/${customers.table.slug}/relationships`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ source: customers, target: orders, onDelete: 'RESTRICT' })
    binding.mockRestore()

    expect(response.statusCode).toBe(500)
    expect(response.body.code).toBe('WORKSPACE_RELATIONSHIP_CREATE_ERROR')
    expect(await definitions()).toBe(before)
  })

  it('creates the relationship when one of the ends is the route table', async () => {
    const alpha = await makeWorkspace('rel-alpha')
    const customers = await makeTable(alpha, 'Clientes')
    const orders = await makeTable(alpha, 'Pedidos')

    const response = await supertest(kernel.server)
      .post(`/tables/${customers.table.slug}/relationships`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ source: customers, target: orders, onDelete: 'RESTRICT' })

    expect(response.statusCode).toBe(201)

    // The definition does not stay alone: both fields start pointing to it
    // (and from that comes the storage role and the Postgres FK), and the _schema
    // of both tables knows the link.
    await TenantScope.runWithWorkspaceScope(alpha.workspace, async () => {
      const source = await stores.fields.read({ _id: customers.field._id })
      const target = await stores.fields.read({ _id: orders.field._id })
      expect(source?.relationship?.relationshipId).toBe(response.body._id)
      expect(source?.relationship?.side).toBe('source')
      expect(source?.relationship?.onDelete).toBe('RESTRICT')
      expect(target?.relationship?.relationshipId).toBe(response.body._id)
      expect(target?.relationship?.side).toBe('target')
      expect(target?.relationship?.table.slug).toBe(customers.table.slug)

      const table = await stores.tables.read({ _id: customers.table._id })
      expect(table?._schema).toHaveProperty('vinculo')
    })

    // Deleting the definition undoes the link on the fields.
    const removed = await supertest(kernel.server)
      .delete(
        `/tables/${customers.table.slug}/relationships/${response.body._id}`,
      )
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
    expect(removed.statusCode).toBe(204)
    await TenantScope.runWithWorkspaceScope(alpha.workspace, async () => {
      const source = await stores.fields.read({ _id: customers.field._id })
      expect(source?.relationship?.relationshipId ?? null).toBeNull()
    })
  })

  it('refuses a relationship between two tables that are not the route one', async () => {
    const alpha = await makeWorkspace('rel-alpha-mismatch')
    const rota = await makeTable(alpha, 'Rota')
    const otherA = await makeTable(alpha, 'Outra A')
    const otherB = await makeTable(alpha, 'Outra B')

    const response = await supertest(kernel.server)
      .post(`/tables/${rota.table.slug}/relationships`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ source: otherA, target: otherB, onDelete: 'RESTRICT' })

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('RELATIONSHIP_ENDPOINT_MISMATCH')
  })

  it('the stored slug is the table one, not what came in the body', async () => {
    const alpha = await makeWorkspace('rel-alpha-slug')
    const customers = await makeTable(alpha, 'Clientes')
    const orders = await makeTable(alpha, 'Pedidos')

    const response = await supertest(kernel.server)
      .post(`/tables/${customers.table.slug}/relationships`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({
        source: customers,
        // The collection name the attacker wanted to reach.
        target: {
          ...orders,
          table: { _id: orders.table._id, slug: 'users' },
          field: { _id: orders.field._id, slug: 'password' },
        },
        onDelete: 'RESTRICT',
      })

    expect(response.statusCode).toBe(201)
    expect(response.body.target.table.slug).toBe(orders.table.slug)
    expect(response.body.target.field.slug).toBe(orders.field.slug)
  })

  it('a table of another environment does not exist as an end', async () => {
    const alpha = await makeWorkspace('rel-alpha-cross')
    const beta = await makeWorkspace('rel-beta-cross')

    const customers = await makeTable(alpha, 'Clientes')
    const doVizinho = await makeTable(beta, 'Segredos')

    const response = await supertest(kernel.server)
      .post(`/tables/${customers.table.slug}/relationships`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ source: customers, target: doVizinho, onDelete: 'RESTRICT' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('RELATIONSHIP_ENDPOINT_NOT_FOUND')
  })

  it('answers 409 RELATIONSHIP_ALREADY_EXISTS for a second definition on the same field', async () => {
    const alpha = await makeWorkspace('rel-alpha-twice')
    const customers = await makeTable(alpha, 'Clientes')
    const orders = await makeTable(alpha, 'Pedidos')
    const create = (): supertest.Test =>
      supertest(kernel.server)
        .post(`/tables/${customers.table.slug}/relationships`)
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)
        .send({ source: customers, target: orders, onDelete: 'RESTRICT' })

    expect((await create()).statusCode).toBe(201)
    const again = await create()

    expect(again.statusCode).toBe(409)
    expect(again.body.code).toBe('RELATIONSHIP_ALREADY_EXISTS')
    expect(
      await stores.relationshipDefinitions.collection().countDocuments({}),
    ).toBe(1)
  })

  it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
    const alpha = await makeWorkspace('rel-alpha-invalid')
    const customers = await makeTable(alpha, 'Clientes')
    const orders = await makeTable(alpha, 'Pedidos')

    const response = await supertest(kernel.server)
      .post(`/tables/${customers.table.slug}/relationships`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ source: customers, target: orders, onDelete: 'NUNCA' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('onDelete')
    expect(
      await stores.relationshipDefinitions.collection().countDocuments({}),
    ).toBe(0)
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to whom sees the table without CREATE_FIELD', async () => {
    const master = await createAuthenticatedUser()
    const viewer = await createAuthenticatedUserInGroup({
      groupSlug: 'LEITOR',
      groupName: 'Leitor',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.CREATE_FIELD,
      ],
    })
    const visibleOnly = {
      [TABLE_PERMISSION.VIEW_TABLE]: {
        kind: PERMISSION_TARGET.PUBLIC,
        group: null,
      },
    }
    const orders = await seedEndpointTable({
      name: 'Pedidos',
      slug: 'pedidos',
      ownerId: master.user._id,
      permissions: visibleOnly,
    })
    const customers = await seedEndpointTable({
      name: 'Clientes',
      slug: 'clientes',
      ownerId: master.user._id,
      permissions: visibleOnly,
    })

    const response = await supertest(kernel.server)
      .post('/tables/pedidos/relationships')
      .set('Cookie', viewer.cookies)
      .send({ source: orders, target: customers, onDelete: 'RESTRICT' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(
      await stores.relationshipDefinitions.collection().countDocuments({}),
    ).toBe(0)
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server)
      .post('/tables/pedidos/relationships')
      .send({})

    expect(response.statusCode).toBe(401)
  })
})

/**
 * The definition through the route in the API suite (REL-03): binds the two fields to the
 * `relationshipId` with the side, accepts the same table on both sides with the default
 * name, and refuses an end that is not a RELATIONSHIP field and a malformed id.
 */
describe('E2E Relationship Create from unbound fields', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  it('binds the two fields with the relationshipId and the side', async () => {
    const { cookies } = await createAuthenticatedUser()
    const pair = await provisionUnboundPair(cookies, 'Def')

    const id = await bindPair(cookies, pair)
    const source = await relationshipOf(cookies, pair.alunos.slug, pair.mentor)
    const target = await relationshipOf(
      cookies,
      pair.mentores.slug,
      pair.students,
    )

    expect(source).toMatchObject({ relationshipId: id, side: 'source' })
    expect(target).toMatchObject({ relationshipId: id, side: 'target' })
  })

  it('an end that is not RELATIONSHIP 404 and a malformed table 422', async () => {
    const { cookies } = await createAuthenticatedUser()
    const pair = await provisionUnboundPair(cookies, 'Pontas')
    const post = (body: Record<string, unknown>): supertest.Test =>
      supertest(kernel.server)
        .post(`/tables/${pair.alunos.slug}/relationships`)
        .set('Cookie', cookies)
        .send(body)

    const notRelationship = await post(
      definitionBody(pair, {
        target: {
          table: { _id: pair.mentores._id, slug: pair.mentores.slug },
          field: { _id: pair.mentores.nameId, slug: 'nome' },
          visible: true,
          label: 'N',
        },
      }),
    )
    const malformed = await post(
      definitionBody(pair, {
        source: {
          table: { _id: 'abc', slug: 'x' },
          field: { _id: pair.mentor, slug: 'mentor' },
          visible: true,
          label: '',
        },
      }),
    )

    expect(notRelationship.statusCode).toBe(404)
    expect(notRelationship.body.code).toBe('RELATIONSHIP_ENDPOINT_NOT_FOUND')
    expect(malformed.statusCode).toBe(422)
    expect(malformed.body.code).toBe('VALIDATION_ERROR')
  })

  it('the same table on both sides is allowed, with the default name', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Auto Rel')
    const parent = await addField(cookies, table.slug, {
      name: 'Pai',
      type: 'RELATIONSHIP',
      relationship: null,
    })
    const children = await addField(cookies, table.slug, {
      name: 'Filhos',
      type: 'RELATIONSHIP',
      multiple: true,
      relationship: null,
    })
    const endpoint = (
      field: { _id: string; slug: string },
      label: string,
    ): Record<string, unknown> => ({
      table: { _id: table._id, slug: table.slug },
      field: { _id: field._id, slug: field.slug },
      visible: true,
      label,
    })

    const response = await supertest(kernel.server)
      .post(`/tables/${table.slug}/relationships`)
      .set('Cookie', cookies)
      .send({
        source: endpoint(parent, 'Pai'),
        target: endpoint(children, 'Filhos'),
        onDelete: 'SET_NULL',
      })

    expect(response.statusCode).toBe(201)
    expect(response.body.name).toBe('Pai ↔ Filhos')
  })
})
