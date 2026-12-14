import { MENU_ITEM_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { createMenu, createMenuTree } from '#tests/menu-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Menu Bulk Trash Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  describe('PATCH /menu/bulk-archive', () => {
    it('must send several menus to the trash', async () => {
      const { cookies } = await createAuthenticatedUser()

      const menu1 = await stores.menus.create({
        name: 'A',
        slug: 'a',
        type: MENU_ITEM_TYPE.PAGE,
      })
      const menu2 = await stores.menus.create({
        name: 'B',
        slug: 'b',
        type: MENU_ITEM_TYPE.PAGE,
      })

      const response = await supertest(kernel.server)
        .patch('/menu/bulk-archive')
        .set('Cookie', cookies)
        .send({ ids: [menu1._id.toString(), menu2._id.toString()] })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(2)
    })

    it('must return 401 without authentication', async () => {
      const response = await supertest(kernel.server)
        .patch('/menu/bulk-archive')
        .send({ ids: ['some-id'] })

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Menu Bulk Trash refusals', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  it('answers 403 FORBIDDEN without MANAGE_MENU and writes nothing', async () => {
    await createAuthenticatedUser()
    const target = await stores.menus.create({
      name: 'Alvo',
      slug: 'alvo',
      type: MENU_ITEM_TYPE.PAGE,
      trashed: false,
      trashedAt: null,
    })
    const outsider = await createOutsider()

    const response = await supertest(kernel.server)
      .patch('/menu/bulk-archive')
      .set('Cookie', outsider.cookies)
      .send({ ids: [String(target._id)] })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('FORBIDDEN')
    expect(
      (await stores.menus.collection().findOne({ _id: target._id }))?.trashed,
    ).toBe(false)
  })

  it('counts 0 for ids out of state or missing and touches nothing', async () => {
    const { cookies } = await createAuthenticatedUser()
    const target = await stores.menus.create({
      name: 'Alvo',
      slug: 'alvo',
      type: MENU_ITEM_TYPE.PAGE,
      trashed: true,
      trashedAt: new Date(),
    })

    const response = await supertest(kernel.server)
      .patch('/menu/bulk-archive')
      .set('Cookie', cookies)
      .send({ ids: [String(target._id), '507f1f77bcf86cd799439011'] })

    expect(response.statusCode).toBe(200)
    expect(response.body.modified).toBe(0)
    expect(
      (await stores.menus.collection().findOne({ _id: target._id }))?.trashed,
    ).toBe(true)
  })

  it('answers 422 VALIDATION_ERROR for an empty list', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/menu/bulk-archive')
      .set('Cookie', cookies)
      .send({ ids: [] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('ids')
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/menu/bulk-archive')
      .set('Cookie', cookies)
      .send({ ids: ['nao-e-um-id'] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})

/**
 * The menu trash batch in the API suite (MENU-04): the count adds the
 * descendants taken along.
 */
describe('E2E Menu Bulk Trash cascade', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  it('counts the descendants taken along', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { parent } = await createMenuTree(cookies, 'Lote')
    const solo = await createMenu(cookies, { name: 'Solo', type: 'SEPARATOR' })

    const response = await supertest(kernel.server)
      .patch('/menu/bulk-archive')
      .set('Cookie', cookies)
      .send({ ids: [parent._id, solo._id] })

    expect(response.statusCode).toBe(200)
    expect(response.body).toEqual({ modified: 3 })
  })
})
