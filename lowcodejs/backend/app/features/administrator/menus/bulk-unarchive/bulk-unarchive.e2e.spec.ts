import { MENU_ITEM_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { createMenu } from '#tests/menu-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Menu Bulk Restore Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  describe('PATCH /menu/bulk-unarchive', () => {
    it('must restore several menus from the trash', async () => {
      const { cookies } = await createAuthenticatedUser()

      const menu = await stores.menus.create({
        name: 'A',
        slug: 'a',
        type: MENU_ITEM_TYPE.PAGE,
        trashed: true,
        trashedAt: new Date(),
      })

      const response = await supertest(kernel.server)
        .patch('/menu/bulk-unarchive')
        .set('Cookie', cookies)
        .send({ ids: [menu._id.toString()] })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(1)
    })

    it('must return 401 without authentication', async () => {
      const response = await supertest(kernel.server)
        .patch('/menu/bulk-unarchive')
        .send({ ids: ['some-id'] })

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Menu Bulk Restore refusals', () => {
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
      .patch('/menu/bulk-unarchive')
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
      .patch('/menu/bulk-unarchive')
      .set('Cookie', cookies)
      .send({ ids: [String(target._id), '507f1f77bcf86cd799439011'] })

    expect(response.statusCode).toBe(200)
    expect(response.body.modified).toBe(0)
    expect(
      (await stores.menus.collection().findOne({ _id: target._id }))?.trashed,
    ).toBe(false)
  })

  it('answers 422 VALIDATION_ERROR for an empty list', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/menu/bulk-unarchive')
      .set('Cookie', cookies)
      .send({ ids: [] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('ids')
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/menu/bulk-unarchive')
      .set('Cookie', cookies)
      .send({ ids: ['nao-e-um-id'] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})

/**
 * The menu restore batch in the API suite (MENU-04): two items from the
 * trash with the same slug do not come back together.
 */
describe('E2E Menu Bulk Restore twins', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  it('two items from the trash with the same slug: only one comes back', async () => {
    const { cookies } = await createAuthenticatedUser()
    const trash = (id: string): Promise<unknown> =>
      supertest(kernel.server)
        .patch(`/menu/${id}/archive`)
        .set('Cookie', cookies)
        .expect(204)
    const one = await createMenu(cookies, { name: 'Gemeo', type: 'SEPARATOR' })
    await trash(one._id)
    const two = await createMenu(cookies, { name: 'Gemeo', type: 'SEPARATOR' })
    await trash(two._id)

    const response = await supertest(kernel.server)
      .patch('/menu/bulk-unarchive')
      .set('Cookie', cookies)
      .send({ ids: [one._id, two._id] })
    const alive = await stores.menus
      .collection()
      .countDocuments({ slug: one.slug, trashed: false })

    expect(response.statusCode).toBe(200)
    expect(response.body).toEqual({ modified: 1 })
    expect(alive).toBe(1)
  })
})
