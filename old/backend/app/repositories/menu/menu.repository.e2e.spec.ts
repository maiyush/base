import { MENU_ITEM_TYPE } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import type { MenuCreateInput } from '#domain/menu/menu.entity'
import { Menu } from '#domain/menu/menu.entity'
import { stores } from '#tests/stores-fixtures'

import { MenuMemoryRepository } from './menu.memory.repository'
import MenuMongoRepository from './menu.mongo.repository'
import type { MenuRepository } from './menu.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): MenuRepository =>
    getInstanceByToken<MenuRepository>(MenuMongoRepository),
  memory: (): MenuRepository => new MenuMemoryRepository(),
} satisfies Record<string, () => MenuRepository>

describe.each(Object.entries(IMPLEMENTATIONS))(
  'MenuRepository (%s)',
  (_name, make) => {
    let menus: MenuRepository

    beforeEach(async () => {
      await stores.menus.collection().deleteMany({})
      menus = make()
    })

    async function seed(
      overrides: Partial<MenuCreateInput> = {},
    ): Promise<Menu> {
      const created = Menu.create({
        id: menus.nextId(),
        name: 'Item',
        slug: 'item',
        type: MENU_ITEM_TYPE.PAGE,
        owner: null,
        order: 0,
        ...overrides,
      })
      if (created.isLeft()) throw new Error(created.value.code)
      await menus.create(created.value)
      return created.value
    }

    it('create then findActiveById returns the same state', async () => {
      const menu = await seed({ name: 'Clientes', slug: 'clientes', order: 2 })

      const found = await menus.findActiveById(menu.id)

      expect(found?.snapshot()).toMatchObject({
        id: menu.id,
        name: 'Clientes',
        slug: 'clientes',
        order: 2,
        parent: null,
        trashed: false,
      })
    })

    it('save writes the changed state', async () => {
      const menu = await seed()
      menu.edit({ name: 'Outro', icon: 'house' })
      menu.placeAt(5)

      await menus.save(menu)

      expect((await menus.findActiveById(menu.id))?.snapshot()).toMatchObject({
        name: 'Outro',
        icon: 'house',
        order: 5,
      })
    })

    it('an initial item takes the place of the previous one', async () => {
      const old = await seed({ slug: 'a', isInitial: true })
      await seed({ slug: 'b', isInitial: true })

      expect((await menus.detail(old.id))?.isInitial).toBe(false)
    })

    it('trashSubtrees takes the descendants and leaves the rest', async () => {
      const root = await seed({ slug: 'raiz' })
      const child = await seed({ slug: 'filho', parent: root.id })
      const other = await seed({ slug: 'outro' })

      const modified = await menus.trashSubtrees([root.id], new Date())

      expect(modified).toBe(2)
      expect(await menus.findActiveById(child.id)).toBeNull()
      expect(await menus.findTrashedById(child.id)).not.toBeNull()
      expect(await menus.findActiveById(other.id)).not.toBeNull()
    })

    it('restore and delete act only on the trash', async () => {
      const live = await seed({ slug: 'vivo' })
      const trashed = await seed({ slug: 'lixo' })
      await menus.trashSubtrees([trashed.id], new Date())

      expect(await menus.restore([live.id, trashed.id])).toBe(1)
      expect(await menus.delete([live.id])).toBe(1)
      expect(await menus.detail(live.id)).toBeNull()
    })

    it('slugTaken ignores the trash and the item itself', async () => {
      const menu = await seed({ slug: 'clientes' })
      const trashed = await seed({ slug: 'lixo' })
      await menus.trashSubtrees([trashed.id], new Date())

      expect(await menus.slugTaken('clientes')).toBe(true)
      expect(await menus.slugTaken('clientes', menu.id)).toBe(false)
      expect(await menus.slugTaken('lixo')).toBe(false)
    })

    it('children by position, shifted and placed', async () => {
      const parent = await seed({ slug: 'pai' })
      const a = await seed({ slug: 'a', parent: parent.id, order: 0 })
      const b = await seed({ slug: 'b', parent: parent.id, order: 1 })

      await menus.shiftChildren(parent.id, 1, 1)
      expect(await menus.countActiveChildren(parent.id)).toBe(2)
      expect((await menus.findActiveById(b.id))?.order).toBe(2)

      await menus.place([
        { id: a.id, order: 1 },
        { id: b.id, order: 0, parent: null },
      ])
      expect(
        (await menus.listActiveChildren(parent.id)).map((menu) => menu.id),
      ).toEqual([a.id])
      expect(await menus.hasActiveChildren(parent.id)).toBe(true)
      expect((await menus.parentsOfActive()).get(b.id)).toBeNull()
    })

    it('descendantIds walks the whole subtree', async () => {
      const root = await seed({ slug: 'raiz' })
      const child = await seed({ slug: 'filho', parent: root.id })
      const grandchild = await seed({ slug: 'neto', parent: child.id })

      expect((await menus.descendantIds(root.id)).sort()).toEqual(
        [child.id, grandchild.id].sort(),
      )
    })

    it('matching filters, counts and pages by sort', async () => {
      await seed({ name: 'Beta', slug: 'beta' })
      await seed({ name: 'Alfa', slug: 'alfa' })
      const gone = await seed({ name: 'Alfinete', slug: 'alfinete' })
      await menus.trashSubtrees([gone.id], new Date())

      expect(await menus.countMatching({ trashed: false, search: 'alf' })).toBe(
        1,
      )
      const page = await menus.pageMatching({
        trashed: false,
        sort: { name: 'asc' },
        skip: 1,
        limit: 1,
      })
      expect(page.map((menu) => menu.slug)).toEqual(['beta'])
    })

    it('findActivePage finds only PAGE items', async () => {
      await seed({ slug: 'sobre' })
      await seed({ slug: 'grupo', type: MENU_ITEM_TYPE.SEPARATOR })

      expect((await menus.findActivePage('sobre'))?.slug).toBe('sobre')
      expect(await menus.findActivePage('grupo')).toBeNull()
    })

    it('names and items by id include the trash', async () => {
      const menu = await seed({ name: 'Clientes', slug: 'clientes' })
      await menus.trashSubtrees([menu.id], new Date())

      expect((await menus.namesByIds([menu.id])).get(menu.id)).toBe('Clientes')
      expect(await menus.findManyByIds([menu.id])).toHaveLength(1)
    })
  },
)
