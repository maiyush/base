import {
  PERMISSION_TARGET,
  RELATIONSHIP_ON_DELETE,
  TABLE_PERMISSION,
  TablePresets,
} from '@lowcodejs/shared'
import type { ValueOf } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createIsolatedWorkspace,
  createTableViaApi,
  groupBinding,
  type IsolatedWorkspace,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import {
  bindPair,
  provisionUnboundPair,
  relationshipOf,
} from '#tests/relationship-api-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  addRow,
  MINIMAL_TABLE_PUT,
  type ProvisionedTable,
} from '#tests/table-api-fixtures'
import type { RelationshipEndpoint } from '#tests/table-seed-fixtures'
import {
  addRelationshipField,
  seedEndpointTable,
} from '#tests/table-seed-fixtures'

/**
 * Deleting a relationship definition deletes the links of all the
 * records and releases the fields of both tables. Even so the route required
 * `UPDATE_FIELD`, the permission to **edit**, while create requires
 * `CREATE_FIELD` and field deletion requires `REMOVE_FIELD`: whoever could
 * reconfigure the relationship could destroy it.
 */
describe('E2E Relationship Delete Permission', () => {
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
      // Field editing allowed to everyone, field removal to nobody: it is that
      // pair that separates the two permissions.
      permissions: {
        [TABLE_PERMISSION.VIEW_TABLE]: {
          kind: PERMISSION_TARGET.PUBLIC,
          group: null,
        },
        [TABLE_PERMISSION.UPDATE_FIELD]: {
          kind: PERMISSION_TARGET.PUBLIC,
          group: null,
        },
        [TABLE_PERMISSION.REMOVE_FIELD]: {
          kind: PERMISSION_TARGET.NOBODY,
          group: null,
        },
      },
    })
  }

  it('refuses to delete the definition to whoever can only edit fields', async () => {
    const master = await createAuthenticatedUser()

    const editor = await createAuthenticatedUserInGroup({
      groupSlug: 'editor-de-campo',
      groupName: 'Editor de campo',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.UPDATE_FIELD,
      ],
      email: 'editor-campo@lowcodejs.test',
    })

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

    const definition = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.relationshipDefinitions.create({
        name: 'Pedidos ↔ Clientes',
        source: orders,
        target: customers,
        onDelete: RELATIONSHIP_ON_DELETE.CASCADE,
      }),
    )

    const response = await supertest(kernel.server)
      .delete(`/tables/pedidos/relationships/${String(definition._id)}`)
      .set('Cookie', editor.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')

    // A definicao continua viva.
    const still = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.relationshipDefinitions
        .collection()
        .findOne({ _id: String(definition._id) }),
    )
    expect(still?.trashed).not.toBe(true)
  })
})

describe('E2E Relationship Delete Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ relationships: true, workspaces: true })
  })

  /** Two tables made by the route, so the member owns both, plus the link. */
  async function seedDefinition(slug: string): Promise<{
    alpha: IsolatedWorkspace
    route: string
    id: string
  }> {
    const alpha = await createIsolatedWorkspace({
      slug,
      permissionSlugs: [
        TABLE_PERMISSION.CREATE_TABLE,
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.CREATE_FIELD,
        TABLE_PERMISSION.VIEW_FIELD,
      ],
    })
    const customersValue = await addRelationshipField(
      alpha,
      await createTableViaApi(alpha, 'Clientes'),
      { multiple: false },
    )
    const ordersValue = await addRelationshipField(
      alpha,
      await createTableViaApi(alpha, 'Pedidos'),
      { multiple: false },
    )
    const created = await supertest(kernel.server)
      .post(`/tables/${customersValue.table.slug}/relationships`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({
        source: customersValue,
        target: ordersValue,
        onDelete: 'RESTRICT',
      })
    expect(created.statusCode).toBe(201)
    return {
      alpha,
      route: customersValue.table.slug,
      id: String(created.body._id),
    }
  }

  async function trashedOf(
    alpha: IsolatedWorkspace,
    id: string,
  ): Promise<boolean | undefined> {
    const doc = await TenantScope.runWithWorkspaceScope(alpha.workspace, () =>
      stores.relationshipDefinitions.collection().findOne({ _id: id }),
    )
    return doc?.trashed
  }

  it('answers a second delete with RELATIONSHIP_NOT_FOUND, the body of a missing id', async () => {
    const { alpha, route, id } = await seedDefinition('rel-del-twice')
    const remove = (target: string): supertest.Test =>
      supertest(kernel.server)
        .delete(`/tables/${route}/relationships/${target}`)
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)

    expect((await remove(id)).statusCode).toBe(204)
    expect(await trashedOf(alpha, id)).toBe(true)

    const again = await remove(id)
    const missing = await remove('507f1f77bcf86cd799439011')

    expect(again.statusCode).toBe(404)
    expect(again.body.code).toBe('RELATIONSHIP_NOT_FOUND')
    expect(missing.body).toEqual(again.body)
  })

  it('answers 404 through a table the definition does not touch and keeps it', async () => {
    const { alpha, id } = await seedDefinition('rel-del-foreign')
    const otherValue = await createTableViaApi(alpha, 'Outra')

    const response = await supertest(kernel.server)
      .delete(`/tables/${otherValue.slug}/relationships/${id}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('RELATIONSHIP_NOT_FOUND')
    expect(await trashedOf(alpha, id)).not.toBe(true)
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { alpha, route } = await seedDefinition('rel-del-invalid')

    const response = await supertest(kernel.server)
      .delete(`/tables/${route}/relationships/abc`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server).delete(
      '/tables/pedidos/relationships/507f1f77bcf86cd799439011',
    )

    expect(response.statusCode).toBe(401)
  })
})

/**
 * The definition removal in the API suite (REL-03): turns off both fields, the
 * definition vanishes from the link and change routes, and whoever removes needs
 * REMOVE_FIELD on the other table too.
 */
describe('E2E Relationship Delete from unbound fields', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  it('turns off the fields and the definition vanishes from the link and change routes', async () => {
    const { cookies } = await createAuthenticatedUser()
    const pair = await provisionUnboundPair(cookies, 'Del')
    const id = await bindPair(cookies, pair)
    const student = await addRow(cookies, pair.alunos.slug, { nome: 'A' })
    const base = `/tables/${pair.alunos.slug}/relationships/${id}`

    const removed = await supertest(kernel.server)
      .delete(base)
      .set('Cookie', cookies)
    const field = await relationshipOf(cookies, pair.alunos.slug, pair.mentor)
    const links = await supertest(kernel.server)
      .get(`${base}/links`)
      .query({ side: 'source', recordId: student })
      .set('Cookie', cookies)
    const updated = await supertest(kernel.server)
      .put(base)
      .set('Cookie', cookies)
      .send({ onDelete: 'SET_NULL' })

    expect(removed.statusCode).toBe(204)
    expect(field.relationshipId ?? null).toBeNull()
    expect(field.side ?? null).toBeNull()
    for (const response of [links, updated]) {
      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('RELATIONSHIP_NOT_FOUND')
    }
  })

  it('requires REMOVE_FIELD on the other table too, and its field stays bound', async () => {
    const { cookies } = await createAuthenticatedUser()
    const pair = await provisionUnboundPair(cookies, 'S66')
    const id = await bindPair(cookies, pair)
    const fieldCapabilities = [
      TABLE_PERMISSION.VIEW_TABLE,
      TABLE_PERMISSION.VIEW_FIELD,
      TABLE_PERMISSION.UPDATE_FIELD,
      TABLE_PERMISSION.REMOVE_FIELD,
    ]
    const manager = await createAuthenticatedUserInGroup({
      groupSlug: 'gestor-campos',
      groupName: 'Gestor de campos',
      permissionSlugs: fieldCapabilities,
      email: 'gestor-campos@lowcodejs.test',
    })
    const bind = (
      table: ProvisionedTable,
      actions: Array<ValueOf<typeof TABLE_PERMISSION>>,
    ): Promise<unknown> =>
      supertest(kernel.server)
        .put(`/tables/${table.slug}`)
        .set('Cookie', cookies)
        .send({
          name: table.slug,
          ...MINIMAL_TABLE_PUT,
          permissions: {
            ...TablePresets.defaultPermissions(null),
            ...groupBinding(manager.groupId, actions),
          },
        })
        .expect(200)
    await bind(pair.alunos, fieldCapabilities)
    await bind(pair.mentores, [
      TABLE_PERMISSION.VIEW_TABLE,
      TABLE_PERMISSION.VIEW_FIELD,
      TABLE_PERMISSION.UPDATE_FIELD,
    ])

    const response = await supertest(kernel.server)
      .delete(`/tables/${pair.alunos.slug}/relationships/${id}`)
      .set('Cookie', manager.cookies)
    const other = await relationshipOf(
      cookies,
      pair.mentores.slug,
      pair.students,
    )

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(other.relationshipId).toBe(id)
  })
})
