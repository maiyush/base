import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { createMenuTree, seedMenu } from '#tests/menu-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Menu Send To Trash Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  describe('PATCH /menu/:_id/archive', () => {
    it('must send the menu to the trash successfully', async () => {
      const { cookies } = await createAuthenticatedUser()

      const menu = await seedMenu()

      const response = await supertest(kernel.server)
        .patch(`/menu/${menu._id}/archive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(204)
    })

    // Trashing twice is a 409 of state, not the 404 of a missing menu.
    it('answers 409 MENU_ALREADY_ARCHIVED for a menu already in the trash', async () => {
      const { cookies } = await createAuthenticatedUser()
      const trashedAt = new Date('2026-01-01T00:00:00.000Z')
      const menu = await seedMenu({ trashed: true, trashedAt })

      const response = await supertest(kernel.server)
        .patch(`/menu/${menu._id}/archive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('MENU_ALREADY_ARCHIVED')
      const stored = await stores.menus.collection().findOne({ _id: menu._id })
      expect(stored?.trashedAt).toEqual(trashedAt)
    })

    it('answers 404 MENU_NOT_FOUND for an id that does not exist', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .patch('/menu/507f1f77bcf86cd799439011/archive')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('MENU_NOT_FOUND')
    })

    it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .patch('/menu/nao-e-um-id/archive')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })

    it('answers 403 to whom lacks MANAGE_MENU and keeps the menu active', async () => {
      await createAuthenticatedUser()
      const outsider = await createOutsider()
      const menu = await seedMenu()

      const response = await supertest(kernel.server)
        .patch(`/menu/${menu._id}/archive`)
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(403)
      const stored = await stores.menus.collection().findOne({ _id: menu._id })
      expect(stored?.trashed).toBe(false)
    })

    it('answers 401 without a session', async () => {
      const response = await supertest(kernel.server).patch(
        '/menu/507f1f77bcf86cd799439011/archive',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The menu trash in the API suite (MENU-04): takes the descendants, and the
 * detail still reads the item from the trash.
 */
describe('E2E Menu Send To Trash cascade', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  function show(cookies: string[], id: string): supertest.Test {
    return supertest(kernel.server).get(`/menu/${id}`).set('Cookie', cookies)
  }

  it('takes the descendants, and the detail reads the trashed item', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { parent, child } = await createMenuTree(cookies, 'Lixo')

    const trashed = await supertest(kernel.server)
      .patch(`/menu/${parent._id}/archive`)
      .set('Cookie', cookies)
    const shownParent = await show(cookies, parent._id)
    const shownChild = await show(cookies, child._id)

    expect(trashed.statusCode).toBe(204)
    expect(shownParent.statusCode).toBe(200)
    expect(shownParent.body.trashed).toBe(true)
    expect(shownChild.body.trashed).toBe(true)
  })
})
