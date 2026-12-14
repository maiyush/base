import { MENU_ITEM_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { createMenu, seedMenu } from '#tests/menu-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

/**
 * `PATCH /menu/reorder` and `PATCH /menu/:_id/unarchive` had no spec: the
 * reorder reads each raw menu (`parent`/`_id`) and writes an `updateOne` per item; the
 * restore is a trash `$set`. Checked against the database.
 */
describe('E2E Menu Reorder / Restore Controllers', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  async function page(slug: string, order: number): Promise<string> {
    const menu = await seedMenu({
      name: slug,
      slug,
      html: `<h1>${slug}</h1>`,
      order,
    })
    return menu._id
  }

  it('reorders the items and nests one into the other', async () => {
    const { cookies } = await createAuthenticatedUser()
    const first = await page('primeiro', 0)
    const second = await page('segundo', 1)
    const third = await page('terceiro', 2)

    const response = await supertest(kernel.server)
      .patch('/menu/reorder')
      .set('Cookie', cookies)
      .send({
        items: [
          { _id: third, order: 0 },
          { _id: first, order: 1 },
          { _id: second, order: 0, parent: first },
        ],
      })
    expect(response.statusCode).toBe(204)

    const stored = await stores.menus
      .collection()
      .find({}, { sort: { slug: 1 } })
      .toArray()
    const bySlug = Object.fromEntries(stored.map((menu) => [menu.slug, menu]))
    expect(bySlug.terceiro.order).toBe(0)
    expect(bySlug.primeiro.order).toBe(1)
    expect(bySlug.segundo.order).toBe(0)
    expect(String(bySlug.segundo.parent)).toBe(first)
  })

  it('restores a menu from the trash', async () => {
    const { cookies } = await createAuthenticatedUser()
    const id = await page('arquivado', 0)
    await stores.menus
      .collection()
      .updateOne(
        { _id: id },
        { $set: { trashed: true, trashedAt: new Date() } },
      )

    const response = await supertest(kernel.server)
      .patch(`/menu/${id}/unarchive`)
      .set('Cookie', cookies)
    expect(response.statusCode).toBe(204)

    const stored = await stores.menus.collection().findOne({ _id: id })
    expect(stored?.trashed).toBe(false)
    expect(stored?.trashedAt).toBeNull()

    const missing = await supertest(kernel.server)
      .patch('/menu/507f1f77bcf86cd799439011/unarchive')
      .set('Cookie', cookies)
    expect(missing.statusCode).toBe(404)
  })

  it('refuses the cycle closed by a parent that is already in the database', async () => {
    const { cookies } = await createAuthenticatedUser()
    const pai = await page('pai', 0)
    const filho = await stores.menus.create({
      name: 'filho',
      slug: 'filho',
      type: MENU_ITEM_TYPE.PAGE,
      html: '<h1>filho</h1>',
      parent: pai,
      table: null,
      url: null,
      order: 0,
    })

    // A single item in the batch: the `parent -> child` chain closes through the `child`, which does not
    // come in the body and therefore was not in `nextParentById`.
    const response = await supertest(kernel.server)
      .patch('/menu/reorder')
      .set('Cookie', cookies)
      .send({ items: [{ _id: pai, order: 0, parent: filho._id }] })

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('INVALID_PARAMETERS')

    const stored = await stores.menus.collection().findOne({ _id: pai })
    expect(stored?.parent ?? null).toBeNull()
  })

  it('refuses to restore when the slug is already live in another menu', async () => {
    const { cookies } = await createAuthenticatedUser()
    const id = await page('relatorios', 0)
    await stores.menus
      .collection()
      .updateOne(
        { _id: id },
        { $set: { trashed: true, trashedAt: new Date() } },
      )

    // With the first in the trash, the slug is free and create accepts the second.
    const created = await supertest(kernel.server)
      .post('/menu')
      .set('Cookie', cookies)
      .send({
        name: 'relatorios',
        type: MENU_ITEM_TYPE.PAGE,
        html: '<h1>relatorios</h1>',
      })
    expect(created.statusCode).toBe(201)

    const response = await supertest(kernel.server)
      .patch(`/menu/${id}/unarchive`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('MENU_ALREADY_EXISTS')

    const stored = await stores.menus.collection().findOne({ _id: id })
    expect(stored?.trashed).toBe(true)
  })

  it('requires authentication', async () => {
    const response = await supertest(kernel.server)
      .patch('/menu/reorder')
      .send({ items: [] })
    expect(response.statusCode).toBe(401)
  })
})

/**
 * The reorder in the API suite (MENU-03): swaps the siblings' order,
 * `parent: null` moves to the root, and an empty list, a non-existent id, different
 * parents, a parent that is the item itself, malformed ids and a negative order are
 * refused; only whoever manages the menu reorders.
 */
describe('E2E Menu Reorder rules', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  function reorder(cookies: string[], items: object[]): supertest.Test {
    return supertest(kernel.server)
      .patch('/menu/reorder')
      .set('Cookie', cookies)
      .send({ items })
  }

  it('swaps the siblings order and parent null moves to the root', async () => {
    const { cookies } = await createAuthenticatedUser()
    const parent = await createMenu(cookies, {
      name: 'Pai Reorder',
      type: 'SEPARATOR',
    })
    const a = await createMenu(cookies, {
      name: 'A',
      type: 'EXTERNAL',
      url: '/a',
      parent: parent._id,
    })
    const b = await createMenu(cookies, {
      name: 'B',
      type: 'EXTERNAL',
      url: '/b',
      parent: parent._id,
    })

    const swapped = await reorder(cookies, [
      { _id: a._id, order: 1 },
      { _id: b._id, order: 0 },
    ])
    const children = await supertest(kernel.server)
      .get(`/menu/${parent._id}`)
      .set('Cookie', cookies)
    await reorder(cookies, [{ _id: a._id, order: 0, parent: null }]).expect(204)
    const moved = await supertest(kernel.server)
      .get(`/menu/${a._id}`)
      .set('Cookie', cookies)

    expect(swapped.statusCode).toBe(204)
    expect(
      children.body.children.map((item: { _id: string }) => item._id),
    ).toEqual([b._id, a._id])
    expect(moved.body.parent ?? null).toBeNull()
  })

  it('refuses an empty list, non-existent or malformed ids, different parents, own parent and negative order', async () => {
    const { cookies } = await createAuthenticatedUser()
    const outsider = await createOutsider()
    const parent = await createMenu(cookies, {
      name: 'Pai Neg',
      type: 'SEPARATOR',
    })
    const a = await createMenu(cookies, {
      name: 'A Neg',
      type: 'EXTERNAL',
      url: '/a',
      parent: parent._id,
    })
    const root = await createMenu(cookies, { name: 'Raiz2', type: 'SEPARATOR' })
    const MISSING = '507f1f77bcf86cd799439011'
    const cases: Array<[string, object[], number, string]> = [
      ['lista vazia', [], 400, 'INVALID_PARAMETERS'],
      ['id inexistente', [{ _id: MISSING, order: 0 }], 404, 'MENU_NOT_FOUND'],
      [
        'pais diferentes',
        [
          { _id: a._id, order: 0 },
          { _id: root._id, order: 1 },
        ],
        400,
        'INVALID_PARAMETERS',
      ],
      [
        'pai e o proprio item',
        [{ _id: a._id, order: 0, parent: a._id }],
        400,
        'INVALID_PARAMETERS',
      ],
      [
        'pai inexistente',
        [{ _id: a._id, order: 0, parent: MISSING }],
        404,
        'MENU_NOT_FOUND',
      ],
      ['id malformado', [{ _id: 'abc', order: 0 }], 422, 'VALIDATION_ERROR'],
      ['ordem negativa', [{ _id: a._id, order: -1 }], 422, 'VALIDATION_ERROR'],
    ]

    for (const [label, items, status, code] of cases) {
      const response = await reorder(cookies, items)
      expect(response.statusCode, label).toBe(status)
      expect(response.body.code, label).toBe(code)
    }
    const denied = await reorder(outsider.cookies, [{ _id: a._id, order: 0 }])
    expect(denied.statusCode).toBe(403)
  })
})
