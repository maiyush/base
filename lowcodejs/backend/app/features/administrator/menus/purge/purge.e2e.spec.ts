import { MENU_ITEM_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import {
  createMenu,
  seedTrashedParentWithChild,
} from '#tests/menu-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Menu Empty Trash Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  describe('DELETE /menu/purge', () => {
    it('must empty the trash', async () => {
      const { cookies } = await createAuthenticatedUser()

      await stores.menus.create({
        name: 'A',
        slug: 'a',
        type: MENU_ITEM_TYPE.PAGE,
        trashed: true,
        trashedAt: new Date(),
      })

      const response = await supertest(kernel.server)
        .delete('/menu/purge')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.deleted).toBe(1)
    })

    // The same guard as `bulk-delete`, applied to the whole trash.
    it('does not delete an item with an active child', async () => {
      const { cookies } = await createAuthenticatedUser()

      const { parent } = await seedTrashedParentWithChild()

      const response = await supertest(kernel.server)
        .delete('/menu/purge')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.deleted).toBe(0)

      const stillThere = await stores.menus
        .collection()
        .findOne({ _id: parent._id })
      expect(stillThere).not.toBeNull()
    })

    it('must return 401 without authentication', async () => {
      const response = await supertest(kernel.server).delete('/menu/purge')
      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * Emptying the menu trash in the API suite (MENU-04): counts what it deleted,
 * the second time counts zero, and only whoever manages the menu empties it.
 */
describe('E2E Menu Empty Trash counts', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  it('counts what it deleted, the second time zero, and whoever does not manage 403', async () => {
    const { cookies } = await createAuthenticatedUser()
    const outsider = await createOutsider()
    const a = await createMenu(cookies, { name: 'Lixo A', type: 'SEPARATOR' })
    const b = await createMenu(cookies, { name: 'Lixo B', type: 'SEPARATOR' })
    await supertest(kernel.server)
      .patch('/menu/bulk-archive')
      .set('Cookie', cookies)
      .send({ ids: [a._id, b._id] })
      .expect(200)
    const empty = (who: string[]): supertest.Test =>
      supertest(kernel.server).delete('/menu/purge').set('Cookie', who)

    const denied = await empty(outsider.cookies)
    const first = await empty(cookies)
    const again = await empty(cookies)

    expect(denied.statusCode).toBe(403)
    expect(first.body).toEqual({ deleted: 2 })
    expect(again.body).toEqual({ deleted: 0 })
  })
})
