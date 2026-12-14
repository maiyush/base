import {
  EXTENSION_TABLE_SCOPE_MODE,
  EXTENSION_TYPE,
  MENU_ITEM_TYPE,
} from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import MenuMongoRepository from '#repositories/menu/menu.mongo.repository'
import type { MenuRepository } from '#repositories/menu/menu.repository'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createOutsider,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { bindExtensionState } from '#tests/extension-seed-fixtures'
import { seedMenu } from '#tests/menu-seed-fixtures'
import { stores } from '#tests/stores-fixtures'
import { provisionTable } from '#tests/table-api-fixtures'

describe('E2E Menu Create Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  describe('POST /menu', () => {
    it('must create the menu successfully', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/menu')
        .set('Cookie', cookies)
        .send({
          name: 'Dashboard',
          type: MENU_ITEM_TYPE.PAGE,
          html: '<h1>Dashboard</h1>',
        })

      expect(response.statusCode).toBe(201)
      expect(response.body.name).toBe('Dashboard')
      expect(response.body.slug).toBe('dashboard')
      expect(response.body.type).toBe(MENU_ITEM_TYPE.PAGE)
    })

    it('answers 409 MENU_ALREADY_EXISTS for a slug in use and writes nothing', async () => {
      const { cookies } = await createAuthenticatedUser()
      await seedMenu()

      const response = await supertest(kernel.server)
        .post('/menu')
        .set('Cookie', cookies)
        .send({ name: 'Dashboard', type: MENU_ITEM_TYPE.PAGE, html: '<p/>' })

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('MENU_ALREADY_EXISTS')
      expect(response.body.errors).toHaveProperty('name')
      expect(await stores.menus.collection().countDocuments({})).toBe(1)
    })

    it('quando duas requisicoes simultaneas criam o mesmo slug, so uma cria e a outra recebe 409', async () => {
      const { cookies } = await createAuthenticatedUser()
      const send = (): Promise<supertest.Response> =>
        supertest(kernel.server)
          .post('/menu')
          .set('Cookie', cookies)
          .send({ name: 'Corrida', type: MENU_ITEM_TYPE.PAGE, html: '<p/>' })

      const responses = await Promise.all(Array.from({ length: 6 }, send))

      expect(responses.map((r) => r.statusCode).sort()).toEqual([
        201, 409, 409, 409, 409, 409,
      ])
      expect(
        await stores.menus.collection().countDocuments({ slug: 'corrida' }),
      ).toBe(1)
    })

    it('answers 404 PARENT_MENU_NOT_FOUND for a parent that does not exist', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/menu')
        .set('Cookie', cookies)
        .send({
          name: 'Filho',
          type: MENU_ITEM_TYPE.PAGE,
          html: '<p/>',
          parent: '507f1f77bcf86cd799439011',
        })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('PARENT_MENU_NOT_FOUND')
      expect(await stores.menus.collection().countDocuments({})).toBe(0)
    })

    it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/menu')
        .set('Cookie', cookies)
        .send({ name: 'Sem tipo', type: 'pasta' })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
      expect(response.body.errors).toHaveProperty('type')
      expect(await stores.menus.collection().countDocuments({})).toBe(0)
    })

    it('answers 403 to whom lacks MANAGE_MENU and writes nothing', async () => {
      await createAuthenticatedUser()
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .post('/menu')
        .set('Cookie', outsider.cookies)
        .send({ name: 'Intruso', type: MENU_ITEM_TYPE.PAGE, html: '<p/>' })

      expect(response.statusCode).toBe(403)
      expect(await stores.menus.collection().countDocuments({})).toBe(0)
    })

    it('answers 401 without a session', async () => {
      const response = await supertest(kernel.server)
        .post('/menu')
        .send({ name: 'Anonimo', type: MENU_ITEM_TYPE.PAGE, html: '<p/>' })

      expect(response.statusCode).toBe(401)
    })

    it('inserting at a position pushes the siblings from there on', async () => {
      const { cookies } = await createAuthenticatedUser()

      for (const name of ['Primeiro', 'Segundo', 'Terceiro']) {
        const created = await supertest(kernel.server)
          .post('/menu')
          .set('Cookie', cookies)
          .send({ name, type: MENU_ITEM_TYPE.SEPARATOR })
        expect(created.statusCode).toBe(201)
      }

      // "Depois de Primeiro" = position 1
      const response = await supertest(kernel.server)
        .post('/menu')
        .set('Cookie', cookies)
        .send({ name: 'Novo', type: MENU_ITEM_TYPE.SEPARATOR, order: 1 })

      expect(response.statusCode).toBe(201)
      expect(response.body.order).toBe(1)

      const menus = await stores.menus
        .collection()
        .find({ parent: null, trashed: false }, { sort: { order: 1 } })
        .toArray()

      expect(menus.map((menu) => [menu.name, menu.order])).toEqual([
        ['Primeiro', 0],
        ['Novo', 1],
        ['Segundo', 2],
        ['Terceiro', 3],
      ])
    })

    it('moves the siblings back when the insert after the shift fails', async () => {
      const { cookies } = await createAuthenticatedUser()

      for (const name of ['Primeiro', 'Segundo', 'Terceiro']) {
        const created = await supertest(kernel.server)
          .post('/menu')
          .set('Cookie', cookies)
          .send({ name, type: MENU_ITEM_TYPE.SEPARATOR })
        expect(created.statusCode).toBe(201)
      }

      // On the repository the use-case holds: a `stores.menus` spy is another
      // instance, and the insert never saw it.
      const failing = vi
        .spyOn(
          getInstanceByToken<MenuRepository>(MenuMongoRepository),
          'create',
        )
        .mockRejectedValueOnce(new Error('insert failed on purpose'))
      const response = await supertest(kernel.server)
        .post('/menu')
        .set('Cookie', cookies)
        .send({ name: 'Novo', type: MENU_ITEM_TYPE.SEPARATOR, order: 1 })
      failing.mockRestore()

      expect(response.statusCode).toBe(500)
      expect(response.body.code).toBe('ADMINISTRATOR_MENU_CREATE_ERROR')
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

/**
 * Each item type in the API suite (MENU-01): the url comes from the type, the child's
 * slug carries the parent's, the order goes to the end, the owner comes lean, there is only one
 * home page per plane, and each type's rules refuse what is missing.
 */
describe('E2E Menu Create item types', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  function post(cookies: string[], body: object): supertest.Test {
    return supertest(kernel.server)
      .post('/menu')
      .set('Cookie', cookies)
      .send(body)
  }

  const PUBLIC = { kind: 'PUBLIC', group: null }

  it('derives the url of each type, chains the parent slug and puts the child at the end', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const customers = await provisionTable(cookies, 'Clientes')
    const create = async (body: object): Promise<Record<string, unknown>> => {
      const response = await post(cookies, { visibility: PUBLIC, ...body })
      expect(response.statusCode, JSON.stringify(body)).toBe(201)
      return response.body
    }

    const separator = await create({ name: 'Cadastros', type: 'SEPARATOR' })
    const child = await create({
      name: 'Clientes',
      type: 'TABLE',
      table: customers._id,
      parent: separator._id,
    })
    const second = await create({
      name: 'Outro',
      type: 'EXTERNAL',
      url: 'https://exemplo.com',
      parent: separator._id,
    })
    const form = await create({
      name: 'Novo Cliente',
      type: 'FORM',
      table: customers._id,
    })
    const page = await create({
      name: 'Sobre',
      type: 'PAGE',
      html: '<h1>Sobre</h1>',
    })
    const external = await create({
      name: 'Site',
      type: 'EXTERNAL',
      url: 'https://exemplo.com',
    })
    const module = await create({
      name: 'Boas-vindas',
      type: 'EXTENSION_MODULE',
      extension: { pkg: 'core', extensionId: 'welcome' },
    })

    expect(separator).toMatchObject({
      type: 'SEPARATOR',
      parent: null,
      trashed: false,
      isInitial: false,
      slug: 'cadastros',
    })
    expect(child).toMatchObject({
      url: `/tables/${customers.slug}`,
      slug: 'clientes-cadastros',
      order: 0,
    })
    expect(second.order).toBe(1)
    expect(form.url).toBe(`/tables/${customers.slug}/row/create`)
    expect(page.url).toBe(`/pages/${String(page.slug)}`)
    expect(external.url).toBe('https://exemplo.com')
    expect(module.url).toBe('/e/core/welcome')
    expect(Object.keys(Object(module.owner)).sort()).toEqual([
      '_id',
      'email',
      'name',
    ])
    expect(module.owner).toMatchObject({ _id: user._id })
  })

  // `enabled` lives in the environment state: a module turned on in this
  // environment over a catalog entry that is off must be accepted. The menu read
  // the bare catalog and answered 400 EXTENSION_NOT_ACTIVE (MENU-01).
  it('accepts a module enabled in the environment over a disabled catalog entry', async () => {
    const { cookies } = await createAuthenticatedUser()
    const catalog = await stores.extensions.create({
      pkg: 'apps',
      type: EXTENSION_TYPE.MODULE,
      extensionId: 'menu-spec-module',
      name: 'Menu spec module',
      version: '1.0.0',
      enabled: false,
      available: true,
      tableScope: { mode: EXTENSION_TABLE_SCOPE_MODE.NONE, tableIds: [] },
      tableSettings: {},
      manifestSnapshot: {},
      permissions: { view: [] },
    })
    try {
      await bindExtensionState(
        catalog._id,
        { enabled: true },
        { installationScope: true },
      )
      const response = await post(cookies, {
        visibility: PUBLIC,
        name: 'Modulo do ambiente',
        type: 'EXTENSION_MODULE',
        extension: { pkg: 'apps', extensionId: 'menu-spec-module' },
      })
      expect(response.statusCode, JSON.stringify(response.body)).toBe(201)
      expect(response.body.url).toBe('/e/apps/menu-spec-module')
    } finally {
      await stores.extensions
        .collection()
        .deleteMany({ extensionId: 'menu-spec-module' })
      await stores.extensionWorkspaceStates
        .collection()
        .deleteMany({ extension: catalog._id })
    }
  })

  it('only one home page per plane: the new one removes the mark of the previous one', async () => {
    const { cookies } = await createAuthenticatedUser()
    const first = await post(cookies, {
      name: 'Inicial',
      type: 'PAGE',
      html: '<p>x</p>',
      isInitial: true,
    })
    const second = await post(cookies, {
      name: 'Outra Inicial',
      type: 'EXTERNAL',
      url: '/x',
      isInitial: true,
    })

    const again = await supertest(kernel.server)
      .get(`/menu/${first.body._id}`)
      .set('Cookie', cookies)

    expect(first.body.isInitial).toBe(true)
    expect(second.body.isInitial).toBe(true)
    expect(again.body.isInitial).toBe(false)
  })

  it('refuses what each type requires and what the validator blocks', async () => {
    const { cookies } = await createAuthenticatedUser()
    const MISSING = '507f1f77bcf86cd799439011'
    const cases: Array<[string, object, number, string]> = [
      [
        'TABLE sem table',
        { name: 'A', type: 'TABLE' },
        400,
        'INVALID_PARAMETERS',
      ],
      [
        'FORM sem table',
        { name: 'B', type: 'FORM' },
        400,
        'INVALID_PARAMETERS',
      ],
      [
        'table inexistente',
        { name: 'C', type: 'TABLE', table: MISSING },
        404,
        'TABLE_NOT_FOUND',
      ],
      [
        'SEPARATOR inicial',
        { name: 'D', type: 'SEPARATOR', isInitial: true },
        400,
        'INVALID_PARAMETERS',
      ],
      ['PAGE sem html', { name: 'E', type: 'PAGE' }, 422, 'VALIDATION_ERROR'],
      [
        'EXTERNAL sem url',
        { name: 'F', type: 'EXTERNAL' },
        422,
        'VALIDATION_ERROR',
      ],
      [
        'url javascript:',
        { name: 'G', type: 'EXTERNAL', url: 'javascript:alert(1)' },
        422,
        'VALIDATION_ERROR',
      ],
      [
        'url //evil.com',
        { name: 'H', type: 'EXTERNAL', url: '//evil.com' },
        422,
        'VALIDATION_ERROR',
      ],
      [
        'modulo sem extension',
        { name: 'I', type: 'EXTENSION_MODULE' },
        422,
        'VALIDATION_ERROR',
      ],
      [
        'extensao inexistente',
        {
          name: 'J',
          type: 'EXTENSION_MODULE',
          extension: { pkg: 'core', extensionId: 'nao-existe' },
        },
        404,
        'EXTENSION_NOT_FOUND',
      ],
      ['sem name', { type: 'SEPARATOR' }, 422, 'VALIDATION_ERROR'],
      [
        'order negativo',
        { name: 'K', type: 'SEPARATOR', order: -1 },
        422,
        'VALIDATION_ERROR',
      ],
      [
        'grupo malformado',
        {
          name: 'L',
          type: 'SEPARATOR',
          visibility: { kind: 'GROUP', group: 'abc' },
        },
        422,
        'VALIDATION_ERROR',
      ],
    ]

    for (const [label, body, status, code] of cases) {
      const response = await post(cookies, body)
      expect(response.statusCode, label).toBe(status)
      expect(response.body.code, label).toBe(code)
    }
    const badIds = [
      await post(cookies, {
        name: 'Pai Ruim',
        type: 'SEPARATOR',
        parent: 'abc',
      }),
      await post(cookies, {
        name: 'Tabela Ruim',
        type: 'PAGE',
        html: '<p/>',
        table: 'abc',
      }),
      await post(cookies, { name: '!!!', type: 'SEPARATOR' }),
    ]
    for (const response of badIds)
      expect([400, 404, 409, 422]).toContain(response.statusCode)
  })

  it('whoever has MANAGE_MENU creates', async () => {
    await createAuthenticatedUser()
    const manager = await createAuthenticatedUserInGroup({
      groupSlug: 'gestor-menu',
      groupName: 'Gestor de menu',
      permissionSlugs: ['MANAGE_MENU'],
      email: 'gestor-menu@lowcodejs.test',
    })

    const response = await post(manager.cookies, {
      name: 'Do gestor',
      type: 'SEPARATOR',
      visibility: PUBLIC,
    })

    expect(response.statusCode).toBe(201)
  })
})
