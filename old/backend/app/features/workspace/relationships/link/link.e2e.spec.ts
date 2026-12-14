import { RELATIONSHIP_ON_DELETE, TABLE_PERMISSION } from '@lowcodejs/shared'
import { ObjectId } from 'mongodb'
import supertest from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import type { AuthenticatedUser } from '#tests/auth-fixtures'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createTableViewer,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import {
  bindTagViewer,
  clearRowAccess,
  editorOfAuthorsOnly,
  hideRowsOfOthers,
  listedTagLinkIds,
  provisionAuthorsBooks,
  provisionCoursesStudents,
  relateTables,
  seedTaggedClient,
} from '#tests/relationship-api-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'
import { addRow, fieldPutBody, provisionTable } from '#tests/table-api-fixtures'
import {
  publicPermissions,
  rowCollection,
  seedEndpointTable,
} from '#tests/table-seed-fixtures'

/**
 * The same scenario in the three cases: the route table (`minha`) belongs to the attacker
 * (owner = full access); the other end (`salarios`) belongs to MASTER and has no
 * binding at all. The cardinality of each end and the attacker's e-mail change.
 */
async function seedScenario(options: {
  email: string
  multiple: { minha: boolean; salarios: boolean }
}): Promise<{ attacker: AuthenticatedUser; definitionId: string }> {
  const master = await createAuthenticatedUser()

  const attacker = await createAuthenticatedUserInGroup({
    groupSlug: 'vinculador',
    groupName: 'Vinculador',
    permissionSlugs: [
      TABLE_PERMISSION.VIEW_TABLE,
      TABLE_PERMISSION.VIEW_ROW,
      TABLE_PERMISSION.CREATE_ROW,
    ],
    email: options.email,
  })

  const minha = await seedEndpointTable({
    name: 'Minha',
    slug: 'minha',
    ownerId: attacker.user._id,
    multiple: options.multiple.minha,
  })
  const salaries = await seedEndpointTable({
    name: 'Salários',
    slug: 'salarios',
    ownerId: master.user._id,
    multiple: options.multiple.salarios,
  })

  const definition = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
    stores.relationshipDefinitions.create({
      name: 'Minha ↔ Salários',
      source: minha,
      target: salaries,
      onDelete: RELATIONSHIP_ON_DELETE.CASCADE,
    }),
  )

  return { attacker, definitionId: String(definition._id) }
}

describe('E2E Relationship Link Access', () => {
  beforeEach(async () => {
    await resetTableSuite({ relationships: true })
  })

  /**
   * `POST /tables/:slug/relationships/:id/links` authorizes `CREATE_ROW` against the
   * `:slug` table, but the body chose the `side` freely and nobody
   * checked whether that side is really the route's. `belongsToTable` is an OR between the
   * two ends, so it was enough for the definition to touch the attacker's table: asking for the
   * opposite side, the `recordId` started being read as a record of the table on the other
   * side — which never went through `TableAccessMiddleware`.
   *
   * The scenario is N:N (both fields `multiple`) on purpose: on the pivot path there is no
   * FK owner, so the `linkFk` guard covers nothing and the inversion got as far as
   * storing the link.
   */
  describe('Link Side Scope', () => {
    it('refuses the link requested through the side that is not the route table', async () => {
      const { attacker, definitionId } = await seedScenario({
        email: 'lado@lowcodejs.test',
        multiple: { minha: true, salarios: true },
      })

      const response = await supertest(kernel.server)
        .post(`/tables/minha/relationships/${definitionId}/links`)
        .set('Cookie', attacker.cookies)
        .send({
          // The route table is the `source` end; asking for `target` made the
          // `recordId` count as a record of `salarios`.
          side: 'target',
          recordId: String(new ObjectId()),
          otherId: String(new ObjectId()),
        })

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('RELATIONSHIP_SIDE_MISMATCH')
    })
  })

  /**
   * On the pivot (N:N) path the link goes in through both sides, but the route only
   * authorized `CREATE_ROW` on the `:slug` table. The table of the opposite end arrives
   * by `_id` in the definition, so `TableAccessMiddleware` never covers it — and the
   * use-case called `relationship.link` directly, without asking anything about it.
   * The FK path already asked that question inside `linkFk`.
   */
  describe('Link Pivot Access', () => {
    it('refuses the N:N link when the opposite end belongs to a foreign table', async () => {
      const { attacker, definitionId } = await seedScenario({
        email: 'pivo@lowcodejs.test',
        multiple: { minha: true, salarios: true },
      })

      const response = await supertest(kernel.server)
        .post(`/tables/minha/relationships/${definitionId}/links`)
        .set('Cookie', attacker.cookies)
        .send({
          side: 'source',
          recordId: String(new ObjectId()),
          // A record of `salarios`, a table the route never authorized.
          otherId: String(new ObjectId()),
        })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })
  })

  /**
   * `POST /tables/:slug/relationships/:id/links` requires `CREATE_ROW` **on the
   * `:slug` table**. In the REVERSE role `linkFk` inverts the sides (`ownerRowId =
   * otherId`) and the `$set` falls on a row of the table on the **other** side — which never
   * went through `TableAccessMiddleware`. The guard stayed in `linkFk`, and not in the
   * use-case, because editing the definition reaches the same sink through another door (rewriting the
   * definition endpoints through the `PUT`).
   *
   * Cardinality of the scenario: source `multiple: true`, target `multiple: false`
   * — 1:N with the attacker's side multiple, which puts the FK owner side on the
   * victim's table.
   */
  describe('Link Target Access', () => {
    it('refuses the link whose FK would fall on the row of a foreign table', async () => {
      const { attacker, definitionId } = await seedScenario({
        email: 'vinculador@lowcodejs.test',
        multiple: { minha: true, salarios: false },
      })

      const response = await supertest(kernel.server)
        .post(`/tables/minha/relationships/${definitionId}/links`)
        .set('Cookie', attacker.cookies)
        .send({
          side: 'source',
          recordId: String(new ObjectId()),
          otherId: String(new ObjectId()),
        })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })
  })

  /**
   * The route asks CREATE_ROW, and the 1:1/1:N link writes the FK
   * on a row that already exists. A user who could only create rows
   * reassigned the records of others.
   */
  describe('Link FK on an existing row', () => {
    it('refuses to rewrite the FK of a row the actor did not create', async () => {
      const master = await createAuthenticatedUser()
      const creator = await createAuthenticatedUserInGroup({
        groupSlug: 'criador',
        groupName: 'Criador',
        permissionSlugs: [
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.VIEW_ROW,
          TABLE_PERMISSION.CREATE_ROW,
        ],
        email: 'criador@lowcodejs.test',
      })
      const permissions = publicPermissions(
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.CREATE_ROW,
      )
      const orders = await seedEndpointTable({
        name: 'Pedidos',
        slug: 'pedidos',
        ownerId: master.user._id,
        multiple: false,
        permissions,
      })
      const customers = await seedEndpointTable({
        name: 'Clientes',
        slug: 'clientes',
        ownerId: master.user._id,
        multiple: true,
        permissions,
      })
      const definition = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        stores.relationshipDefinitions.create({
          name: 'Pedidos ↔ Clientes',
          source: orders,
          target: customers,
          onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
        }),
      )

      const orderId = new ObjectId()
      const customerId = new ObjectId()
      const ordersTable = await orFail(
        stores.tables.read({ _id: orders.table._id }),
      )
      const customersTable = await orFail(
        stores.tables.read({ _id: customers.table._id }),
      )
      await (
        await rowCollection(ordersTable)
      ).insertOne({ _id: orderId.toString(), creator: String(master.user._id) })
      await (
        await rowCollection(customersTable)
      ).insertOne({ _id: customerId.toString() })

      const response = await supertest(kernel.server)
        .post(`/tables/pedidos/relationships/${definition._id}/links`)
        .set('Cookie', creator.cookies)
        .send({
          side: 'source',
          recordId: String(orderId),
          otherId: String(customerId),
        })

      expect(response.statusCode).toBe(403)
      const stored = await (
        await rowCollection(ordersTable)
      ).findOne({ _id: orderId })
      // The RowStore reads the missing FK as an empty list; what matters is that the
      // customer did not get in.
      expect(JSON.stringify(stored?.[orders.field.slug] ?? null)).not.toContain(
        String(customerId),
      )
    })
  })
})

describe('E2E Relationship Link refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  it('answers 404 RELATIONSHIP_NOT_FOUND for an id that does not exist', async () => {
    const fixture = await seedTaggedClient()

    const response = await supertest(kernel.server)
      .post('/tables/clientes/relationships/507f1f77bcf86cd799439011/links')
      .set('Cookie', fixture.cookies)
      .send({
        side: 'source',
        recordId: fixture.clienteId,
        otherId: String(new ObjectId()),
      })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('RELATIONSHIP_NOT_FOUND')
    expect(await listedTagLinkIds(fixture)).toHaveLength(2)
  })

  it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
    const fixture = await seedTaggedClient()

    const response = await supertest(kernel.server)
      .post(`/tables/clientes/relationships/${fixture.relationshipId}/links`)
      .set('Cookie', fixture.cookies)
      .send({ side: 'source', recordId: 'nao-e-um-id', otherId: 'x' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('recordId')
    expect(await listedTagLinkIds(fixture)).toHaveLength(2)
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and writes nothing', async () => {
    const fixture = await seedTaggedClient()
    const viewer = await createTableViewer([TABLE_PERMISSION.CREATE_ROW])
    await bindTagViewer(viewer.permissions)

    const response = await supertest(kernel.server)
      .post(`/tables/clientes/relationships/${fixture.relationshipId}/links`)
      .set('Cookie', viewer.cookies)
      .send({
        side: 'source',
        recordId: fixture.clienteId,
        otherId: String(new ObjectId()),
      })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(await listedTagLinkIds(fixture)).toHaveLength(2)
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server)
      .post('/tables/clientes/relationships/507f1f77bcf86cd799439011/links')
      .send({
        side: 'source',
        recordId: String(new ObjectId()),
        otherId: String(new ObjectId()),
      })

    expect(response.statusCode).toBe(401)
  })
})

/**
 * The 1:N link through the FK of the API suite (REL-01): the link is synthetic (the `_id`
 * is the owner row's), the FK falls on the row, and the refusals of side, self-link,
 * non-existent end, occupied 1:1 and permission on the FK owner table.
 */
const MISSING = '507f1f77bcf86cd799439011'

describe('E2E Relationship Link by FK', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  function link(
    cookies: string[],
    slug: string,
    relId: string,
    body: Record<string, unknown>,
  ): supertest.Test {
    return supertest(kernel.server)
      .post(`/tables/${slug}/relationships/${relId}/links`)
      .set('Cookie', cookies)
      .send(body)
  }

  it('returns the synthetic link with the owner row id and stores the FK', async () => {
    const { cookies } = await createAuthenticatedUser()
    const env = await provisionAuthorsBooks(cookies)

    const linked = await link(cookies, env.livros.slug, env.relId, {
      side: 'source',
      recordId: env.L2,
      otherId: env.A1,
    })
    const row = await supertest(kernel.server)
      .get(`/tables/${env.livros.slug}/rows/${env.L2}`)
      .set('Cookie', cookies)

    expect(linked.statusCode).toBe(201)
    expect(linked.body._id).toBe(env.L2)
    expect(row.body.autor.map((item: { _id: string }) => item._id)).toEqual([
      env.A1,
    ])
  })

  it('refuses a swapped side, non-existent end, invalid body and a definition or table that do not exist', async () => {
    const { cookies } = await createAuthenticatedUser()
    const env = await provisionAuthorsBooks(cookies)
    const base = { side: 'source', recordId: env.L2, otherId: env.A1 }
    const refusals: Array<
      [string, () => supertest.Test, number, string | null]
    > = [
      [
        'lado trocado',
        (): supertest.Test =>
          link(cookies, env.livros.slug, env.relId, {
            side: 'target',
            recordId: env.A1,
            otherId: env.L1,
          }),
        400,
        'RELATIONSHIP_SIDE_MISMATCH',
      ],
      [
        'recordId inexistente',
        (): supertest.Test =>
          link(cookies, env.livros.slug, env.relId, {
            ...base,
            recordId: MISSING,
          }),
        404,
        null,
      ],
      [
        'recordId malformado',
        (): supertest.Test =>
          link(cookies, env.livros.slug, env.relId, {
            ...base,
            recordId: 'abc',
          }),
        422,
        'VALIDATION_ERROR',
      ],
      [
        'side desconhecido',
        (): supertest.Test =>
          link(cookies, env.livros.slug, env.relId, { ...base, side: 'meio' }),
        422,
        'VALIDATION_ERROR',
      ],
      [
        'metadata texto',
        (): supertest.Test =>
          link(cookies, env.livros.slug, env.relId, { ...base, metadata: 'x' }),
        422,
        'VALIDATION_ERROR',
      ],
      [
        'definicao inexistente',
        (): supertest.Test => link(cookies, env.livros.slug, MISSING, base),
        404,
        'RELATIONSHIP_NOT_FOUND',
      ],
      [
        'definicao malformada',
        (): supertest.Test => link(cookies, env.livros.slug, 'abc', base),
        422,
        'VALIDATION_ERROR',
      ],
      [
        'tabela inexistente',
        (): supertest.Test => link(cookies, 'nao-existe-rel', env.relId, base),
        404,
        'TABLE_NOT_FOUND',
      ],
    ]

    for (const [label, request, status, code] of refusals) {
      const response = await request()
      expect(response.statusCode, label).toBe(status)
      if (code) expect(response.body.code, label).toBe(code)
    }
    const dangling = await link(cookies, env.livros.slug, env.relId, {
      ...base,
      otherId: MISSING,
    })
    expect([404, 409]).toContain(dangling.statusCode)
  })

  it('self-link through the FK 400 and 1:1 with the destination occupied 409', async () => {
    const { cookies } = await createAuthenticatedUser()
    const pessoas = await provisionTable(cookies, 'Pessoas')
    const self = await relateTables(cookies, pessoas, pessoas, {
      name: 'Chefe',
    })
    const P1 = await addRow(cookies, pessoas.slug, { nome: 'P1' })
    const destino = await provisionTable(cookies, 'Um Destino')
    const origem = await provisionTable(cookies, 'Um Origem')
    const pair = await relateTables(cookies, origem, destino, {
      name: 'Par',
      mirrorMultiple: false,
    })
    const D = await addRow(cookies, destino.slug, { nome: 'D' })
    const S1 = await addRow(cookies, origem.slug, { nome: 'S1' })
    const S2 = await addRow(cookies, origem.slug, { nome: 'S2' })

    const selfLink = await link(cookies, pessoas.slug, self.relId, {
      side: 'source',
      recordId: P1,
      otherId: P1,
    })
    await link(cookies, origem.slug, pair.relId, {
      side: 'source',
      recordId: S1,
      otherId: D,
    }).expect(201)
    const taken = await link(cookies, origem.slug, pair.relId, {
      side: 'source',
      recordId: S2,
      otherId: D,
    })

    expect(selfLink.statusCode).toBe(400)
    expect(selfLink.body.code).toBe('RELATIONSHIP_SELF_LINK')
    expect(taken.statusCode).toBe(409)
    expect(taken.body.code).toBe('RELATIONSHIP_TARGET_LIMIT')
  })

  it('without CREATE_ROW on the FK owner table, nor through the target side, 403', async () => {
    const { cookies } = await createAuthenticatedUser()
    const env = await provisionAuthorsBooks(cookies)
    const editor = await editorOfAuthorsOnly(cookies, env)

    const response = await link(editor.cookies, env.autores.slug, env.relId, {
      side: 'target',
      recordId: env.A2,
      otherId: env.L2,
    })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
  })
})

/**
 * The N:N link of the API suite (REL-02): the link is real, with an increasing
 * `order`; the same pair, the ceiling of each side, the self-link, the field in the
 * trash and the table on the other side in the trash are refused.
 */
describe('E2E Relationship Link N:N', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  function link(
    cookies: string[],
    slug: string,
    relId: string,
    recordId: string,
    otherId: string,
  ): supertest.Test {
    return supertest(kernel.server)
      .post(`/tables/${slug}/relationships/${relId}/links`)
      .set('Cookie', cookies)
      .send({ side: 'source', recordId, otherId })
  }

  it('real link with increasing order; same pair 409; third with max 2 409', async () => {
    const { cookies } = await createAuthenticatedUser()
    const env = await provisionCoursesStudents(cookies)
    const add = (course: string): supertest.Test =>
      link(cookies, env.alunos.slug, env.relId, env.A1, course)

    const first = await add(env.C1)
    const second = await add(env.C2)
    const again = await add(env.C1)
    const third = await add(env.C3)

    expect(first.statusCode).toBe(201)
    expect(first.body).toMatchObject({
      relationshipId: env.relId,
      sourceId: env.A1,
      targetId: env.C1,
      order: 0,
    })
    expect(second.body.order).toBe(1)
    expect(again.statusCode).toBe(409)
    expect(again.body.code).toBe('RELATIONSHIP_LINK_DUPLICATE')
    expect(third.statusCode).toBe(409)
    expect(third.body.code).toBe('RELATIONSHIP_SOURCE_MAX')
  })

  it('N:N self-relation with the same record 400', async () => {
    const { cookies } = await createAuthenticatedUser()
    const pessoas = await provisionTable(cookies, 'Amigos')
    const { relId } = await relateTables(cookies, pessoas, pessoas, {
      name: 'Amigos',
      multiple: true,
    })
    const P = await addRow(cookies, pessoas.slug, { nome: 'P' })

    const response = await link(cookies, pessoas.slug, relId, P, P)

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('RELATIONSHIP_SELF_LINK')
  })

  it('field in the trash 404 RELATIONSHIP_FIELD_NOT_FOUND and the table on the other side in the trash 404 TABLE_NOT_FOUND', async () => {
    const { cookies } = await createAuthenticatedUser()
    const byField = await provisionCoursesStudents(cookies)
    const field = await supertest(kernel.server)
      .get(`/tables/${byField.alunos.slug}`)
      .set('Cookie', cookies)
    const coursesField = field.body.fields.find(
      (item: { slug: string }) => item.slug === 'cursos',
    )
    await supertest(kernel.server)
      .patch(
        `/tables/${byField.alunos.slug}/fields/${coursesField._id}/archive`,
      )
      .set('Cookie', cookies)
      .expect(200)
    const byTable = await provisionCoursesStudents(cookies, 'Lixeira')
    await supertest(kernel.server)
      .patch(`/tables/${byTable.cursos.slug}/archive`)
      .set('Cookie', cookies)
      .expect(200)

    const fieldGone = await link(
      cookies,
      byField.alunos.slug,
      byField.relId,
      byField.A1,
      byField.C1,
    )
    const tableGone = await link(
      cookies,
      byTable.alunos.slug,
      byTable.relId,
      byTable.A1,
      byTable.C1,
    )

    expect(fieldGone.statusCode).toBe(404)
    expect(fieldGone.body.code).toBe('RELATIONSHIP_FIELD_NOT_FOUND')
    expect(tableGone.statusCode).toBe(404)
    expect(tableGone.body.code).toBe('TABLE_NOT_FOUND')
  })

  it('max on the target side 409 RELATIONSHIP_TARGET_MAX', async () => {
    const { cookies } = await createAuthenticatedUser()
    const env = await provisionCoursesStudents(cookies)
    const target = await supertest(kernel.server)
      .get(`/tables/${env.cursos.slug}`)
      .set('Cookie', cookies)
    const mirror = target.body.fields.find(
      (item: { relationship?: { relationshipId?: string } }) =>
        item.relationship?.relationshipId === env.relId,
    )
    await supertest(kernel.server)
      .put(`/tables/${env.cursos.slug}/fields/${mirror._id}`)
      .set('Cookie', cookies)
      .send(
        fieldPutBody(mirror, {
          relationship: { ...mirror.relationship, max: 1 },
        }),
      )
      .expect(200)
    const A2 = await addRow(cookies, env.alunos.slug, { nome: 'Aluno 2' })

    await link(cookies, env.alunos.slug, env.relId, env.A1, env.C1).expect(201)
    const full = await link(cookies, env.alunos.slug, env.relId, A2, env.C1)

    expect(full.statusCode).toBe(409)
    expect(full.body.code).toBe('RELATIONSHIP_TARGET_MAX')
  })
})

/**
 * `backend.md` §4.6: a row the actor cannot read answers exactly like a missing
 * one. The customer row belongs to MASTER and `clientes` is bound to the row
 * guard, so the member does not see it; linking to it must not tell it apart
 * from linking to an id that does not exist.
 */
describe('E2E Relationship Link hidden row', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
    await clearRowAccess()
  })

  afterEach(async () => {
    await clearRowAccess()
  })

  it('answers a hidden other row like a missing one and writes no FK', async () => {
    const master = await createAuthenticatedUser()
    const member = await createAuthenticatedUserInGroup({
      groupSlug: 'vinculador-oculto',
      groupName: 'Vinculador oculto',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.CREATE_ROW,
        TABLE_PERMISSION.UPDATE_ROW,
      ],
      email: 'vinculador-oculto@lowcodejs.test',
    })
    const permissions = publicPermissions(
      TABLE_PERMISSION.VIEW_TABLE,
      TABLE_PERMISSION.VIEW_ROW,
      TABLE_PERMISSION.CREATE_ROW,
      TABLE_PERMISSION.UPDATE_ROW,
    )
    const orders = await seedEndpointTable({
      name: 'Pedidos',
      slug: 'pedidos',
      ownerId: master.user._id,
      multiple: false,
      permissions,
    })
    const customers = await seedEndpointTable({
      name: 'Clientes',
      slug: 'clientes',
      ownerId: master.user._id,
      multiple: true,
      permissions,
    })
    const definition = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.relationshipDefinitions.create({
        name: 'Pedidos ↔ Clientes',
        source: orders,
        target: customers,
        onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
      }),
    )
    const ordersTable = await orFail(
      stores.tables.read({ _id: orders.table._id }),
    )
    const customersTable = await orFail(
      stores.tables.read({ _id: customers.table._id }),
    )
    const orderId = new ObjectId().toString()
    const customerId = new ObjectId().toString()
    await (
      await rowCollection(ordersTable)
    ).insertOne({ _id: orderId, creator: String(member.user._id) })
    await (
      await rowCollection(customersTable)
    ).insertOne({ _id: customerId, creator: String(master.user._id) })
    await hideRowsOfOthers(master.cookies, customers.table._id)

    const link = (otherId: string): supertest.Test =>
      supertest(kernel.server)
        .post(`/tables/pedidos/relationships/${definition._id}/links`)
        .set('Cookie', member.cookies)
        .send({ side: 'source', recordId: orderId, otherId })
    const missing = await link(new ObjectId().toString())
    const hidden = await link(customerId)

    expect(missing.statusCode).toBe(409)
    expect(missing.body.code).toBe('RELATIONSHIP_RESTRICT')
    expect(hidden.statusCode).toBe(missing.statusCode)
    expect(hidden.body.code).toBe(missing.body.code)
    expect(hidden.body.message).toBe(missing.body.message)
    const stored = await (
      await rowCollection(ordersTable)
    ).findOne({ _id: orderId })
    expect(JSON.stringify(stored?.[orders.field.slug] ?? null)).not.toContain(
      customerId,
    )
  })
})
