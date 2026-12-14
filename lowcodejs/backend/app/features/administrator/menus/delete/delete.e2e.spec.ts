import { MENU_ITEM_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { seedMenu, seedTrashedParentWithChild } from '#tests/menu-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Menu Delete Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  describe('DELETE /menu/:_id', () => {
    it('permanently deletes a trash item without active children', async () => {
      const { cookies } = await createAuthenticatedUser()
      const menu = await stores.menus.create({
        name: 'Solto',
        slug: 'solto',
        type: MENU_ITEM_TYPE.PAGE,
        trashed: true,
        trashedAt: new Date(),
      })

      const response = await supertest(kernel.server)
        .delete(`/menu/${menu._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(204)
      expect(
        await stores.menus.collection().countDocuments({ _id: menu._id }),
      ).toBe(0)
    })

    it('refuses to delete a parent in the trash with an active child, like bulk-delete and empty-trash', async () => {
      // It was the only one of the three doors without the guard: the child stayed pointing
      // to a parent that no longer exists.
      const { cookies } = await createAuthenticatedUser()
      const { parent } = await seedTrashedParentWithChild()

      const response = await supertest(kernel.server)
        .delete(`/menu/${parent._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('MENU_HAS_CHILDREN')
      expect(
        await stores.menus.collection().countDocuments({ _id: parent._id }),
      ).toBe(1)
    })

    // An active menu is a 409 of state; only a missing one is the 404.
    it('answers an active menu with 409 MENU_NOT_ARCHIVED and keeps it', async () => {
      const { cookies } = await createAuthenticatedUser()
      const menu = await seedMenu()

      const active = await supertest(kernel.server)
        .delete(`/menu/${menu._id}`)
        .set('Cookie', cookies)
      const missing = await supertest(kernel.server)
        .delete('/menu/507f1f77bcf86cd799439011')
        .set('Cookie', cookies)

      expect(active.statusCode).toBe(409)
      expect(active.body.code).toBe('MENU_NOT_ARCHIVED')
      expect(missing.statusCode).toBe(404)
      expect(missing.body.code).toBe('MENU_NOT_FOUND')
      expect(
        await stores.menus.collection().countDocuments({ _id: menu._id }),
      ).toBe(1)
    })

    it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .delete('/menu/nao-e-um-id')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })

    it('answers 403 to whom lacks MANAGE_MENU and keeps the menu', async () => {
      await createAuthenticatedUser()
      const outsider = await createOutsider()
      const menu = await seedMenu({ trashed: true, trashedAt: new Date() })

      const response = await supertest(kernel.server)
        .delete(`/menu/${menu._id}`)
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(403)
      expect(
        await stores.menus.collection().countDocuments({ _id: menu._id }),
      ).toBe(1)
    })

    it('answers 401 without a session', async () => {
      const response = await supertest(kernel.server).delete(
        '/menu/507f1f77bcf86cd799439011',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})
