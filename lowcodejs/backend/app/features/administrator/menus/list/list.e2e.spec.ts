import {
  MENU_ITEM_TYPE,
  TABLE_PERMISSION,
  TablePresets,
} from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  groupBinding,
} from '#tests/auth-fixtures'
import { resetSuite, resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { provisionTable } from '#tests/table-api-fixtures'
import { publicPermissions, seedTable } from '#tests/table-seed-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E Menu List Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  describe('GET /menu', () => {
    it('must return the list of menus', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/menu')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(Array.isArray(response.body)).toBe(true)
    })

    it('shows a table menu to a non-MASTER member who can open the table, and only to them', async () => {
      const master = await createAuthenticatedUser()
      const reader = await createAuthenticatedUserInGroup({
        groupSlug: 'leitor-menu',
        groupName: 'Leitor',
        permissionSlugs: [TABLE_PERMISSION.VIEW_TABLE],
        email: 'leitor-menu@lowcodejs.test',
      })
      const outsider = await createAuthenticatedUserInGroup({
        groupSlug: 'fora-menu',
        groupName: 'Fora',
        permissionSlugs: [TABLE_PERMISSION.VIEW_TABLE],
        email: 'fora-menu@lowcodejs.test',
      })
      const { table: open } = await seedTable({
        owner: master.user._id,
        slug: 'menu-aberta',
        name: 'Menu aberta',
        permissions: groupBinding(reader.groupId, [
          TABLE_PERMISSION.VIEW_TABLE,
        ]),
      })
      const { table: closed } = await seedTable({
        owner: master.user._id,
        slug: 'menu-fechada',
        name: 'Menu fechada',
        permissions: groupBinding(outsider.groupId, [
          TABLE_PERMISSION.VIEW_TABLE,
        ]),
      })
      for (const table of [open, closed]) {
        await stores.menus.create({
          name: table.name,
          slug: table.slug,
          type: MENU_ITEM_TYPE.TABLE,
          table: table._id,
          parent: null,
          url: `/tables/${table.slug}`,
          // Without visibility the item stays hidden from whoever is not privileged.
          visibility: { kind: 'PUBLIC', group: null },
        })
      }

      // The same decision as the table route: 200 there means the item here.
      const route = await supertest(kernel.server)
        .get(`/tables/${open.slug}`)
        .set('Cookie', reader.cookies)
      expect(route.statusCode).toBe(200)

      const response = await supertest(kernel.server)
        .get('/menu')
        .set('Cookie', reader.cookies)

      expect(response.statusCode).toBe(200)
      const slugs = response.body.map((menu: { slug: string }) => menu.slug)
      expect(slugs).toContain(open.slug)
      expect(slugs).not.toContain(closed.slug)
    })

    it('must return parent as the parent id, not an empty object', async () => {
      const { cookies } = await createAuthenticatedUser()

      const parent = await stores.menus.create({
        name: 'Gestão',
        slug: 'gestao',
        type: MENU_ITEM_TYPE.SEPARATOR,
      })
      await stores.menus.create({
        name: 'Produtos',
        slug: 'produtos-gestao',
        type: MENU_ITEM_TYPE.PAGE,
        html: '<p>oi</p>',
        parent: parent._id,
      })

      const response = await supertest(kernel.server)
        .get('/menu')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)

      const child = response.body.find(
        (menu: { slug: string }) => menu.slug === 'produtos-gestao',
      )
      const root = response.body.find(
        (menu: { slug: string }) => menu.slug === 'gestao',
      )

      // Declaring `object` where a string comes makes the serializer deliver `{}`; the
      // sidebar lost the parent and flattened the whole tree.
      expect(child.parent).toBe(parent._id.toString())
      expect(root.parent).toBeNull()
    })
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('a menu created in one environment does not show up in the other', async () => {
    const { alpha, beta } = await makeIsolationPair()

    const created = await supertest(kernel.server)
      .post('/menu')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({
        name: 'Painel Alpha',
        type: MENU_ITEM_TYPE.EXTERNAL,
        url: '/tables',
      })

    expect(created.statusCode).toBe(201)

    const fromBeta = await supertest(kernel.server)
      .get('/menu')
      .set('Cookie', beta.member.cookies)
      .set('x-workspace', beta.workspace.slug)

    expect(fromBeta.statusCode).toBe(200)
    const names = JSON.stringify(fromBeta.body)
    expect(names).not.toContain('Painel Alpha')
  })
})

/**
 * Visibility in the navigation of the API suite (MENU-02): the privileged one sees
 * everything in order, the item without visibility hides from the regular one, the
 * ancestor's visibility holds, and the table item follows the table's permission.
 */
describe('E2E Menu List visibility', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await resetSuite(stores.menus)
  })

  const PUBLIC = { kind: 'PUBLIC', group: null }
  const NOBODY = { kind: 'NOBODY', group: null }

  async function create(cookies: string[], body: object): Promise<string> {
    const response = await supertest(kernel.server)
      .post('/menu')
      .set('Cookie', cookies)
      .send(body)
    expect(response.statusCode, JSON.stringify(body)).toBe(201)
    return String(response.body._id)
  }

  async function navigation(cookies: string[]): Promise<string[]> {
    const response = await supertest(kernel.server)
      .get('/menu')
      .set('Cookie', cookies)
    expect(response.statusCode).toBe(200)
    return response.body.map((item: { _id: string }) => item._id)
  }

  it('the privileged one sees everything in order; the item without visibility hides from the regular one', async () => {
    const { cookies } = await createAuthenticatedUser()
    const admin = await createAuthenticatedUserInGroup({
      groupSlug: 'ADMINISTRATOR',
      groupName: 'Administrador',
      permissionSlugs: [],
      email: 'admin-menu@lowcodejs.test',
    })
    const plain = await createAuthenticatedUserInGroup({
      groupSlug: 'registrado-menu',
      groupName: 'Registrado',
      permissionSlugs: [],
      email: 'registrado-menu@lowcodejs.test',
    })
    const hidden = await create(cookies, {
      name: 'Sem Visibilidade',
      type: 'EXTERNAL',
      url: '/oculto',
    })
    await create(cookies, { name: 'B', type: 'SEPARATOR', visibility: PUBLIC })
    await create(cookies, { name: 'A', type: 'SEPARATOR', visibility: PUBLIC })

    const master = await supertest(kernel.server)
      .get('/menu')
      .set('Cookie', cookies)
    const orders: number[] = master.body.map(
      (item: { order: number }) => item.order,
    )

    expect(master.body.map((item: { _id: string }) => item._id)).toContain(
      hidden,
    )
    expect(
      master.body.every((item: { trashed: boolean }) => item.trashed === false),
    ).toBe(true)
    expect(orders).toEqual([...orders].sort((left, right) => left - right))
    expect(await navigation(admin.cookies)).toContain(hidden)
    expect(await navigation(plain.cookies)).not.toContain(hidden)
  })

  it('the ancestor visibility holds: GROUP only for the group, NOBODY hides the public child', async () => {
    const { cookies } = await createAuthenticatedUser()
    const member = await createAuthenticatedUserInGroup({
      groupSlug: 'base-menu',
      groupName: 'Base',
      permissionSlugs: [],
      email: 'base-menu@lowcodejs.test',
    })
    const outside = await createAuthenticatedUserInGroup({
      groupSlug: 'fora-menu',
      groupName: 'Fora',
      permissionSlugs: [],
      email: 'fora-menu@lowcodejs.test',
    })
    const group = await create(cookies, {
      name: 'Grupo Base',
      type: 'SEPARATOR',
      visibility: { kind: 'GROUP', group: member.groupId },
    })
    const groupChild = await create(cookies, {
      name: 'Filho Publico',
      type: 'EXTERNAL',
      url: '/f',
      parent: group,
      visibility: PUBLIC,
    })
    const nobody = await create(cookies, {
      name: 'Pai Nobody',
      type: 'SEPARATOR',
      visibility: NOBODY,
    })
    const nobodyChild = await create(cookies, {
      name: 'Filho de Nobody',
      type: 'EXTERNAL',
      url: '/g',
      parent: nobody,
      visibility: PUBLIC,
    })
    const open = await create(cookies, {
      name: 'Publico',
      type: 'EXTERNAL',
      url: '/p',
      visibility: PUBLIC,
    })

    const seenOutside = await navigation(outside.cookies)
    const seenInside = await navigation(member.cookies)

    expect(seenOutside).toContain(open)
    for (const id of [group, groupChild, nobodyChild])
      expect(seenOutside).not.toContain(id)
    expect(seenInside).toEqual(expect.arrayContaining([group, groupChild]))
    expect(seenInside).not.toContain(nobody)
  })

  it('a table item follows the table permission, and the table in the trash hides it', async () => {
    const { cookies } = await createAuthenticatedUser()
    const plain = await createAuthenticatedUserInGroup({
      groupSlug: 'leitor-menu',
      groupName: 'Leitor',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.CREATE_ROW,
      ],
      email: 'leitor-menu@lowcodejs.test',
    })
    const closed = await provisionTable(cookies, 'Privada', {
      permissions: TablePresets.defaultPermissions(null),
    })
    const open = await provisionTable(cookies, 'Publica', {
      permissions: publicPermissions(
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.CREATE_ROW,
      ),
    })
    const table = await create(cookies, {
      name: 'Privada',
      type: 'TABLE',
      table: closed._id,
      visibility: PUBLIC,
    })
    const closedForm = await create(cookies, {
      name: 'Form Privada',
      type: 'FORM',
      table: closed._id,
      visibility: PUBLIC,
    })
    const openForm = await create(cookies, {
      name: 'Form Publica',
      type: 'FORM',
      table: open._id,
      visibility: PUBLIC,
    })
    const openTable = await create(cookies, {
      name: 'Tabela Publica',
      type: 'TABLE',
      table: open._id,
      visibility: PUBLIC,
    })

    const before = await navigation(plain.cookies)
    await supertest(kernel.server)
      .patch(`/tables/${open.slug}/archive`)
      .set('Cookie', cookies)
      .expect(200)
    const after = await navigation(plain.cookies)

    expect(before).not.toContain(table)
    expect(before).not.toContain(closedForm)
    expect(before).toEqual(expect.arrayContaining([openForm, openTable]))
    expect(after).not.toContain(openTable)
  })

  it('401 without a session', async () => {
    const response = await supertest(kernel.server).get('/menu')

    expect(response.statusCode).toBe(401)
    expect(response.body.code).toBe('AUTHENTICATION_REQUIRED')
  })
})
