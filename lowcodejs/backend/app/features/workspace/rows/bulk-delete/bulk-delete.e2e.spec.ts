import { RELATIONSHIP_ON_DELETE, TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createOutsider,
  createTableViewer,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import {
  provisionParentChild,
  seedTaggedClient,
} from '#tests/relationship-api-fixtures'
import { addRow } from '#tests/table-api-fixtures'
import {
  rowCollection,
  seedTrashableRows,
  trashedRowIds,
} from '#tests/table-seed-fixtures'

describe('E2E Row Bulk Delete Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('DELETE /tables/:slug/rows/bulk-delete', () => {
    it('permanently deletes only what is already in the trash', async () => {
      const { cookies, table, ids } = await seedTrashableRows()
      const target = itemAt(ids, 2)

      // A record outside the trash is not deleted: permanent removal is the
      // second step, never a shortcut.
      const active = await supertest(kernel.server)
        .delete('/tables/products/rows/bulk-delete')
        .set('Cookie', cookies)
        .send({ ids: [target] })
      expect(active.statusCode).toBe(200)
      expect(active.body.deleted).toBe(0)

      const trashed = await supertest(kernel.server)
        .patch('/tables/products/rows/bulk-archive')
        .set('Cookie', cookies)
        .send({ ids: [target] })
      expect(trashed.statusCode).toBe(200)

      const response = await supertest(kernel.server)
        .delete('/tables/products/rows/bulk-delete')
        .set('Cookie', cookies)
        .send({ ids: [target] })

      expect(response.statusCode).toBe(200)
      expect(response.body.deleted).toBe(1)
      const remaining = await (await rowCollection(table)).find({}).toArray()
      expect(remaining.map((row) => String(row._id)).sort()).toEqual(
        [itemAt(ids, 0), itemAt(ids, 1)].sort(),
      )
    })

    it('leaves the links of a row that is not deleted untouched', async () => {
      await resetTableSuite({ dynamic: true, relationships: true })
      const {
        cookies,
        relationshipId,
        clienteId: customerId,
      } = await seedTaggedClient()
      const policy = await supertest(kernel.server)
        .put(`/tables/clientes/relationships/${relationshipId}`)
        .set('Cookie', cookies)
        .send({ onDelete: RELATIONSHIP_ON_DELETE.SET_NULL })
      expect(policy.statusCode).toBe(200)

      // The row is live: the delete skips it, so its onDelete must not run.
      const response = await supertest(kernel.server)
        .delete('/tables/clientes/rows/bulk-delete')
        .set('Cookie', cookies)
        .send({ ids: [customerId] })

      expect(response.statusCode).toBe(200)
      expect(response.body.deleted).toBe(0)

      const links = await supertest(kernel.server)
        .get(`/tables/clientes/relationships/${relationshipId}/links`)
        .query({ side: 'source', recordId: customerId, page: 1, perPage: 10 })
        .set('Cookie', cookies)
      expect(links.statusCode).toBe(200)
      expect(links.body.meta.total).toBe(2)
    })

    it('422 for a body without ids', async () => {
      const { cookies } = await seedTrashableRows()

      const response = await supertest(kernel.server)
        .delete('/tables/products/rows/bulk-delete')
        .set('Cookie', cookies)
        .send({})

      expect(response.statusCode).toBe(422)
    })

    it('404 TABLE_NOT_FOUND for a non-existent table', async () => {
      const { cookies, ids } = await seedTrashableRows()

      const response = await supertest(kernel.server)
        .delete('/tables/nao-existe/rows/bulk-delete')
        .set('Cookie', cookies)
        .send({ ids })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { ids } = await seedTrashableRows()
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .delete('/tables/products/rows/bulk-delete')
        .set('Cookie', outsider.cookies)
        .send({ ids })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const { ids } = await seedTrashableRows()

      const response = await supertest(kernel.server)
        .delete('/tables/products/rows/bulk-delete')
        .send({ ids })

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Row Bulk Delete refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and writes nothing', async () => {
    const viewer = await createTableViewer([TABLE_PERMISSION.REMOVE_ROW])
    const { cookies, table, ids } = await seedTrashableRows(
      ['A', 'B'],
      viewer.permissions,
    )
    const trashed = await supertest(kernel.server)
      .patch('/tables/products/rows/bulk-archive')
      .set('Cookie', cookies)
      .send({ ids })
    expect(trashed.statusCode).toBe(200)

    const response = await supertest(kernel.server)
      .delete('/tables/products/rows/bulk-delete')
      .set('Cookie', viewer.cookies)
      .send({ ids })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(await trashedRowIds(table)).toEqual([...ids].sort())
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await seedTrashableRows()

    const response = await supertest(kernel.server)
      .delete('/tables/products/rows/bulk-delete')
      .set('Cookie', cookies)
      .send({ ids: ['nao-e-um-id'] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})

/**
 * The batch with RESTRICT (REL-04 of the API suite): one blocked one blocks the whole
 * batch, and nothing leaves the trash.
 */
describe('E2E Bulk Delete relationship RESTRICT', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  it('one RESTRICT and one free: 409 and both stay in the trash', async () => {
    const { cookies } = await createAuthenticatedUser()
    const env = await provisionParentChild(cookies, 'RESTRICT')
    const free = await addRow(cookies, env.pai.slug, { nome: 'Livre' })
    await supertest(kernel.server)
      .patch(`/tables/${env.pai.slug}/rows/bulk-archive`)
      .set('Cookie', cookies)
      .send({ ids: [env.P, free] })
      .expect(200)

    const response = await supertest(kernel.server)
      .delete(`/tables/${env.pai.slug}/rows/bulk-delete`)
      .set('Cookie', cookies)
      .send({ ids: [env.P, free] })
    const trash = await supertest(kernel.server)
      .get(`/tables/${env.pai.slug}/rows/paginated`)
      .query({ trashed: 'true' })
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('RELATIONSHIP_DELETE_RESTRICT')
    expect(
      trash.body.data.map((row: { _id: string }) => row._id).sort(),
    ).toEqual([env.P, free].sort())
  })
})
