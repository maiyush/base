import { ROLE } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { Permission } from '#domain/permission/permission.entity'
import type { UserGroupCreateInput } from '#domain/user-group/user-group.entity'
import { UserGroup } from '#domain/user-group/user-group.entity'
import { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'
import PermissionMongoRepository from '#repositories/permission/permission.mongo.repository'
import type { PermissionRepository } from '#repositories/permission/permission.repository'
import { stores } from '#tests/stores-fixtures'

import { UserGroupMemoryRepository } from './user-group.memory.repository'
import UserGroupMongoRepository from './user-group.mongo.repository'
import type { UserGroupRepository } from './user-group.repository'

type Pair = {
  readonly permissions: PermissionRepository
  readonly groups: UserGroupRepository
}

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): Pair => ({
    permissions: getInstanceByToken<PermissionRepository>(
      PermissionMongoRepository,
    ),
    groups: getInstanceByToken<UserGroupRepository>(UserGroupMongoRepository),
  }),
  memory: (): Pair => {
    const permissions = new PermissionMemoryRepository()
    return { permissions, groups: new UserGroupMemoryRepository(permissions) }
  },
} satisfies Record<string, () => Pair>

describe.each(Object.entries(IMPLEMENTATIONS))(
  'UserGroupRepository (%s)',
  (_name, make) => {
    let groups: UserGroupRepository
    let permissions: PermissionRepository

    beforeEach(async () => {
      await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        stores.userGroups.collection().deleteMany({}),
      )
      await stores.permissions.collection().deleteMany({})
      ;({ groups, permissions } = make())
    })

    async function seed(
      overrides: Partial<UserGroupCreateInput> = {},
    ): Promise<UserGroup> {
      const created = UserGroup.create(
        {
          id: groups.nextId(),
          name: 'Grupo',
          slug: `grupo-${groups.nextId()}`,
          description: null,
          permissions: ['aaaaaaaaaaaaaaaaaaaaaaaa'],
          ...overrides,
        },
        { slugTaken: false, unknownReference: null, encompassedSlugs: [] },
      )
      if (created.isLeft()) throw new Error(created.value.code)
      await groups.create(created.value)
      return created.value
    }

    it('create then findActiveById returns the same state', async () => {
      const group = await seed({ name: 'Vendas', slug: 'vendas' })

      expect((await groups.findActiveById(group.id))?.snapshot()).toMatchObject(
        {
          id: group.id,
          name: 'Vendas',
          slug: 'vendas',
          permissions: ['aaaaaaaaaaaaaaaaaaaaaaaa'],
          encompasses: [],
          trashed: false,
        },
      )
    })

    it('save writes the changed state and keeps the slug', async () => {
      const group = await seed({ slug: 'vendas' })
      group.change(
        { name: 'Comercial', description: 'novo' },
        { unknownReference: null, encompassedSlugs: [], hierarchy: new Map() },
      )

      await groups.save(group)

      expect((await groups.findActiveById(group.id))?.snapshot()).toMatchObject(
        { name: 'Comercial', description: 'novo', slug: 'vendas' },
      )
    })

    it('detail loads the permissions and includes the trash', async () => {
      await permissions.syncCatalog([
        Permission.define({
          slug: 'VIEW_TABLE',
          name: 'Ver tabela',
          description: null,
        }),
      ])
      const [id] = [...(await permissions.activeIdsBySlug()).values()]
      const group = await seed({ permissions: [id ?? ''] })
      await groups.trash([group.id], new Date())

      expect(await groups.detail(group.id)).toMatchObject({
        _id: group.id,
        trashed: true,
        permissions: [{ _id: id, slug: 'VIEW_TABLE' }],
      })
    })

    it('trash, restore and delete count what they touched', async () => {
      const live = await seed()
      const trashed = await seed()
      await groups.trash([trashed.id], new Date())

      expect(await groups.trash([live.id, trashed.id], new Date())).toBe(1)
      expect(await groups.restore([live.id])).toBe(1)
      expect(await groups.delete([live.id, trashed.id])).toBe(2)
      expect(await groups.detail(live.id)).toBeNull()
    })

    it('finds by state: live, trashed and the trash listing', async () => {
      const live = await seed()
      const trashed = await seed()
      await groups.trash([trashed.id], new Date())

      expect(await groups.findTrashedById(live.id)).toBeNull()
      expect(await groups.findActiveById(trashed.id)).toBeNull()
      expect(
        (await groups.findActiveByIds([live.id, trashed.id])).map((g) => g.id),
      ).toEqual([live.id])
      expect(
        (await groups.findTrashedByIds([live.id, trashed.id])).map((g) => g.id),
      ).toEqual([trashed.id])
      expect((await groups.listTrashed()).map((g) => g.id)).toEqual([
        trashed.id,
      ])
    })

    it('slug questions: in use counts the trash, taken does not', async () => {
      const group = await seed({ slug: 'lixo' })
      await groups.trash([group.id], new Date())

      expect(await groups.slugInUse('lixo')).toBe(true)
      expect(await groups.activeSlugTaken('lixo')).toBe(false)
      expect(await groups.findActiveIdBySlug('lixo')).toBeNull()
      expect(await groups.findIdBySlug('lixo')).toBe(group.id)
    })

    it('references: live ids, slugs and existence', async () => {
      const live = await seed({ slug: 'vivo' })
      const trashed = await seed({ slug: 'morto' })
      await groups.trash([trashed.id], new Date())

      expect(await groups.activeIdsAmong([live.id, trashed.id])).toEqual(
        new Set([live.id]),
      )
      expect(await groups.slugsOfActive([live.id, trashed.id])).toEqual([
        'vivo',
      ])
      expect(await groups.existsActive(live.id)).toBe(true)
      expect(await groups.existsActive(trashed.id)).toBe(false)
      expect(await groups.existsActive('not-an-id')).toBe(false)
    })

    it('hierarchy of the live groups and the dangling references', async () => {
      const child = await seed()
      const parent = await seed({ encompasses: [child.id] })

      expect((await groups.hierarchyOfActive()).get(parent.id)).toEqual([
        child.id,
      ])

      await groups.delete([child.id])
      await groups.dropDanglingEncompasses([child.id, parent.id])

      expect((await groups.findActiveById(parent.id))?.encompasses).toEqual([])
    })

    it('matching hides MASTER, searches, counts and pages', async () => {
      await groups.provisionSystemGroup(ROLE.MASTER, {
        name: 'Master',
        description: 'tudo',
        permissions: [],
      })
      await seed({ name: 'Beta', slug: 'beta', description: 'Time' })
      await seed({ name: 'alfa', slug: 'alfa' })

      expect(
        (await groups.listMatching({ trashed: false, hideMaster: true })).map(
          (group) => group.slug,
        ),
      ).toEqual(['alfa', 'beta'])
      expect(
        await groups.countMatching({ trashed: false, hideMaster: false }),
      ).toBe(3)
      expect(
        await groups.countMatching({
          trashed: false,
          hideMaster: true,
          search: 'time',
        }),
      ).toBe(1)
      const page = await groups.pageMatching({
        trashed: false,
        hideMaster: true,
        sort: { name: 'desc' },
        skip: 1,
        limit: 1,
      })
      expect(page.map((group) => group.slug)).toEqual(['alfa'])
    })

    it('system groups: provision once, align additively', async () => {
      await groups.provisionSystemGroup(ROLE.MANAGER, {
        name: 'Gerente',
        description: 'antes',
        permissions: ['aaaaaaaaaaaaaaaaaaaaaaaa'],
      })
      await groups.provisionSystemGroup(ROLE.MANAGER, {
        name: 'Gerente',
        description: 'depois',
        permissions: ['bbbbbbbbbbbbbbbbbbbbbbbb'],
      })
      await groups.alignSystemGroup(ROLE.MANAGER, {
        encompasses: [],
        grant: ['cccccccccccccccccccccccc'],
        defaults: ['cccccccccccccccccccccccc'],
      })

      const [grant] = await groups.systemGroupGrants([ROLE.MANAGER])
      expect(grant?.grantedByDefault).toEqual(
        new Set(['aaaaaaaaaaaaaaaaaaaaaaaa', 'cccccccccccccccccccccccc']),
      )
      const [manager] = await groups.listBySlugs([ROLE.MANAGER])
      expect(manager).toMatchObject({ description: 'depois' })
      expect(
        (await groups.findActiveById(manager?._id ?? ''))?.permissions,
      ).toEqual(['aaaaaaaaaaaaaaaaaaaaaaaa', 'cccccccccccccccccccccccc'])
    })

    it('names and items by id include the trash', async () => {
      const group = await seed({ name: 'Vendas', slug: 'vendas' })
      await groups.trash([group.id], new Date())

      expect(await groups.findManyByIds([group.id])).toHaveLength(1)
      expect(
        (await groups.findActiveByReferences(['VENDAS'])).map((g) => g._id),
      ).toEqual([])
    })
  },
)
