import { TABLE_PERMISSION } from '@lowcodejs/shared'
import type { Table, TablePermissions, ValueOf } from '@lowcodejs/shared'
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
  provisionParentChild,
  trashRow,
} from '#tests/relationship-api-fixtures'
import {
  addRow,
  allTypesRow,
  provisionAllTypesTable,
  provisionProfileTable,
  provisionVisibilityTable,
} from '#tests/table-api-fixtures'
import { seedUnreadableRow } from '#tests/table-seed-fixtures'
import {
  fieldPayload,
  rowCollection,
  seedTable,
} from '#tests/table-seed-fixtures'

/**
 * The card trash has no body by design, and that is why it is hostage to the
 * `content-type` the client decides to declare.
 *
 * In production this endpoint ended up failing for weeks — first 500,
 * then 415 — without ever reaching the use-case: the old client was axios, which
 * on a PATCH without data sends `application/x-www-form-urlencoded`, and Fastify
 * refused before the route. These cases exist so that the request shape
 * stops being a detail that breaks the deletion.
 */
describe('E2E Send To Trash Controller', () => {
  let cookies: string[] = []
  let rowId = ''
  let table: Table

  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })

    const auth = await createAuthenticatedUser()
    cookies = auth.cookies
    ;({ table } = await seedTable({
      owner: auth.user._id,
      fields: [fieldPayload({ name: 'Título', slug: 'titulo' })],
      // Without this the `_schema` does not have the `trashedAt` path and the RowStore's
      // `strict` silently discards the write: the endpoint answers 200 and
      // nothing is stored. The builder only generates it from a native TRASHED_AT field,
      // which this fixture does not create.
      withTrash: true,
    }))

    const createdValue = await supertest(kernel.server)
      .post('/tables/products/rows')
      .set('Cookie', cookies)
      .send({ titulo: 'Card' })

    expect(createdValue.status).toBe(201)
    rowId = createdValue.body._id
  })

  /**
   * The proof comes from the database, and not from the response body: the route schema does not
   * declare `trashedAt`, so Fastify removes it on serialization. Checking the
   * response would measure the schema, not the deletion.
   */
  const inTrash = async (id: string): Promise<boolean> => {
    const doc = await (await rowCollection(table)).findOne({ _id: id })

    return Boolean(doc?.trashedAt)
  }

  it('without content-type: the current client path', async () => {
    const r = await supertest(kernel.server)
      .patch(`/tables/products/rows/${rowId}/archive`)
      .set('Cookie', cookies)

    expect(r.status).toBe(200)
    expect(await inTrash(rowId)).toBe(true)
  })

  // The case that broke: axios declares this type on a PATCH without data, and a tab
  // opened before the deploy keeps running the bundle that uses it.
  it('with x-www-form-urlencoded and an empty body: keeps deleting', async () => {
    const r = await supertest(kernel.server)
      .patch(`/tables/products/rows/${rowId}/archive`)
      .set('Cookie', cookies)
      .set('Content-Type', 'application/x-www-form-urlencoded')

    expect(r.status).toBe(200)
    expect(await inTrash(rowId)).toBe(true)
  })

  /**
   * `application/json` with an empty body stays 400, and that is deliberate: the
   * JSON parser is the rest of the API's, and loosening it for a route without a body
   * would touch the whole write surface. An empty body declared as JSON is
   * malformed JSON, and the 400 says so. None of our clients does that — the case
   * exists so that changing this decision is deliberate.
   */
  it('application/json with an empty body stays 400', async () => {
    const r = await supertest(kernel.server)
      .patch(`/tables/products/rows/${rowId}/archive`)
      .set('Cookie', cookies)
      .set('Content-Type', 'application/json')

    expect(r.status).toBe(400)
    // A stable app code, not Fastify's internal `FST_ERR_*` (`backend-fastify.md` §6).
    expect(r.body.code).toBe('INVALID_PARAMETERS')
    expect(r.body.message).toBe('Requisição inválida')
  })

  // The cut of the tolerance: an empty body passes, content of an unknown type
  // does not. Without this the API would accept reading anything it does not know how to interpret.
  it('an unknown type WITH content stays refused', async () => {
    const r = await supertest(kernel.server)
      .patch(`/tables/products/rows/${rowId}/archive`)
      .set('Cookie', cookies)
      .set('Content-Type', 'application/xml')
      .send('<x>1</x>')

    expect(r.status).toBe(415)
    expect(r.body.code).toBe('UNSUPPORTED_MEDIA_TYPE')
    expect(r.body.message).toBe('Tipo de conteúdo não suportado')
  })

  it('requires a session', async () => {
    const r = await supertest(kernel.server).patch(
      `/tables/products/rows/${rowId}/archive`,
    )

    expect(r.status).toBe(401)
  })
})

describe('E2E Row Send To Trash refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  /** The `products` table with one row made by the route. */
  async function seedRow(permissions?: TablePermissions): Promise<{
    cookies: string[]
    table: Table
    rowId: string
  }> {
    const owner = await createAuthenticatedUser()
    const { table } = await seedTable({
      owner: owner.user._id,
      withTrash: true,
      ...(permissions && { permissions }),
    })
    const created = await supertest(kernel.server)
      .post('/tables/products/rows')
      .set('Cookie', owner.cookies)
      .send({ name: 'Product 1' })
    expect(created.statusCode).toBe(201)
    return { cookies: owner.cookies, table, rowId: String(created.body._id) }
  }

  async function trashedAtOf(table: Table, rowId: string): Promise<unknown> {
    const doc = await (await rowCollection(table)).findOne({ _id: rowId })
    return doc?.trashedAt ?? null
  }

  async function seedViewer(
    permission: ValueOf<typeof TABLE_PERMISSION>,
  ): Promise<{ cookies: string[]; groupId: string }> {
    const viewer = await createAuthenticatedUserInGroup({
      groupSlug: 'LEITOR',
      groupName: 'Leitor',
      permissionSlugs: [TABLE_PERMISSION.VIEW_TABLE, permission],
    })
    return { cookies: viewer.cookies, groupId: viewer.groupId }
  }

  it('answers a second trash with 409 ALREADY_TRASHED and keeps the first date', async () => {
    const { cookies, table, rowId } = await seedRow()
    const trash = (): supertest.Test =>
      supertest(kernel.server)
        .patch(`/tables/products/rows/${rowId}/archive`)
        .set('Cookie', cookies)

    expect((await trash()).statusCode).toBe(200)
    const first = await trashedAtOf(table, rowId)
    const again = await trash()

    expect(again.statusCode).toBe(409)
    expect(again.body.code).toBe('ROW_ALREADY_ARCHIVED')
    expect(await trashedAtOf(table, rowId)).toEqual(first)
  })

  it('answers 404 ROW_NOT_FOUND for an id that does not exist', async () => {
    const { cookies } = await seedRow()

    const response = await supertest(kernel.server)
      .patch('/tables/products/rows/507f1f77bcf86cd799439011/archive')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and keeps the row active', async () => {
    const viewer = await seedViewer(TABLE_PERMISSION.UPDATE_ROW)
    const { table, rowId } = await seedRow(
      groupBinding(viewer.groupId, [TABLE_PERMISSION.VIEW_TABLE]),
    )

    const response = await supertest(kernel.server)
      .patch(`/tables/products/rows/${rowId}/archive`)
      .set('Cookie', viewer.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(await trashedAtOf(table, rowId)).toBeNull()
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await seedRow()

    const response = await supertest(kernel.server)
      .patch('/tables/products/rows/nao-e-um-id/archive')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})

/**
 * The trash of the API suite (ROW-05) over the "Todos os Tipos" table: the
 * response masks the password, the detail still reads the row and the trash listing
 * shows it; the CONTRIBUTOR only touches their own.
 */
describe('E2E Row Send To Trash lifecycle', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('the row in the trash comes back masked, the detail reads it and the trash listing shows it', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionAllTypesTable(cookies)
    const row = allTypesRow()
    const id = await addRow(cookies, table.slug, row)
    const path = `/tables/${table.slug}/rows/${id}`

    const trashed = await supertest(kernel.server)
      .patch(`${path}/archive`)
      .set('Cookie', cookies)
    const shown = await supertest(kernel.server)
      .get(path)
      .set('Cookie', cookies)
    const listed = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/paginated`)
      .query({ trashed: 'true', search: String(row.nome) })
      .set('Cookie', cookies)

    expect(trashed.statusCode).toBe(200)
    expect(trashed.body.trashedAt).toBeTruthy()
    expect(trashed.body.senha).not.toBe(row.senha)
    expect(shown.statusCode).toBe(200)
    expect(shown.body.trashedAt).toBeTruthy()
    expect(listed.body.data.map((item: { _id: string }) => item._id)).toContain(
      id,
    )
  })

  it('CONTRIBUTOR does not send a foreign row to the trash', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionProfileTable(cookies, 'Perfis Lixeira')
    const id = await addRow(cookies, table.slug, { nome: 'alheia' })

    const response = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/rows/${id}/archive`)
      .set('Cookie', table.actors.contributor.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('OWN_ROW_ONLY')
  })
})

/**
 * The trash and the restore under field visibility (FLD-09): the response
 * does not return the field without detail.
 */
describe('E2E Row Send To Trash field visibility', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('trash and restore do not return the field without detail', async () => {
    const { cookies } = await createAuthenticatedUser()
    const vis = await provisionVisibilityTable(cookies)
    const path = `/tables/${vis.slug}/rows/${vis.rowId}`

    const trashed = await supertest(kernel.server)
      .patch(`${path}/archive`)
      .set('Cookie', vis.custom.cookies)
    const restored = await supertest(kernel.server)
      .patch(`${path}/unarchive`)
      .set('Cookie', vis.custom.cookies)

    expect(trashed.statusCode).toBe(200)
    expect(trashed.body.sigilo).toBeUndefined()
    expect(restored.statusCode).toBe(200)
    expect(restored.body.sigilo).toBeUndefined()
  })
})

/**
 * The trash does not apply onDelete (REL-04 of the API suite): the child keeps
 * pointing to the parent in the trash.
 */
describe('E2E Row Send To Trash keeps relationships', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  it('sending the CASCADE parent to the trash does not touch the children', async () => {
    const { cookies } = await createAuthenticatedUser()
    const env = await provisionParentChild(cookies, 'CASCADE')

    await trashRow(cookies, env.pai.slug, env.P)

    for (const child of [env.F1, env.F2]) {
      const shown = await supertest(kernel.server)
        .get(`/tables/${env.filho.slug}/rows/${child}`)
        .set('Cookie', cookies)
      expect(shown.statusCode).toBe(200)
      expect(shown.body.pai.map((item: { _id: string }) => item._id)).toEqual([
        env.P,
      ])
    }
  })
})

/**
 * `_standards/backend.md` §4.6: a row the actor cannot read answers exactly as a
 * missing one, before any 403/409 that would confirm it exists.
 */
describe('E2E Row Archive on a row the actor cannot read', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 ROW_NOT_FOUND to a member with UPDATE_ROW outside the private channel', async () => {
    const { outsider, rowId } = await seedUnreadableRow([
      TABLE_PERMISSION.UPDATE_ROW,
    ])

    const response = await supertest(kernel.server)
      .patch(`/tables/canais/rows/${rowId}/archive`)
      .set('Cookie', outsider)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })
})
