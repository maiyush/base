import { TABLE_PERMISSION, TABLE_PROFILE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createOutsider,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import {
  provisionParentChild,
  seedTaggedClient,
} from '#tests/relationship-api-fixtures'
import { stores } from '#tests/stores-fixtures'
import { addRow, provisionProfileTable } from '#tests/table-api-fixtures'
import { rowCollection, seedTrashableRows } from '#tests/table-seed-fixtures'

describe('E2E Row Empty Trash Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('DELETE /tables/:slug/rows/purge', () => {
    it('deletes all trashed rows and keeps the active ones', async () => {
      const { cookies, table, ids } = await seedTrashableRows()
      const trashed = await supertest(kernel.server)
        .patch('/tables/products/rows/bulk-archive')
        .set('Cookie', cookies)
        .send({ ids: [itemAt(ids, 0), itemAt(ids, 1)] })
      expect(trashed.statusCode).toBe(200)

      const response = await supertest(kernel.server)
        .delete('/tables/products/rows/purge')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.deleted).toBe(2)
      const remaining = await (await rowCollection(table)).find({}).toArray()
      expect(remaining.map((row) => String(row._id))).toEqual([itemAt(ids, 2)])
    })

    it('an empty trash counts zero', async () => {
      const { cookies } = await seedTrashableRows()

      const response = await supertest(kernel.server)
        .delete('/tables/products/rows/purge')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.deleted).toBe(0)
    })

    it('404 TABLE_NOT_FOUND for a non-existent table', async () => {
      const { cookies } = await seedTrashableRows([])

      const response = await supertest(kernel.server)
        .delete('/tables/nao-existe/rows/purge')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      await seedTrashableRows([])
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .delete('/tables/products/rows/purge')
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      await seedTrashableRows([])

      const response = await supertest(kernel.server).delete(
        '/tables/products/rows/purge',
      )

      expect(response.statusCode).toBe(401)
    })

    it('403 INSUFFICIENT_PERMISSIONS to the table VIEWER', async () => {
      const { cookies } = await createAuthenticatedUser()
      const table = await provisionProfileTable(cookies, 'Lixeira Perfis')

      const response = await supertest(kernel.server)
        .delete(`/tables/${table.slug}/rows/purge`)
        .set('Cookie', table.actors.viewer.cookies)

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    })

    /**
     * The cascade ran over every trashed row the guard showed while
     * the delete kept only the own-only actor's rows, so another user's
     * trashed row lost its links (or the RESTRICT blocked the actor's purge).
     */
    // Emptying the trash is MASTER only: the contributor is refused before
    // any onDelete runs.
    it('a non-MASTER contributor is refused and runs no onDelete', async () => {
      const {
        cookies,
        clienteId: customerId,
        tagIds,
      } = await seedTaggedClient()
      const contributor = await createAuthenticatedUserInGroup({
        groupSlug: 'registered',
        groupName: 'Registered',
        permissionSlugs: [
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.VIEW_ROW,
          TABLE_PERMISSION.REMOVE_ROW,
        ],
      })
      await stores.tables.collection().updateOne(
        { slug: 'clientes' },
        {
          $set: {
            members: [
              {
                user: contributor.user._id,
                profile: TABLE_PROFILE.CONTRIBUTOR,
              },
            ],
          },
        },
      )
      const trashed = await supertest(kernel.server)
        .patch('/tables/clientes/rows/bulk-archive')
        .set('Cookie', cookies)
        .send({ ids: [customerId] })
      expect(trashed.statusCode).toBe(200)

      const response = await supertest(kernel.server)
        .delete('/tables/clientes/rows/purge')
        .set('Cookie', contributor.cookies)

      expect(response.statusCode).toBe(403)

      // The owner's trashed row keeps both links once restored.
      const restored = await supertest(kernel.server)
        .patch('/tables/clientes/rows/bulk-unarchive')
        .set('Cookie', cookies)
        .send({ ids: [customerId] })
      expect(restored.statusCode).toBe(200)
      const shown = await supertest(kernel.server)
        .get(`/tables/clientes/rows/${customerId}`)
        .set('Cookie', cookies)
      expect(shown.statusCode).toBe(200)
      const linked = JSON.stringify(shown.body.tags ?? [])
      for (const tagId of tagIds) expect(linked).toContain(tagId)
    })
  })
})

/**
 * Emptying the trash with RESTRICT (REL-04 of the API suite): the blocked parent
 * blocks everything, and the trash stays as it was.
 */
describe('E2E Row Empty Trash relationship RESTRICT', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  it('a RESTRICT parent in the trash: 409 and nothing is deleted', async () => {
    const { cookies } = await createAuthenticatedUser()
    const env = await provisionParentChild(cookies, 'RESTRICT')
    const free = await addRow(cookies, env.pai.slug, { nome: 'Livre' })
    await supertest(kernel.server)
      .patch(`/tables/${env.pai.slug}/rows/bulk-archive`)
      .set('Cookie', cookies)
      .send({ ids: [env.P, free] })
      .expect(200)

    const response = await supertest(kernel.server)
      .delete(`/tables/${env.pai.slug}/rows/purge`)
      .set('Cookie', cookies)
    const trash = await supertest(kernel.server)
      .get(`/tables/${env.pai.slug}/rows/paginated`)
      .query({ trashed: 'true' })
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('RELATIONSHIP_DELETE_RESTRICT')
    expect(trash.body.meta.total).toBe(2)
  })
})
