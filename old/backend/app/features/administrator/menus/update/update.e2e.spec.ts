import { MENU_ITEM_TYPE } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import MenuMongoRepository from '#repositories/menu/menu.mongo.repository'
import type { MenuRepository } from '#repositories/menu/menu.repository'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite, resetTableSuite } from '#tests/database-fixtures'
import { createMenu, seedMenu } from '#tests/menu-seed-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E Menu Update Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  describe('PATCH /menu/:_id', () => {
    it('must update the menu successfully', async () => {
      const { cookies } = await createAuthenticatedUser()

      const menu = await seedMenu()

      const response = await supertest(kernel.server)
        .patch(`/menu/${menu._id}`)
        .set('Cookie', cookies)
        .send({
          name: 'Dashboard Updated',
        })

      expect(response.statusCode).toBe(200)
      expect(response.body.name).toBe('Dashboard Updated')
    })

    it('answers a missing id and a trashed menu with the same 404', async () => {
      const { cookies } = await createAuthenticatedUser()
      const trashed = await seedMenu({ trashed: true, trashedAt: new Date() })

      const fromTrash = await supertest(kernel.server)
        .patch(`/menu/${trashed._id}`)
        .set('Cookie', cookies)
        .send({ name: 'Renomeado' })
      const missing = await supertest(kernel.server)
        .patch('/menu/507f1f77bcf86cd799439011')
        .set('Cookie', cookies)
        .send({ name: 'Renomeado' })

      expect(fromTrash.statusCode).toBe(404)
      expect(fromTrash.body.code).toBe('MENU_NOT_FOUND')
      expect(missing.body).toEqual(fromTrash.body)
      const stored = await stores.menus
        .collection()
        .findOne({ _id: trashed._id })
      expect(stored?.name).toBe('Dashboard')
    })

    it('answers 409 SEPARATOR_HAS_CHILDREN when a separator with children changes type', async () => {
      const { cookies } = await createAuthenticatedUser()
      const separator = await seedMenu({
        name: 'Grupo',
        slug: 'grupo',
        type: MENU_ITEM_TYPE.SEPARATOR,
        html: null,
      })
      await seedMenu({ name: 'Filho', slug: 'filho', parent: separator._id })

      const response = await supertest(kernel.server)
        .patch(`/menu/${separator._id}`)
        .set('Cookie', cookies)
        .send({ type: MENU_ITEM_TYPE.PAGE, html: '<p/>' })

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('SEPARATOR_HAS_CHILDREN')
      const stored = await stores.menus
        .collection()
        .findOne({ _id: separator._id })
      expect(stored?.type).toBe(MENU_ITEM_TYPE.SEPARATOR)
    })

    it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
      const { cookies } = await createAuthenticatedUser()
      const menu = await seedMenu()

      const response = await supertest(kernel.server)
        .patch(`/menu/${menu._id}`)
        .set('Cookie', cookies)
        .send({ type: 'pasta' })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
      expect(response.body.errors).toHaveProperty('type')
      const stored = await stores.menus.collection().findOne({ _id: menu._id })
      expect(stored?.type).toBe(MENU_ITEM_TYPE.PAGE)
    })

    it('answers 403 to whom lacks MANAGE_MENU and writes nothing', async () => {
      await createAuthenticatedUser()
      const outsider = await createOutsider()
      const menu = await seedMenu()

      const response = await supertest(kernel.server)
        .patch(`/menu/${menu._id}`)
        .set('Cookie', outsider.cookies)
        .send({ name: 'Intruso' })

      expect(response.statusCode).toBe(403)
      const stored = await stores.menus.collection().findOne({ _id: menu._id })
      expect(stored?.name).toBe('Dashboard')
    })

    it('answers 401 without a session', async () => {
      const response = await supertest(kernel.server)
        .patch('/menu/507f1f77bcf86cd799439011')
        .send({ name: 'Anonimo' })

      expect(response.statusCode).toBe(401)
    })

    it('renaming keeps the page slug and url', async () => {
      const { cookies } = await createAuthenticatedUser()

      const menu = await seedMenu({
        name: 'Sobre',
        slug: 'sobre',
        html: '<p>x</p>',
        url: '/pages/sobre',
      })

      const response = await supertest(kernel.server)
        .patch(`/menu/${menu._id}`)
        .set('Cookie', cookies)
        .send({ name: 'Quem somos' })

      expect(response.statusCode).toBe(200)
      expect(response.body.slug).toBe('sobre')
      expect(response.body.url).toBe('/pages/sobre')
    })

    it('changing the parent recomputes the slug with the parent suffix', async () => {
      const { cookies } = await createAuthenticatedUser()

      const parent = await stores.menus.create({
        name: 'Institucional',
        slug: 'institucional',
        type: MENU_ITEM_TYPE.SEPARATOR,
        parent: null,
        table: null,
        url: null,
      })
      const menu = await seedMenu({
        name: 'Sobre',
        slug: 'sobre',
        html: '<p>x</p>',
        url: '/pages/sobre',
      })

      const response = await supertest(kernel.server)
        .patch(`/menu/${menu._id}`)
        .set('Cookie', cookies)
        .send({ parent: parent._id })

      expect(response.statusCode).toBe(200)
      expect(response.body.slug).toBe('sobre-institucional')
      expect(response.body.url).toBe('/pages/sobre-institucional')
    })

    it('puts the menu and its siblings back when renumbering the siblings fails', async () => {
      const { cookies } = await createAuthenticatedUser()
      const items = []
      for (const [index, name] of ['Primeiro', 'Segundo', 'Terceiro'].entries())
        items.push(
          await seedMenu({
            name,
            slug: name.toLowerCase(),
            type: MENU_ITEM_TYPE.SEPARATOR,
            html: null,
            order: index,
          }),
        )
      const moved = items[2]

      // The renumbering after the item's own write: the rollback has to take
      // both back. On the repository the use-case holds.
      const failing = vi
        .spyOn(getInstanceByToken<MenuRepository>(MenuMongoRepository), 'place')
        .mockRejectedValueOnce(new Error('renumber failed on purpose'))
      const response = await supertest(kernel.server)
        .patch(`/menu/${moved?._id}`)
        .set('Cookie', cookies)
        .send({ name: 'Movido', order: 0 })
      failing.mockRestore()

      expect(response.statusCode).toBe(500)
      expect(response.body.code).toBe('ADMINISTRATOR_MENU_UPDATE_ERROR')
      const menus = await stores.menus
        .collection()
        .find({ parent: null, trashed: false }, { sort: { order: 1 } })
        .toArray()
      expect(menus.map((menu) => [menu.name, menu.order])).toEqual([
        ['Primeiro', 0],
        ['Segundo', 1],
        ['Terceiro', 2],
      ])
    })
  })
})

describe('E2E Menu Update isolation between workspaces', () => {
  beforeEach(resetIsolationSuite)

  it('answers a menu of another workspace with 404 and leaves it as it was', async () => {
    const { alpha, beta } = await makeIsolationPair()
    const created = await supertest(kernel.server)
      .post('/menu')
      .set('Cookie', beta.member.cookies)
      .set('x-workspace', beta.workspace.slug)
      .send({
        name: 'Painel Beta',
        type: MENU_ITEM_TYPE.EXTERNAL,
        url: '/tables',
      })
    expect(created.statusCode).toBe(201)

    const fromAlpha = await supertest(kernel.server)
      .patch(`/menu/${created.body._id}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Sequestrado' })

    expect(fromAlpha.statusCode).toBe(404)
    expect(fromAlpha.body.code).toBe('MENU_NOT_FOUND')
    const fromBeta = await supertest(kernel.server)
      .get(`/menu/${created.body._id}`)
      .set('Cookie', beta.member.cookies)
      .set('x-workspace', beta.workspace.slug)
    expect(fromBeta.body.name).toBe('Painel Beta')
  })
})

/**
 * Item editing in the API suite (MENU-03): cycles refused, `parent: null`
 * moves to the root, editing without `name` touches neither the slug nor the url, and the
 * rules of each type hold on the PATCH.
 */
describe('E2E Menu Update rules', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await resetSuite(stores.menus)
  })

  function patch(cookies: string[], id: string, body: object): supertest.Test {
    return supertest(kernel.server)
      .patch(`/menu/${id}`)
      .set('Cookie', cookies)
      .send(body)
  }

  it('refuses a cycle, moves to the root and editing without name changes neither slug nor url', async () => {
    const { cookies } = await createAuthenticatedUser()
    const separator = await createMenu(cookies, {
      name: 'Sep Edit',
      type: 'SEPARATOR',
    })
    const child = await createMenu(cookies, {
      name: 'Pag Filha',
      type: 'PAGE',
      html: '<p>a</p>',
      parent: separator._id,
    })

    const iconOnly = await patch(cookies, child._id, { icon: null })
    const intoChild = await patch(cookies, separator._id, {
      parent: child._id,
    })
    const intoSelf = await patch(cookies, separator._id, {
      parent: separator._id,
    })
    const toRoot = await patch(cookies, child._id, { parent: null })
    const parent = await supertest(kernel.server)
      .get(`/menu/${separator._id}`)
      .set('Cookie', cookies)

    expect(iconOnly.statusCode).toBe(200)
    expect(iconOnly.body.slug).toBe(child.slug)
    expect(iconOnly.body.url).toBe(child.url)
    for (const cycle of [intoChild, intoSelf]) {
      expect(cycle.statusCode).toBe(400)
      expect(cycle.body.code).toBe('CIRCULAR_REFERENCE')
    }
    expect(toRoot.statusCode).toBe(200)
    expect(toRoot.body.parent ?? null).toBeNull()
    expect(
      (parent.body.children ?? []).map((item: { _id: string }) => item._id),
    ).not.toContain(child._id)
  })

  it('applies the rules of each type, of parent, of slug and of id', async () => {
    const { cookies } = await createAuthenticatedUser()
    const page = await createMenu(cookies, {
      name: 'Pag Neg',
      type: 'PAGE',
      html: '<p/>',
    })
    const other = await createMenu(cookies, {
      name: 'Outro Neg',
      type: 'SEPARATOR',
    })
    const MISSING = '507f1f77bcf86cd799439011'
    const cases: Array<[string, string, object, number, string]> = [
      ['PAGE sem html', page._id, { type: 'PAGE' }, 422, 'VALIDATION_ERROR'],
      [
        'parent inexistente',
        page._id,
        { parent: MISSING },
        404,
        'PARENT_MENU_NOT_FOUND',
      ],
      [
        'TABLE sem tabela',
        page._id,
        { type: 'TABLE' },
        400,
        'INVALID_PARAMETERS',
      ],
      [
        'tabela inexistente',
        page._id,
        { type: 'TABLE', table: MISSING },
        404,
        'TABLE_NOT_FOUND',
      ],
      [
        'modulo sem extension',
        page._id,
        { type: 'EXTENSION_MODULE' },
        400,
        'INVALID_PARAMETERS',
      ],
      [
        'modulo inexistente',
        page._id,
        {
          type: 'EXTENSION_MODULE',
          extension: { pkg: 'core', extensionId: 'nada' },
        },
        404,
        'EXTENSION_NOT_FOUND',
      ],
      [
        'SEPARATOR inicial',
        other._id,
        { isInitial: true },
        400,
        'INVALID_PARAMETERS',
      ],
      [
        'url insegura',
        page._id,
        { type: 'EXTERNAL', url: 'javascript:alert(1)' },
        422,
        'VALIDATION_ERROR',
      ],
      ['id malformado', 'abc', { name: 'x' }, 422, 'VALIDATION_ERROR'],
    ]

    for (const [label, id, body, status, code] of cases) {
      const response = await patch(cookies, id, body)
      expect(response.statusCode, label).toBe(status)
      expect(response.body.code, label).toBe(code)
    }
    const badTable = await patch(cookies, page._id, {
      type: 'PAGE',
      html: 'x',
      table: 'abc',
    })
    expect([400, 404, 422]).toContain(badTable.statusCode)
  })
})
