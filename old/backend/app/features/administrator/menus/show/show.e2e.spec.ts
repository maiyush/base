import { MENU_ITEM_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { createMenu, seedMenu } from '#tests/menu-seed-fixtures'
import { stores } from '#tests/stores-fixtures'
import { provisionTable } from '#tests/table-api-fixtures'

describe('E2E Menu Show Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  describe('GET /menu/:_id', () => {
    it('must return the menu successfully', async () => {
      const { cookies } = await createAuthenticatedUser()

      const menu = await seedMenu()

      const response = await supertest(kernel.server)
        .get(`/menu/${menu._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body._id).toBe(menu._id.toString())
      expect(response.body.name).toBe('Dashboard')
    })

    it('must resolve parent as an object with a name', async () => {
      const { cookies } = await createAuthenticatedUser()

      const parent = await stores.menus.create({
        name: 'Gestão',
        slug: 'gestao',
        type: MENU_ITEM_TYPE.SEPARATOR,
      })
      const child = await stores.menus.create({
        name: 'Produtos',
        slug: 'produtos-gestao',
        type: MENU_ITEM_TYPE.PAGE,
        html: '<p>oi</p>',
        parent: parent._id,
      })

      const response = await supertest(kernel.server)
        .get(`/menu/${child._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      // The detail is the only endpoint that resolves the ref: the screen shows the
      // parent's name. The listing returns the raw id; both shapes are deliberate.
      expect(response.body.parent._id).toBe(parent._id.toString())
      expect(response.body.parent.name).toBe('Gestão')
    })
  })
})

/**
 * The menu detail in the API suite (MENU-04): parent and table as objects,
 * children, and the id and permission refusals.
 */
describe('E2E Menu Show references', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  it('parent and table as objects, children, and the id and permission refusals', async () => {
    const { cookies } = await createAuthenticatedUser()
    const outsider = await createOutsider()
    const customers = await provisionTable(cookies, 'Clientes')
    const parent = await createMenu(cookies, {
      name: 'Show Pai',
      type: 'SEPARATOR',
    })
    const child = await createMenu(cookies, {
      name: 'Show Filho',
      type: 'TABLE',
      table: customers._id,
      parent: parent._id,
    })
    const show = (id: string, who = cookies): supertest.Test =>
      supertest(kernel.server).get(`/menu/${id}`).set('Cookie', who)

    const shownChild = await show(child._id)
    const shownParent = await show(parent._id)
    const missing = await show('507f1f77bcf86cd799439011')
    const malformed = await show('abc')
    const denied = await show(child._id, outsider.cookies)

    expect(shownChild.body.parent).toMatchObject({
      _id: parent._id,
      slug: parent.slug,
      type: 'SEPARATOR',
    })
    expect(shownChild.body.table).toMatchObject({
      _id: customers._id,
      slug: customers.slug,
    })
    expect(
      shownParent.body.children.map((item: { _id: string }) => item._id),
    ).toEqual([child._id])
    expect(missing.statusCode).toBe(404)
    expect(missing.body.code).toBe('MENU_NOT_FOUND')
    expect(malformed.statusCode).toBe(422)
    expect(malformed.body.code).toBe('VALIDATION_ERROR')
    expect(denied.statusCode).toBe(403)
  })
})
