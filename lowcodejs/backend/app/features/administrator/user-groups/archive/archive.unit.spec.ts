import { ROLE } from '@lowcodejs/shared'
import type { Merge } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'
import { UserGroupMemoryRepository } from '#repositories/user-group/user-group.memory.repository'
import { DateFake } from '#services/date/date.fake'
import I18nService from '#services/i18n/i18n.service'
import type {
  UserGroupStores,
  UserGroupWorld,
} from '#tests/user-group-fixtures'
import {
  USER_GROUP_NOW,
  seedGroup,
  seedSystemGroup,
  userGroupServiceFor,
} from '#tests/user-group-fixtures'

import AdministratorUserGroupArchiveUseCase from './archive.use-case'

function setup(world: UserGroupWorld = {}): Merge<
  UserGroupStores,
  {
    readonly useCase: AdministratorUserGroupArchiveUseCase
  }
> {
  const stores = memoryStores()
  return {
    ...stores,
    useCase: new AdministratorUserGroupArchiveUseCase(
      stores.groups,
      userGroupServiceFor(stores, world),
      new DateFake(USER_GROUP_NOW),
      new I18nService(),
    ),
  }
}

describe('user-groups > send-to-trash', () => {
  it('sends a custom group without members to the trash, now', async () => {
    const { groups, useCase } = setup()
    const group = await seedGroup(groups)

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: group.id })).isRight(),
    ).toBe(true)
    expect(await groups.detail(group.id)).toMatchObject({
      trashed: true,
      trashedAt: USER_GROUP_NOW,
    })
  })

  it('answers 409 for a group already in the trash', async () => {
    const { groups, useCase } = setup()
    const group = await seedGroup(groups)
    await groups.trash([group.id], USER_GROUP_NOW)

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: group.id })).value,
    ).toMatchObject({
      status: 409,
      code: 'USER_GROUP_ALREADY_ARCHIVED',
    })
  })

  it('answers 404 for a group that does not exist', async () => {
    const { useCase } = setup()

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: 'nao-existe' })).value,
    ).toMatchObject({
      status: 404,
      code: 'USER_GROUP_NOT_FOUND',
    })
  })

  it('answers 403 for a system group', async () => {
    const { groups, useCase } = setup()
    const id = await seedSystemGroup(groups, ROLE.REGISTERED)

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: id })).value,
    ).toMatchObject({
      status: 403,
      code: 'SYSTEM_GROUP_PROTECTED',
    })
    expect(await groups.findActiveById(id)).not.toBeNull()
  })

  it('answers 409 while the group has members', async () => {
    const stores = memoryStores()
    const group = await seedGroup(stores.groups)
    const useCase = new AdministratorUserGroupArchiveUseCase(
      stores.groups,
      userGroupServiceFor(stores, { withMembers: [group.id] }),
      new DateFake(USER_GROUP_NOW),
      new I18nService(),
    )

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: group.id })).value,
    ).toMatchObject({
      status: 409,
      code: 'GROUP_HAS_USERS',
    })
    expect(await stores.groups.findActiveById(group.id)).not.toBeNull()
  })
})

/** The catalog and the groups in memory, for this spec. */
function memoryStores(): UserGroupStores {
  const catalog = new PermissionMemoryRepository()
  return { catalog, groups: new UserGroupMemoryRepository(catalog) }
}
