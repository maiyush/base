import { ROLE } from '@lowcodejs/shared'
import type { Merge } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'
import { PermissionRepository } from '#repositories/permission/permission.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { UserGroupMemoryRepository } from '#repositories/user-group/user-group.memory.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import { DateFake } from '#services/date/date.fake'
import SlugService from '#services/slug/slug.service'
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
  USER_GROUP_NOW,
  authorityFor,
  seedGroup,
  seedPermissions,
  seedSystemGroup,
  seedTrashedGroup,
  userGroupServiceFor,
  usersFor,
} from '#tests/user-group-fixtures'

import AdministratorUserGroupCreateUseCase from './create.use-case'

type Body = Parameters<AdministratorUserGroupCreateUseCase['execute']>[0]

async function setup(world: UserGroupWorld = { master: true }): Promise<
  Merge<
    UserGroupStores,
    {
      readonly useCase: AdministratorUserGroupCreateUseCase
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
      service: AdministratorUserGroupCreateUseCase,
      mocks: [
        provide(SlugService, new SlugService(new DateFake(USER_GROUP_NOW))),
        provide(UserGroupService, userGroupServiceFor(stores, world)),
        provide(UserGroupAuthorityService, authorityFor(world)),
        provide(PermissionRepository, stores.catalog),
        provide(UserGroupRepository, stores.groups),
        provide(UserRepository, usersFor()),
      ],
    }),
  }
}

function body(overrides: Partial<Body> = {}): Body {
  return {
    name: 'Vendas',
    description: 'Time comercial',
    permissions: [],
    actor: actorOf(ACTOR_ID),
    ...overrides,
  }
}

describe('user-groups > create', () => {
  it('creates the group with the slug of the name and answers it loaded', async () => {
    const { groups, permission, useCase } = await setup()

    const result = await useCase.execute(
      body({ permissions: [permission('VIEW_TABLE')] }),
    )

    expect(result.value).toMatchObject({
      name: 'Vendas',
      slug: 'vendas',
      description: 'Time comercial',
      permissions: [{ slug: 'VIEW_TABLE' }],
      encompasses: [],
      trashed: false,
    })
    expect(await groups.slugInUse('vendas')).toBe(true)
  })

  it('answers 403 for the name of a system group', async () => {
    const { groups, permission, useCase } = await setup()

    const result = await useCase.execute(
      body({ name: 'Master', permissions: [permission('VIEW_TABLE')] }),
    )

    expect(result.value).toMatchObject({
      status: 403,
      code: 'SYSTEM_GROUP_PROTECTED',
    })
    expect(await groups.slugInUse('master')).toBe(false)
  })

  it('answers 409 when a trashed group holds the slug', async () => {
    const { groups, permission, useCase } = await setup()
    await seedTrashedGroup(groups, { slug: 'vendas' })

    const result = await useCase.execute(
      body({ permissions: [permission('VIEW_TABLE')] }),
    )

    expect(result.value).toMatchObject({ status: 409, code: 'GROUP_EXISTS' })
  })

  it('answers 400 for a missing permission', async () => {
    const { groups, useCase } = await setup()

    const result = await useCase.execute(
      body({ permissions: ['aaaaaaaaaaaaaaaaaaaaaaaa'] }),
    )

    expect(result.value).toMatchObject({
      status: 400,
      code: 'USER_GROUP_REFERENCE_NOT_FOUND',
      errors: { permissions: 'Permissão ou grupo inexistente' },
    })
    expect(await groups.slugInUse('vendas')).toBe(false)
  })

  it('answers 422 when it encompasses a system group', async () => {
    const { groups, permission, useCase } = await setup()
    const administrator = await seedSystemGroup(groups, ROLE.ADMINISTRATOR)

    const result = await useCase.execute(
      body({
        permissions: [permission('VIEW_TABLE')],
        encompasses: [administrator],
      }),
    )

    expect(result.value).toMatchObject({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Um grupo não pode englobar o grupo de sistema "Administrador"',
    })
  })

  it('answers 403 when the actor grants what they do not hold', async () => {
    const { groups, permission, useCase } = await setup({
      capabilities: ['VIEW_TABLE'],
    })

    const result = await useCase.execute(
      body({ permissions: [permission('MANAGE_USERS')] }),
    )

    expect(result.value).toMatchObject({
      status: 403,
      code: 'CANNOT_GRANT_UNHELD_PERMISSION',
    })
    expect(await groups.slugInUse('vendas')).toBe(false)
  })

  it('counts what the encompassed groups grant as granted', async () => {
    const { groups, permission, useCase } = await setup({
      capabilities: ['VIEW_TABLE'],
      capabilitiesOfGroups: () => ['MANAGE_USERS'],
    })
    const custom = await seedGroup(groups)

    const result = await useCase.execute(
      body({
        permissions: [permission('VIEW_TABLE')],
        encompasses: [custom.id],
      }),
    )

    expect(result.value).toMatchObject({
      status: 403,
      code: 'CANNOT_GRANT_UNHELD_PERMISSION',
    })
  })
})

/** The catalog and the groups in memory, for this spec. */
function memoryStores(): UserGroupStores {
  const catalog = new PermissionMemoryRepository()
  return { catalog, groups: new UserGroupMemoryRepository(catalog) }
}
