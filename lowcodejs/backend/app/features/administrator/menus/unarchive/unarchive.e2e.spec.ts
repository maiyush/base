import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { createMenuTree, seedMenu } from '#tests/menu-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Menu Remove From Trash Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  describe('PATCH /menu/:_id/unarchive', () => {
    it('takes the menu out of the trash', async () => {
      const { cookies } = await createAuthenticatedUser()
      const menu = await seedMenu({ trashed: true, trashedAt: new Date() })

      const response = await supertest(kernel.server)
        .patch(`/menu/${menu._id}/unarchive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(204)
      const stored = await stores.menus.collection().findOne({ _id: menu._id })
      expect(stored?.trashed).toBe(false)
      expect(stored?.trashedAt).toBeNull()
    })

    it('409 MENU_ALREADY_EXISTS when a live menu already uses the slug', async () => {
      // The slug index is not unique: without the check, restoring left
      // two live menus competing for the same URL.
      const { cookies } = await createAuthenticatedUser()
      const trashed = await seedMenu({ trashed: true, trashedAt: new Date() })
      await seedMenu()

      const response = await supertest(kernel.server)
        .patch(`/menu/${trashed._id}/unarchive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('MENU_ALREADY_EXISTS')
    })

    it('409 PARENT_MENU_TRASHED when the parent stays in the trash', async () => {
      const { cookies } = await createAuthenticatedUser()
      const parent = await seedMenu({
        name: 'Pai',
        slug: 'pai',
        trashed: true,
        trashedAt: new Date(),
      })
      const child = await seedMenu({
        name: 'Filho',
        slug: 'filho',
        parent: parent._id,
        trashed: true,
        trashedAt: new Date(),
      })

      const response = await supertest(kernel.server)
        .patch(`/menu/${child._id}/unarchive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('PARENT_MENU_TRASHED')
    })

    it('409 MENU_NOT_ARCHIVED for a menu outside the trash', async () => {
      const { cookies } = await createAuthenticatedUser()
      const menu = await seedMenu()

      const response = await supertest(kernel.server)
        .patch(`/menu/${menu._id}/unarchive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('MENU_NOT_ARCHIVED')
    })

    it('403 for whoever does not have MANAGE_MENU', async () => {
      const menu = await seedMenu({ trashed: true, trashedAt: new Date() })
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .patch(`/menu/${menu._id}/unarchive`)
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(403)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).patch(
        '/menu/507f1f77bcf86cd799439011/unarchive',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The menu restore in the API suite (MENU-04): only the requested item comes back; the
 * child stays in the trash.
 */
describe('E2E Menu Remove From Trash only the item', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  function show(cookies: string[], id: string): supertest.Test {
    return supertest(kernel.server).get(`/menu/${id}`).set('Cookie', cookies)
  }

  it('restoring the parent brings back only it', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { parent, child } = await createMenuTree(cookies, 'Volta')
    await supertest(kernel.server)
      .patch(`/menu/${parent._id}/archive`)
      .set('Cookie', cookies)
      .expect(204)

    const restored = await supertest(kernel.server)
      .patch(`/menu/${parent._id}/unarchive`)
      .set('Cookie', cookies)

    expect(restored.statusCode).toBe(204)
    expect((await show(cookies, parent._id)).body.trashed).toBe(false)
    expect((await show(cookies, child._id)).body.trashed).toBe(true)
  })
})
