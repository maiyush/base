import {
  FIELD_TYPE,
  RELATIONSHIP_ON_DELETE,
  TABLE_PERMISSION,
} from '@lowcodejs/shared'
import type { RelationshipDefinition } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  cleanDatabase,
  createIsolatedWorkspace,
  createTableViaApi,
} from '#tests/auth-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'
import { rowCollection } from '#tests/table-seed-fixtures'

import RelationshipFkService from './relationship-fk.service'

const CAPABILITIES = [
  TABLE_PERMISSION.CREATE_TABLE,
  TABLE_PERMISSION.VIEW_TABLE,
  TABLE_PERMISSION.CREATE_FIELD,
]

const FK_SLUG = 'vinculo'

/**
 * The collection name of the owner side comes from the table, not from the stored slug.
 *
 * `owner.tableSlug` is the text the definition keeps, and it went straight to
 * `db.collection(...)`: reads and writes on **any** collection of the
 * environment database starting from `CREATE_FIELD` on one's own table. The
 * creation no longer lets a fake slug be written; this spec covers the other half —
 * the definition already in the database with the slug of another table.
 */
describe('E2E Relationship FK Collection', () => {
  beforeEach(async () => {
    await cleanDatabase()
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.relationshipDefinitions.collection().deleteMany({}),
    )
  })

  it('the definition with a forged slug reads the table collection, not the forged one', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'fk-alpha',
      permissionSlugs: CAPABILITIES,
    })

    const customers = await createTableViaApi(alpha, 'Clientes')
    const orders = await createTableViaApi(alpha, 'Pedidos')
    const segredos = await createTableViaApi(alpha, 'Segredos')

    const alvo = new ObjectId()

    const definition = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      async (): Promise<RelationshipDefinition> => {
        const sourceField = await stores.fields.create({
          name: 'Vínculo',
          slug: FK_SLUG,
          type: FIELD_TYPE.RELATIONSHIP,
          multiple: false,
        })
        const targetField = await stores.fields.create({
          name: 'Vínculo',
          slug: FK_SLUG,
          type: FIELD_TYPE.RELATIONSHIP,
          multiple: false,
        })

        // The row lives in `segredos`, the collection the forged slug points to.
        // `clientes` stays empty on purpose: if the read comes from there, there is
        // nothing to return, and that is what the spec measures.
        const segredosTable = await orFail(
          stores.tables.read({ _id: segredos._id }),
        )
        await (
          await rowCollection(segredosTable)
        ).insertOne({ _id: alvo.toString(), nome: 'alvo' })

        // 1:1 (no side `multiple`): the FK owner is the `source`.
        const created = await stores.relationshipDefinitions.create({
          name: 'Forjado',
          source: {
            table: { _id: customers._id, slug: segredos.slug },
            field: { _id: String(sourceField._id), slug: FK_SLUG },
            visible: true,
            label: 'Clientes',
          },
          target: {
            table: { _id: orders._id, slug: orders.slug },
            field: { _id: String(targetField._id), slug: FK_SLUG },
            visible: true,
            label: 'Pedidos',
          },
          onDelete: RELATIONSHIP_ON_DELETE.RESTRICT,
        })

        return stores.relationshipDefinitions.entity(created)
      },
    )

    const service = getInstanceByToken<RelationshipFkService>(
      RelationshipFkService,
    )

    const result = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () => service.listFkLinks(definition, 'source', String(alvo), 1, 10),
    )

    expect(result.total).toBe(0)
    expect(result.data).toHaveLength(0)
  })

  it('the definition with the right slug keeps reading its collection', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'fk-alpha-ok',
      permissionSlugs: CAPABILITIES,
    })

    const customers = await createTableViaApi(alpha, 'Clientes')
    const orders = await createTableViaApi(alpha, 'Pedidos')

    // Both RELATIONSHIP fields, tied to the tables; the definition is born through the
    // route, which materializes the `_schema` (and the FK, on Postgres) of both sides.
    const endpoint = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      async (): Promise<Record<'source' | 'target', unknown>> => {
        const sourceField = await stores.fields.create({
          name: 'Vínculo',
          slug: FK_SLUG,
          type: FIELD_TYPE.RELATIONSHIP,
          multiple: false,
        })
        const targetField = await stores.fields.create({
          name: 'Vínculo',
          slug: FK_SLUG,
          type: FIELD_TYPE.RELATIONSHIP,
          multiple: false,
        })
        await stores.tables
          .collection()
          .updateOne(
            { _id: customers._id },
            { $push: { fields: String(sourceField._id) } },
          )
        await stores.tables
          .collection()
          .updateOne(
            { _id: orders._id },
            { $push: { fields: String(targetField._id) } },
          )
        return {
          source: {
            table: { _id: customers._id, slug: customers.slug },
            field: { _id: String(sourceField._id), slug: FK_SLUG },
            visible: true,
            label: 'Clientes',
          },
          target: {
            table: { _id: orders._id, slug: orders.slug },
            field: { _id: String(targetField._id), slug: FK_SLUG },
            visible: true,
            label: 'Pedidos',
          },
        }
      },
    )

    const created = await supertest(kernel.server)
      .post(`/tables/${customers.slug}/relationships`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({
        name: 'Correto',
        ...endpoint,
        onDelete: RELATIONSHIP_ON_DELETE.RESTRICT,
      })
    expect(created.statusCode).toBe(201)

    const record = new ObjectId()
    const definition = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      async (): Promise<RelationshipDefinition> => {
        // 1:1 (no side `multiple`): the FK owner is the `source`, and the FK
        // points to a record that exists — on Postgres it is a
        // real constraint.
        const ordersTable = await orFail(
          stores.tables.read({ _id: orders._id }),
        )
        const alvo = new ObjectId()
        await (
          await rowCollection(ordersTable)
        ).insertOne({ _id: alvo.toString(), nome: 'alvo' })

        const customersTable = await orFail(
          stores.tables.read({ _id: customers._id }),
        )
        await (
          await rowCollection(customersTable)
        ).insertOne({
          _id: record.toString(),
          nome: 'registro',
          [FK_SLUG]: alvo.toString(),
        })

        return orFail(
          stores.relationshipDefinitions.read({ _id: created.body._id }),
        )
      },
    )

    const service = getInstanceByToken<RelationshipFkService>(
      RelationshipFkService,
    )

    const result = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () => service.listFkLinks(definition, 'source', String(record), 1, 10),
    )

    expect(result.total).toBe(1)
  })
})
