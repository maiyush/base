import type { User } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'

import { Permission } from '#domain/permission/permission.entity'
import type { UserGroupCreateInput } from '#domain/user-group/user-group.entity'
import { UserGroup } from '#domain/user-group/user-group.entity'
import type { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'
import { PermissionRepository } from '#repositories/permission/permission.repository'
import { UserRepository } from '#repositories/user/user.repository'
import type { UserGroupMemoryRepository } from '#repositories/user-group/user-group.memory.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import UserGroupService from '#services/user-group/user-group.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'
import { provide } from '#tests/di-fixtures'

/** The instant every user group unit spec runs at. */
export const USER_GROUP_NOW = new Date('2026-10-16T12:00:00Z')

/** The id of the actor every action receives. */
export const ACTOR_ID = 'actor-1'

/** The permission catalog and the groups, both in memory (the spec builds them). */
export type UserGroupStores = {
  readonly catalog: PermissionMemoryRepository
  readonly groups: UserGroupMemoryRepository
}

/** Seeds the catalog with these slugs; the id of each, by slug. */
export async function seedPermissions(
  catalog: PermissionMemoryRepository,
  slugs: ReadonlyArray<string>,
): Promise<Map<string, string>> {
  await catalog.syncCatalog(
    slugs.map((slug) =>
      Permission.define({ slug, name: slug, description: null }),
    ),
  )
  return catalog.activeIdsBySlug()
}

/** A live custom group in the memory repository. */
export async function seedGroup(
  groups: UserGroupMemoryRepository,
  overrides: Partial<UserGroupCreateInput> = {},
): Promise<UserGroup> {
  const created = UserGroup.create(
    {
      id: groups.nextId(),
      name: 'Custom',
      slug: `custom-${groups.nextId()}`,
      description: null,
      permissions: ['p'],
      ...overrides,
    },
    { slugTaken: false, unknownReference: null, encompassedSlugs: [] },
  )
  if (created.isLeft()) throw new Error(created.value.code)
  await groups.create(created.value)
  return created.value
}

/** A trashed custom group in the memory repository. */
export async function seedTrashedGroup(
  groups: UserGroupMemoryRepository,
  overrides: Partial<UserGroupCreateInput> = {},
): Promise<UserGroup> {
  const group = await seedGroup(groups, overrides)
  await groups.trash([group.id], USER_GROUP_NOW)
  return group
}

/** A system group (`ROLE` slug) as the provisioning writes it. */
export async function seedSystemGroup(
  groups: UserGroupMemoryRepository,
  slug: string,
  permissions: ReadonlyArray<string> = [],
): Promise<string> {
  await groups.provisionSystemGroup(slug, {
    name: slug,
    description: slug,
    permissions,
  })
  const id = await groups.findIdBySlug(slug)
  if (!id) throw new Error(`system group ${slug} not provisioned`)
  return id
}

/** What the accounts, the memberships and the authority answer in a spec. */
export type UserGroupWorld = {
  /** Groups some account or membership points to. */
  readonly withMembers?: ReadonlyArray<string>
  /** The actor is MASTER by the group closure. */
  readonly master?: boolean
  /** The capabilities (slugs) the actor holds. */
  readonly capabilities?: ReadonlyArray<string>
  /** The groups of the actor's closure. */
  readonly actorGroupIds?: ReadonlyArray<string>
  /** The capability slugs a set of groups grants through its closure. */
  readonly capabilitiesOfGroups?: (groupIds: string[]) => ReadonlyArray<string>
}

const ACTOR: Pick<User, '_id'> = { _id: ACTOR_ID }

/** The authority of `world`: the decisions the group actions ask it. */
export function authorityFor(world: UserGroupWorld = {}): {
  readonly isMaster: () => Promise<boolean>
  readonly shouldHideMaster: (user: unknown) => Promise<boolean>
  readonly resolveCapabilities: () => Promise<Set<string>>
  readonly resolveUserGroupIds: () => Promise<Set<string>>
  readonly capabilitiesOfGroups: (groupIds: string[]) => Promise<Set<string>>
} {
  return {
    isMaster: async () => world.master ?? false,
    // The listing hides MASTER from whoever is not MASTER.
    shouldHideMaster: async () => !(world.master ?? false),
    resolveCapabilities: async () => new Set(world.capabilities ?? []),
    resolveUserGroupIds: async () => new Set(world.actorGroupIds ?? []),
    capabilitiesOfGroups: async (groupIds) =>
      new Set(world.capabilitiesOfGroups?.(groupIds) ?? []),
  }
}

/**
 * The real `UserGroupService` over the memory repositories, with the accounts,
 * the memberships and the authority answered by `world`.
 */
export function userGroupServiceFor(
  stores: UserGroupStores,
  world: UserGroupWorld = {},
): UserGroupService {
  const withMembers = world.withMembers ?? []
  return configureServiceTest({
    service: UserGroupService,
    mocks: [
      provide(UserRepository, {
        existsInGroup: async (groupId: string) => withMembers.includes(groupId),
        findActiveView: async (id: string) => {
          if (id === ACTOR_ID) return ACTOR
          return null
        },
      }),
      provide(WorkspaceLookupService, {
        groupHasMembers: async () => false,
      }),
      provide(PermissionRepository, stores.catalog),
      provide(UserGroupRepository, stores.groups),
      provide(UserGroupAuthorityService, authorityFor(world)),
    ],
  })
}

/** The account lookup: only the actor exists. */
export function usersFor(): {
  readonly findActiveView: (id: string) => Promise<Pick<User, '_id'> | null>
  readonly existsInGroup: () => Promise<boolean>
} {
  return {
    findActiveView: async (id: string): Promise<Pick<User, '_id'> | null> => {
      if (id === ACTOR_ID) return ACTOR
      return null
    },
    existsInGroup: async (): Promise<boolean> => false,
  }
}
