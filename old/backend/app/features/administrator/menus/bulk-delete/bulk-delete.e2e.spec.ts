import { MENU_ITEM_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import {
  createMenu,
  createMenuTree,
  seedTrashedParentWithChild,
} from '#tests/menu-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Menu Bulk Delete Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  describe('DELETE /menu/bulk-delete', () => {
    it('must permanently delete menus in the trash', async () => {
      const { cookies } = await createAuthenticatedUser()

      const menu = await stores.menus.create({
        name: 'A',
        slug: 'a',
        type: MENU_ITEM_TYPE.PAGE,
        trashed: true,
        trashedAt: new Date(),
      })

      const response = await supertest(kernel.server)
        .delete('/menu/bulk-delete')
        .set('Cookie', cookies)
        .send({ ids: [menu._id.toString()] })

      expect(response.statusCode).toBe(200)
      expect(response.body.deleted).toBe(1)
    })

    // Without a predicate, the body ids went straight to `deleteMany`: the parent
    // vanished and the active child stayed pointing to an id that no longer exists.
    it('does not delete an item with an active child', async () => {
      const { cookies } = await createAuthenticatedUser()

      const { parent } = await seedTrashedParentWithChild()

      const response = await supertest(kernel.server)
        .delete('/menu/bulk-delete')
        .set('Cookie', cookies)
        .send({ ids: [parent._id.toString()] })

      expect(response.statusCode).toBe(200)
      expect(response.body.deleted).toBe(0)

      const stillThere = await stores.menus
        .collection()
        .findOne({ _id: parent._id })
      expect(stillThere).not.toBeNull()
    })

    it('must return 401 without authentication', async () => {
      const response = await supertest(kernel.server)
        .delete('/menu/bulk-delete')
        .send({ ids: ['some-id'] })

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Menu Bulk Delete refusals', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  it('answers 403 FORBIDDEN without MANAGE_MENU and writes nothing', async () => {
    await createAuthenticatedUser()
    const target = await stores.menus.create({
      name: 'Alvo',
      slug: 'alvo',
      type: MENU_ITEM_TYPE.PAGE,
      trashed: true,
      trashedAt: new Date(),
    })
    const outsider = await createOutsider()

    const response = await supertest(kernel.server)
      .delete('/menu/bulk-delete')
      .set('Cookie', outsider.cookies)
      .send({ ids: [String(target._id)] })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('FORBIDDEN')
    expect(
      (await stores.menus.collection().findOne({ _id: target._id }))?.trashed,
    ).toBe(true)
  })

  it('counts 0 for ids out of state or missing and touches nothing', async () => {
    const { cookies } = await createAuthenticatedUser()
    const target = await stores.menus.create({
      name: 'Alvo',
      slug: 'alvo',
      type: MENU_ITEM_TYPE.PAGE,
      trashed: false,
      trashedAt: null,
    })

    const response = await supertest(kernel.server)
      .delete('/menu/bulk-delete')
      .set('Cookie', cookies)
      .send({ ids: [String(target._id), '507f1f77bcf86cd799439011'] })

    expect(response.statusCode).toBe(200)
    expect(response.body.deleted).toBe(0)
    expect(
      (await stores.menus.collection().findOne({ _id: target._id }))?.trashed,
    ).toBe(false)
  })

  it('answers 422 VALIDATION_ERROR for an empty list', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .delete('/menu/bulk-delete')
      .set('Cookie', cookies)
      .send({ ids: [] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('ids')
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .delete('/menu/bulk-delete')
      .set('Cookie', cookies)
      .send({ ids: ['nao-e-um-id'] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})

/**
 * The menu delete batch in the API suite (MENU-04): only deletes what is
 * in the trash; the active one stays.
 */
describe('E2E Menu Bulk Delete only trash', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  function show(cookies: string[], id: string): supertest.Test {
    return supertest(kernel.server).get(`/menu/${id}`).set('Cookie', cookies)
  }

  it('deletes only what is in the trash and the active one stays', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { parent, child } = await createMenuTree(cookies, 'Apaga')
    const solo = await createMenu(cookies, { name: 'Ativo', type: 'SEPARATOR' })
    await supertest(kernel.server)
      .patch(`/menu/${parent._id}/archive`)
      .set('Cookie', cookies)
      .expect(204)

    const response = await supertest(kernel.server)
      .delete('/menu/bulk-delete')
      .set('Cookie', cookies)
      .send({ ids: [child._id, parent._id, solo._id] })

    expect(response.statusCode).toBe(200)
    expect(response.body).toEqual({ deleted: 2 })
    expect((await show(cookies, solo._id)).statusCode).toBe(200)
  })
})
