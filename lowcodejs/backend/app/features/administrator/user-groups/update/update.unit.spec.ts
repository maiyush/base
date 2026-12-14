import { ROLE } from '@lowcodejs/shared'
import type { Merge } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'
import { PermissionRepository } from '#repositories/permission/permission.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { UserGroupMemoryRepository } from '#repositories/user-group/user-group.memory.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import UserGroupService from '#services/user-group/user-group.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import type {
  UserGroupStores,
  UserGroupWorld,
} from '#tests/user-group-fixtures'
import {
  ACTOR_ID,
  authorityFor,
  seedGroup,
  seedPermissions,
  seedSystemGroup,
  userGroupServiceFor,
  usersFor,
} from '#tests/user-group-fixtures'

import AdministratorUserGroupUpdateUseCase from './update.use-case'

type Body = Parameters<AdministratorUserGroupUpdateUseCase['execute']>[0]

async function setup(world: UserGroupWorld = { master: true }): Promise<
  Merge<
    UserGroupStores,
    {
      readonly useCase: AdministratorUserGroupUpdateUseCase
      readonly permission: (slug: string) => string
    }
  >
> {
  const stores = memoryStores()
  const ids = await seedPermissions(stores.catalog, [
    'VIEW_TABLE',
    'MANAGE_USERS',
  ])
  return {
    ...stores,
    permission: (slug) => ids.get(slug) ?? '',
    useCase: configureServiceTest({
      service: AdministratorUserGroupUpdateUseCase,
      mocks: [
        provide(UserGroupService, userGroupServiceFor(stores, world)),
        provide(UserGroupAuthorityService, authorityFor(world)),
        provide(PermissionRepository, stores.catalog),
        provide(UserGroupRepository, stores.groups),
        provide(UserRepository, usersFor()),
      ],
    }),
  }
}

function body(_id: string, overrides: Partial<Body> = {}): Body {
  return { _id, actor: actorOf(ACTOR_ID), ...overrides }
}

describe('user-groups > update', () => {
  it('replaces the fields that come and answers the group loaded', async () => {
    const { groups, permission, useCase } = await setup()
    const group = await seedGroup(groups, {
      name: 'Vendas',
      description: 'antes',
      permissions: [permission('VIEW_TABLE')],
    })

    const result = await useCase.execute(
      body(group.id, {
        name: 'Comercial',
        permissions: [permission('MANAGE_USERS')],
      }),
    )

    expect(result.value).toMatchObject({
      name: 'Comercial',
      slug: group.slug,
      description: 'antes',
      permissions: [{ slug: 'MANAGE_USERS' }],
    })
    expect((await groups.findActiveById(group.id))?.permissions).toEqual([
      permission('MANAGE_USERS'),
    ])
  })

  it('answers 404 for a missing group', async () => {
    const { useCase } = await setup()

    expect((await useCase.execute(body('missing'))).value).toMatchObject({
      status: 404,
      code: 'USER_GROUP_NOT_FOUND',
    })
  })

  it('answers 403 for a system group', async () => {
    const { groups, useCase } = await setup()
    const id = await seedSystemGroup(groups, ROLE.MANAGER)

    expect(
      (await useCase.execute(body(id, { name: 'Outro' }))).value,
    ).toMatchObject({
      status: 403,
      code: 'SYSTEM_GROUP_PROTECTED',
      message: 'Grupos do sistema não podem ser editados',
    })
  })

  it('answers 403 when the actor belongs to the group', async () => {
    const stores = await setup()
    const group = await seedGroup(stores.groups)
    const { useCase } = await setupWith(stores, { actorGroupIds: [group.id] })

    expect(
      (await useCase.execute(body(group.id, { name: 'Outro' }))).value,
    ).toMatchObject({ status: 403, code: 'CANNOT_EDIT_OWN_GROUP' })
  })

  it('answers 403 when the edit adds a permission the actor lacks', async () => {
    const stores = await setup()
    const group = await seedGroup(stores.groups, {
      permissions: [stores.permission('VIEW_TABLE')],
    })
    const { useCase } = await setupWith(stores, {
      capabilities: ['VIEW_TABLE'],
    })

    const result = await useCase.execute(
      body(group.id, {
        permissions: [
          stores.permission('VIEW_TABLE'),
          stores.permission('MANAGE_USERS'),
        ],
      }),
    )

    expect(result.value).toMatchObject({
      status: 403,
      code: 'CANNOT_GRANT_UNHELD_PERMISSION',
    })
  })

  it('answers 403 when the edit encompasses a group whose closure the actor lacks', async () => {
    const stores = await setup()
    const group = await seedGroup(stores.groups)
    const strong = await seedGroup(stores.groups, {
      permissions: [stores.permission('MANAGE_USERS')],
    })
    const { useCase } = await setupWith(stores, {
      capabilities: ['VIEW_TABLE'],
      capabilitiesOfGroups: (ids) => {
        if (ids.includes(strong.id)) return ['MANAGE_USERS']
        return []
      },
    })

    const result = await useCase.execute(
      body(group.id, { encompasses: [strong.id] }),
    )

    expect(result.value).toMatchObject({
      status: 403,
      code: 'CANNOT_GRANT_UNHELD_PERMISSION',
    })
    expect((await stores.groups.findActiveById(group.id))?.encompasses).toEqual(
      [],
    )
  })

  it('answers 422 for an empty permission list', async () => {
    const { groups, useCase } = await setup()
    const group = await seedGroup(groups)

    expect(
      (await useCase.execute(body(group.id, { permissions: [] }))).value,
    ).toMatchObject({ status: 422, code: 'INVALID_PARAMETERS' })
  })

  it('answers 422 when it encompasses a system group', async () => {
    const { groups, useCase } = await setup()
    const group = await seedGroup(groups)
    const master = await seedSystemGroup(groups, ROLE.MASTER)

    expect(
      (await useCase.execute(body(group.id, { encompasses: [master] }))).value,
    ).toMatchObject({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Um grupo não pode englobar o grupo de sistema "Master"',
    })
  })

  it('answers 400 when the group encompasses itself', async () => {
    const { groups, useCase } = await setup()
    const group = await seedGroup(groups)

    expect(
      (await useCase.execute(body(group.id, { encompasses: [group.id] })))
        .value,
    ).toMatchObject({ status: 400, code: 'GROUP_SELF_REFERENCE' })
  })

  it('answers 400 when the new edge closes a cycle', async () => {
    const { groups, useCase } = await setup()
    const group = await seedGroup(groups)
    const child = await seedGroup(groups, { encompasses: [group.id] })

    const result = await useCase.execute(
      body(group.id, { encompasses: [child.id] }),
    )

    expect(result.value).toMatchObject({
      status: 400,
      code: 'GROUP_CYCLE_DETECTED',
    })
    expect((await groups.findActiveById(group.id))?.encompasses).toEqual([])
  })
})

/** The same stores, read by an actor of another `world`. */
async function setupWith(
  stores: UserGroupStores,
  world: UserGroupWorld,
): Promise<{ readonly useCase: AdministratorUserGroupUpdateUseCase }> {
  return {
    useCase: configureServiceTest({
      service: AdministratorUserGroupUpdateUseCase,
      mocks: [
        provide(UserGroupService, userGroupServiceFor(stores, world)),
        provide(UserGroupAuthorityService, authorityFor(world)),
        provide(PermissionRepository, stores.catalog),
        provide(UserGroupRepository, stores.groups),
        provide(UserRepository, usersFor()),
      ],
    }),
  }
}

/** The catalog and the groups in memory, for this spec. */
function memoryStores(): UserGroupStores {
  const catalog = new PermissionMemoryRepository()
  return { catalog, groups: new UserGroupMemoryRepository(catalog) }
}
