import { ROLE } from '@lowcodejs/shared'
import type { Merge } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'
import { UserGroupMemoryRepository } from '#repositories/user-group/user-group.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import type {
  UserGroupStores,
  UserGroupWorld,
} from '#tests/user-group-fixtures'
import {
  USER_GROUP_NOW,
  seedGroup,
  seedSystemGroup,
  seedTrashedGroup,
  userGroupServiceFor,
} from '#tests/user-group-fixtures'

import AdministratorUserGroupDeleteUseCase from './delete.use-case'

function setup(world: UserGroupWorld = {}): Merge<
  UserGroupStores,
  {
    readonly useCase: AdministratorUserGroupDeleteUseCase
  }
> {
  const stores = memoryStores()
  return {
    ...stores,
    useCase: new AdministratorUserGroupDeleteUseCase(
      stores.groups,
      userGroupServiceFor(stores, world),
      new I18nService(),
    ),
  }
}

describe('user-groups > delete', () => {
  it('deletes a trashed group and drops it from every encompasses', async () => {
    const { groups, useCase } = setup()
    const gone = await seedTrashedGroup(groups)
    const parent = await seedGroup(groups, { encompasses: [gone.id] })

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: gone.id })).isRight(),
    ).toBe(true)
    expect(await groups.detail(gone.id)).toBeNull()
    expect((await groups.findActiveById(parent.id))?.encompasses).toEqual([])
  })

  it('answers 409 for a live group, without deleting it', async () => {
    const { groups, useCase } = setup()
    const group = await seedGroup(groups)

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: group.id })).value,
    ).toMatchObject({
      status: 409,
      code: 'USER_GROUP_NOT_ARCHIVED',
    })
    expect(await groups.detail(group.id)).not.toBeNull()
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
    const id = await seedSystemGroup(groups, ROLE.MANAGER)
    await groups.trash([id], USER_GROUP_NOW)

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: id })).value,
    ).toMatchObject({
      status: 403,
      code: 'SYSTEM_GROUP_PROTECTED',
      message: 'Grupos do sistema não podem ser excluídos',
    })
    expect(await groups.detail(id)).not.toBeNull()
  })

  it('answers 409 while the group has members', async () => {
    const stores = memoryStores()
    const group = await seedTrashedGroup(stores.groups)
    const useCase = new AdministratorUserGroupDeleteUseCase(
      stores.groups,
      userGroupServiceFor(stores, { withMembers: [group.id] }),
      new I18nService(),
    )

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: group.id })).value,
    ).toMatchObject({
      status: 409,
      code: 'GROUP_HAS_USERS',
    })
    expect(await stores.groups.detail(group.id)).not.toBeNull()
  })
})

/** The catalog and the groups in memory, for this spec. */
function memoryStores(): UserGroupStores {
  const catalog = new PermissionMemoryRepository()
  return { catalog, groups: new UserGroupMemoryRepository(catalog) }
}
