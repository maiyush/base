import { RELATIONSHIP_ON_DELETE, TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  groupBinding,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import {
  bindPair,
  provisionUnboundPair,
  relationshipOf,
  seedTaggedClient,
} from '#tests/relationship-api-fixtures'
import { stores } from '#tests/stores-fixtures'
import { type ProvisionedTable } from '#tests/table-api-fixtures'
import type { RelationshipEndpoint } from '#tests/table-seed-fixtures'
import { seedEndpointTable } from '#tests/table-seed-fixtures'

/**
 * The relationship `PUT` stored new `source`/`target` and only called
 * `syncOnDelete` when the policy changed. Swapping an end, however, swaps the
 * fields that carry the link: the old field stayed with
 * the `relationship.relationshipId` of a definition that no longer lists it, and the
 * new field was born without a storage role — in Postgres, without the FK.
 *
 * The rebind is also a write on the new end's table, which arrives by `_id` in the
 * body and never goes through `TableAccessMiddleware`: hence the second case.
 */
describe('E2E Relationship Update Rebind', () => {
  beforeEach(async () => {
    await resetTableSuite({ relationships: true })
  })

  function seedTable(options: {
    name: string
    slug: string
    ownerId: string
  }): Promise<RelationshipEndpoint> {
    return seedEndpointTable({
      ...options,
      multiple: false,
      fieldName: `Vínculo ${options.name}`,
    })
  }

  async function relationshipIdOfField(_id: string): Promise<string | null> {
    const doc = await stores.fields.collection().findOne({ _id })
    // `relationshipId` is `kind: 'objectId'` in the model: the raw document carries an
    // `ObjectId`, not the string the entity returns.
    const value = doc?.relationship?.relationshipId
    if (value === null || value === undefined) return null
    return String(value)
  }

  it('rebinds the fields when the end moves', async () => {
    const master = await createAuthenticatedUser()

    const orders = await seedTable({
      name: 'Pedidos',
      slug: 'pedidos',
      ownerId: master.user._id,
    })
    const customers = await seedTable({
      name: 'Clientes',
      slug: 'clientes',
      ownerId: master.user._id,
    })
    const fornecedores = await seedTable({
      name: 'Fornecedores',
      slug: 'fornecedores',
      ownerId: master.user._id,
    })

    const created = await supertest(kernel.server)
      .post('/tables/pedidos/relationships')
      .set('Cookie', master.cookies)
      .send({
        name: 'Pedidos ↔ Clientes',
        source: orders,
        target: customers,
        onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
      })

    expect(created.statusCode).toBe(201)
    const definitionId = String(created.body._id)
    expect(await relationshipIdOfField(customers.field._id)).toBe(definitionId)

    const updated = await supertest(kernel.server)
      .put(`/tables/pedidos/relationships/${definitionId}`)
      .set('Cookie', master.cookies)
      // `name` vai junto porque o `$set` do use-case grava o campo como veio e
      // a validacao do model recusa `name` ausente — comportamento anterior a
      // esta mudanca, e alheio a ela.
      .send({ name: 'Pedidos ↔ Fornecedores', target: fornecedores })

    expect(updated.statusCode).toBe(200)
    // The end that left releases the definition; the one that came in starts pointing.
    expect(await relationshipIdOfField(customers.field._id)).toBeNull()
    expect(await relationshipIdOfField(fornecedores.field._id)).toBe(
      definitionId,
    )
    // The end that stayed remains bound.
    expect(await relationshipIdOfField(orders.field._id)).toBe(definitionId)
  })

  it('refuses to move the end to a table without access for the actor', async () => {
    const master = await createAuthenticatedUser()

    const attacker = await createAuthenticatedUserInGroup({
      groupSlug: 'modelador',
      groupName: 'Modelador',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.CREATE_FIELD,
        TABLE_PERMISSION.UPDATE_FIELD,
      ],
      email: 'modelador@lowcodejs.test',
    })

    const minha = await seedTable({
      name: 'Minha',
      slug: 'minha',
      ownerId: attacker.user._id,
    })
    const otherValue = await seedTable({
      name: 'Outra',
      slug: 'outra',
      ownerId: attacker.user._id,
    })
    const salaries = await seedTable({
      name: 'Salários',
      slug: 'salarios',
      ownerId: master.user._id,
    })

    const created = await supertest(kernel.server)
      .post('/tables/minha/relationships')
      .set('Cookie', attacker.cookies)
      .send({
        name: 'Minha ↔ Outra',
        source: minha,
        target: otherValue,
        onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
      })

    expect(created.statusCode).toBe(201)
    const definitionId = String(created.body._id)

    const moved = await supertest(kernel.server)
      .put(`/tables/minha/relationships/${definitionId}`)
      .set('Cookie', attacker.cookies)
      .send({ name: 'Minha ↔ Salários', target: salaries })

    expect(moved.statusCode).toBe(404)
    expect(moved.body.code).toBe('TABLE_NOT_FOUND')
    // Nothing was released: the definition stays as it was.
    expect(await relationshipIdOfField(otherValue.field._id)).toBe(definitionId)
  })

  it('stores the slugs the database has, not the ones in the body', async () => {
    const master = await createAuthenticatedUser()

    const ordersValue = await seedTable({
      name: 'Pedidos',
      slug: 'pedidos',
      ownerId: master.user._id,
    })
    const customersValue = await seedTable({
      name: 'Clientes',
      slug: 'clientes',
      ownerId: master.user._id,
    })
    const fornecedores = await seedTable({
      name: 'Fornecedores',
      slug: 'fornecedores',
      ownerId: master.user._id,
    })

    const created = await supertest(kernel.server)
      .post('/tables/pedidos/relationships')
      .set('Cookie', master.cookies)
      .send({
        name: 'Pedidos ↔ Clientes',
        source: ordersValue,
        target: customersValue,
        onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
      })
    expect(created.statusCode).toBe(201)
    const definitionId = String(created.body._id)

    // A body slug that points somewhere else must not reach the stored
    // definition: the reverse filter reads it to find the other table.
    const updated = await supertest(kernel.server)
      .put(`/tables/pedidos/relationships/${definitionId}`)
      .set('Cookie', master.cookies)
      .send({
        name: 'Pedidos ↔ Fornecedores',
        target: {
          ...fornecedores,
          table: { ...fornecedores.table, slug: 'salarios' },
          field: { ...fornecedores.field, slug: 'salario' },
        },
      })
    expect(updated.statusCode).toBe(200)

    const stored = await stores.relationshipDefinitions
      .collection()
      .findOne({ _id: definitionId })
    expect(stored?.target?.table?.slug).toBe('fornecedores')
    expect(stored?.target?.field?.slug).toBe(fornecedores.field.slug)
  })
})

describe('E2E Relationship Update Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  it('updates the definition name and onDelete policy', async () => {
    const { cookies, relationshipId } = await seedTaggedClient()

    const updated = await supertest(kernel.server)
      .put(`/tables/clientes/relationships/${relationshipId}`)
      .set('Cookie', cookies)
      .send({ name: 'Rotulos', onDelete: RELATIONSHIP_ON_DELETE.CASCADE })
    expect(updated.statusCode).toBe(200)
    expect(updated.body.name).toBe('Rotulos')
    expect(updated.body.onDelete).toBe(RELATIONSHIP_ON_DELETE.CASCADE)

    const stored = await stores.relationshipDefinitions
      .collection()
      .findOne({ _id: relationshipId })
    expect(stored?.name).toBe('Rotulos')
    expect(stored?.onDelete).toBe(RELATIONSHIP_ON_DELETE.CASCADE)

    const empty = await supertest(kernel.server)
      .put(`/tables/clientes/relationships/${relationshipId}`)
      .set('Cookie', cookies)
      .send({})
    expect(empty.statusCode).toBe(422)
  })

  it('answers a missing id and a definition of another table with the same 404', async () => {
    const { cookies, relationshipId } = await seedTaggedClient()
    const owner = await createAuthenticatedUser({
      email: 'dono-outra@lowcodejs.test',
    })
    await seedEndpointTable({
      name: 'Outra',
      slug: 'outra',
      ownerId: owner.user._id,
    })

    const foreign = await supertest(kernel.server)
      .put(`/tables/outra/relationships/${relationshipId}`)
      .set('Cookie', cookies)
      .send({ name: 'Sequestro' })
    const missing = await supertest(kernel.server)
      .put('/tables/clientes/relationships/507f1f77bcf86cd799439011')
      .set('Cookie', cookies)
      .send({ name: 'Sequestro' })

    expect(foreign.statusCode).toBe(404)
    expect(foreign.body.code).toBe('RELATIONSHIP_NOT_FOUND')
    expect(missing.body).toEqual(foreign.body)
    const stored = await stores.relationshipDefinitions
      .collection()
      .findOne({ _id: relationshipId })
    expect(stored?.name).not.toBe('Sequestro')
  })

  it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
    const { cookies, relationshipId } = await seedTaggedClient()
    const before = await stores.relationshipDefinitions
      .collection()
      .findOne({ _id: relationshipId })

    const response = await supertest(kernel.server)
      .put(`/tables/clientes/relationships/${relationshipId}`)
      .set('Cookie', cookies)
      .send({ name: 'Rotulos', onDelete: 'NUNCA' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('onDelete')
    const stored = await stores.relationshipDefinitions
      .collection()
      .findOne({ _id: relationshipId })
    expect(stored?.name).toBe(before?.name)
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer without UPDATE_FIELD and writes nothing', async () => {
    const { relationshipId } = await seedTaggedClient()
    const viewer = await createAuthenticatedUserInGroup({
      groupSlug: 'LEITOR',
      groupName: 'Leitor',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.UPDATE_FIELD,
      ],
    })
    await stores.tables.collection().updateOne(
      { slug: 'clientes' },
      {
        $set: {
          permissions: groupBinding(viewer.groupId, [
            TABLE_PERMISSION.VIEW_TABLE,
          ]),
        },
      },
    )

    const response = await supertest(kernel.server)
      .put(`/tables/clientes/relationships/${relationshipId}`)
      .set('Cookie', viewer.cookies)
      .send({ name: 'Sequestro' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    const stored = await stores.relationshipDefinitions
      .collection()
      .findOne({ _id: relationshipId })
    expect(stored?.name).not.toBe('Sequestro')
  })

  it('requires authentication on update', async () => {
    const response = await supertest(kernel.server)
      .put('/tables/clientes/relationships/507f1f77bcf86cd799439011')
      .send({ name: 'x' })
    expect(response.statusCode).toBe(401)
  })
})

/**
 * The definition change in the API suite (REL-03): the new onDelete reaches the
 * two fields, and an empty body, malformed id, unknown policy, an end that
 * does not resolve and a final state without an end on the route are refused.
 */
describe('E2E Relationship Update from unbound fields', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  it('the new onDelete reaches both fields', async () => {
    const { cookies } = await createAuthenticatedUser()
    const pair = await provisionUnboundPair(cookies, 'Upd')
    const id = await bindPair(cookies, pair)

    await supertest(kernel.server)
      .put(`/tables/${pair.alunos.slug}/relationships/${id}`)
      .set('Cookie', cookies)
      .send({ name: 'Alunos ↔ Mentores', onDelete: 'CASCADE' })
      .expect(200)

    expect(
      (await relationshipOf(cookies, pair.alunos.slug, pair.mentor)).onDelete,
    ).toBe('CASCADE')
    expect(
      (await relationshipOf(cookies, pair.mentores.slug, pair.students))
        .onDelete,
    ).toBe('CASCADE')
  })

  it('refuses an empty body, malformed id, unknown policy, an end without field and a state without an end on the route', async () => {
    const { cookies } = await createAuthenticatedUser()
    const pair = await provisionUnboundPair(cookies, 'Put')
    const id = await bindPair(cookies, pair)
    const other = await provisionUnboundPair(cookies, 'Outro')
    const put = (target: string, body: object): supertest.Test =>
      supertest(kernel.server)
        .put(`/tables/${pair.alunos.slug}/relationships/${target}`)
        .set('Cookie', cookies)
        .send(body)
    const endpoint = (
      table: ProvisionedTable,
      field: string,
      slug: string,
    ): Record<string, unknown> => ({
      table: { _id: table._id, slug: table.slug },
      field: { _id: field, slug },
      visible: true,
      label: slug,
    })

    const refusals: Array<[string, supertest.Response, number, string]> = [
      ['corpo vazio', await put(id, {}), 422, 'VALIDATION_ERROR'],
      [
        'id malformado',
        await put('abc', { onDelete: 'CASCADE' }),
        422,
        'VALIDATION_ERROR',
      ],
      [
        'politica desconhecida',
        await put(id, { onDelete: 'NUNCA' }),
        422,
        'VALIDATION_ERROR',
      ],
      [
        'ponta sem campo',
        await put(id, {
          target: endpoint(pair.mentores, '507f1f77bcf86cd799439011', 'nada'),
        }),
        404,
        'RELATIONSHIP_ENDPOINT_NOT_FOUND',
      ],
      [
        'sem ponta na rota',
        await put(id, {
          source: endpoint(other.alunos, other.mentor, 'mentor'),
          target: endpoint(other.mentores, other.students, 'alunos'),
        }),
        400,
        'RELATIONSHIP_ENDPOINT_MISMATCH',
      ],
    ]

    for (const [label, response, status, code] of refusals) {
      expect(response.statusCode, label).toBe(status)
      expect(response.body.code, label).toBe(code)
    }
  })
})
