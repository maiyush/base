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
import { addRow, provisionProfileTable } from '#tests/table-api-fixtures'
import { seedUnreadableRow } from '#tests/table-seed-fixtures'
import { rowCollection, seedTable } from '#tests/table-seed-fixtures'

describe('E2E Table Row Remove From Trash Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('PATCH /tables/:slug/rows/:_id/unarchive', () => {
    it('must restore the row from the trash successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      await seedTable({
        owner: user._id,
        withTrash: true,
      })

      const createResponse = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ name: 'Product 1' })

      const rowId = createResponse.body._id

      await supertest(kernel.server)
        .patch(`/tables/products/rows/${rowId}/archive`)
        .set('Cookie', cookies)

      const response = await supertest(kernel.server)
        .patch(`/tables/products/rows/${rowId}/unarchive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.trashedAt).toBeNull()
    })
  })
})

describe('E2E Row Remove From Trash refusals', () => {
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

  it('answers 409 NOT_TRASHED for an active row', async () => {
    const { cookies, rowId } = await seedRow()

    const response = await supertest(kernel.server)
      .patch(`/tables/products/rows/${rowId}/unarchive`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('ROW_NOT_ARCHIVED')
  })

  it('answers 404 ROW_NOT_FOUND for an id that does not exist', async () => {
    const { cookies } = await seedRow()

    const response = await supertest(kernel.server)
      .patch('/tables/products/rows/507f1f77bcf86cd799439011/unarchive')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and keeps it in the trash', async () => {
    const viewer = await seedViewer(TABLE_PERMISSION.UPDATE_ROW)
    const { cookies, table, rowId } = await seedRow(
      groupBinding(viewer.groupId, [TABLE_PERMISSION.VIEW_TABLE]),
    )
    await supertest(kernel.server)
      .patch(`/tables/products/rows/${rowId}/archive`)
      .set('Cookie', cookies)

    const response = await supertest(kernel.server)
      .patch(`/tables/products/rows/${rowId}/unarchive`)
      .set('Cookie', viewer.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(await trashedAtOf(table, rowId)).not.toBeNull()
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server).patch(
      '/tables/products/rows/507f1f77bcf86cd799439011/unarchive',
    )

    expect(response.statusCode).toBe(401)
  })
})

/**
 * The restore of the API suite (ROW-05): clears `trashedAt`, refuses a malformed
 * id and the CONTRIBUTOR only restores their own.
 */
describe('E2E Row Remove From Trash lifecycle', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('restores clearing trashedAt; CONTRIBUTOR on a foreign row 403 and malformed id 422', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionProfileTable(cookies, 'Perfis Restaurar')
    const id = await addRow(cookies, table.slug, { nome: 'alheia' })
    const path = `/tables/${table.slug}/rows/${id}`
    await supertest(kernel.server)
      .patch(`${path}/archive`)
      .set('Cookie', cookies)
      .expect(200)

    const byContributor = await supertest(kernel.server)
      .patch(`${path}/unarchive`)
      .set('Cookie', table.actors.contributor.cookies)
    const malformed = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/rows/abc/unarchive`)
      .set('Cookie', cookies)
    const restored = await supertest(kernel.server)
      .patch(`${path}/unarchive`)
      .set('Cookie', cookies)

    expect(byContributor.statusCode).toBe(403)
    expect(byContributor.body.code).toBe('OWN_ROW_ONLY')
    expect(malformed.statusCode).toBe(422)
    expect(malformed.body.code).toBe('VALIDATION_ERROR')
    expect(restored.statusCode).toBe(200)
    expect(restored.body.trashedAt ?? null).toBeNull()
  })
})

/**
 * `_standards/backend.md` §4.6: a row the actor cannot read answers exactly as a
 * missing one, before any 403/409 that would confirm it exists.
 */
describe('E2E Row Unarchive on a row the actor cannot read', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 ROW_NOT_FOUND to a member with UPDATE_ROW outside the private channel, not the 409 of a live row', async () => {
    const { outsider, rowId } = await seedUnreadableRow([
      TABLE_PERMISSION.UPDATE_ROW,
    ])

    const response = await supertest(kernel.server)
      .patch(`/tables/canais/rows/${rowId}/unarchive`)
      .set('Cookie', outsider)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })
})
