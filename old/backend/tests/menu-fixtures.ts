import { MENU_ITEM_TYPE, PERMISSION_TARGET } from '@lowcodejs/shared'
import type { Extension, PermissionBinding, Table } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'

import type { MenuCreateInput } from '#domain/menu/menu.entity'
import { Menu } from '#domain/menu/menu.entity'
import { ExtensionRepository } from '#repositories/extension/extension.repository'
import type { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import ExtensionStateService from '#services/extension-state/extension-state.service'
import MenuService from '#services/menu/menu.service'
import PermissionService from '#services/permission/permission.service'
import SlugService from '#services/slug/slug.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { provide } from '#tests/di-fixtures'

/** The instant every menu unit spec runs at. */
export const MENU_NOW = new Date('2026-10-16T12:00:00Z')

/** A live item in the memory repository, with the given overrides. */
export async function seedMenu(
  menus: MenuMemoryRepository,
  overrides: Partial<MenuCreateInput> = {},
): Promise<Menu> {
  const created = Menu.create({
    id: menus.nextId(),
    name: 'Item',
    slug: 'item',
    type: MENU_ITEM_TYPE.PAGE,
    owner: 'user-1',
    order: 0,
    visibility: { kind: PERMISSION_TARGET.PUBLIC, group: null },
    ...overrides,
  })
  if (created.isLeft()) throw new Error(created.value.code)
  await menus.create(created.value)
  return created.value
}

/** A trashed item in the memory repository. */
export async function seedTrashedMenu(
  menus: MenuMemoryRepository,
  overrides: Partial<MenuCreateInput> = {},
): Promise<Menu> {
  const menu = await seedMenu(menus, overrides)
  await menus.trashSubtrees([menu.id], MENU_NOW)
  return menu
}

/** What the other aggregates answer to the `MenuService` in a spec. */
export type MenuWorld = {
  readonly tables?: ReadonlyArray<Pick<Table, '_id' | 'slug'>>
  readonly modules?: ReadonlyArray<{
    readonly pkg: string
    readonly extensionId: string
    readonly active: boolean
  }>
  readonly privileged?: boolean
  readonly userGroupIds?: ReadonlyArray<string>
}

/**
 * The real `MenuService`, with the other aggregates answered by `world`. Its
 * collaborators are contracts of other modules: the spec stands them in at
 * the boundary, with the real slug rule.
 */
export function menuServiceFor(world: MenuWorld = {}): MenuService {
  const tables = world.tables ?? []
  const modules = world.modules ?? []
  return configureServiceTest({
    service: MenuService,
    mocks: [
      provide(TableRepository, {
        activeDetail: async (id: string) =>
          tables.find((table) => table._id === id) ?? null,
      }),
      provide(ExtensionRepository, {
        findLiveByKey: async (reference: {
          readonly pkg: string
          readonly extensionId: string
        }): Promise<Pick<Extension, 'pkg' | 'extensionId'> | null> =>
          modules.find(
            (module) =>
              module.pkg === reference.pkg &&
              module.extensionId === reference.extensionId,
          ) ?? null,
      }),
      provide(ExtensionStateService, {
        // The environment state is already folded into `active` here.
        mergeOne: async <T>(extension: T): Promise<T> => extension,
        isActive: (extension: { readonly extensionId: string }) =>
          modules.some(
            (module) =>
              module.extensionId === extension.extensionId && module.active,
          ),
      }),
      provide(
        SlugService,
        configureServiceTest({
          service: SlugService,
          mocks: [provide(DateContract, new DateFake(MENU_NOW))],
        }),
      ),
      provide(UserRepository, {
        findActiveView: async () => null,
      }),
      provide(UserGroupAuthorityService, {
        isPrivileged: async () => world.privileged ?? false,
        resolveUserGroupIds: async () => new Set(world.userGroupIds ?? []),
      }),
      provide(PermissionService, {
        bindingAllows: (
          binding: PermissionBinding | null | undefined,
          context: { readonly groupIds: Set<string> },
        ) => {
          if (!binding) return false
          if (binding.kind === PERMISSION_TARGET.PUBLIC) return true
          if (binding.kind === PERMISSION_TARGET.GROUP)
            return Boolean(binding.group && context.groupIds.has(binding.group))
          return false
        },
      }),
    ],
  })
}
