import { ROLE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'
import { UserGroupMemoryRepository } from '#repositories/user-group/user-group.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import type { UserGroupStores } from '#tests/user-group-fixtures'
import {
  USER_GROUP_NOW,
  seedGroup,
  seedSystemGroup,
  seedTrashedGroup,
} from '#tests/user-group-fixtures'

import AdministratorUserGroupUnarchiveUseCase from './unarchive.use-case'

describe('user-groups > remove-from-trash', () => {
  it('brings a trashed group back', async () => {
    const { groups } = memoryStores()
    const useCase = new AdministratorUserGroupUnarchiveUseCase(
      groups,
      new I18nService(),
    )
    const group = await seedTrashedGroup(groups)

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: group.id })).isRight(),
    ).toBe(true)
    expect(await groups.detail(group.id)).toMatchObject({
      trashed: false,
      trashedAt: null,
    })
  })

  it('answers 409 for a live group', async () => {
    const { groups } = memoryStores()
    const useCase = new AdministratorUserGroupUnarchiveUseCase(
      groups,
      new I18nService(),
    )
    const group = await seedGroup(groups)

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: group.id })).value,
    ).toMatchObject({
      status: 409,
      code: 'USER_GROUP_NOT_ARCHIVED',
    })
  })

  it('answers 404 for a group that does not exist', async () => {
    const { groups } = memoryStores()
    const useCase = new AdministratorUserGroupUnarchiveUseCase(
      groups,
      new I18nService(),
    )

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: 'nao-existe' })).value,
    ).toMatchObject({
      status: 404,
      code: 'USER_GROUP_NOT_FOUND',
    })
  })

  it('answers 403 for a system group in the trash', async () => {
    const { groups } = memoryStores()
    const useCase = new AdministratorUserGroupUnarchiveUseCase(
      groups,
      new I18nService(),
    )
    const id = await seedSystemGroup(groups, ROLE.MANAGER)
    await groups.trash([id], USER_GROUP_NOW)

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: id })).value,
    ).toMatchObject({
      status: 403,
      code: 'SYSTEM_GROUP_PROTECTED',
      message: 'Grupos do sistema não podem ser editados',
    })
    expect(await groups.findTrashedById(id)).not.toBeNull()
  })
})

/** The catalog and the groups in memory, for this spec. */
function memoryStores(): UserGroupStores {
  const catalog = new PermissionMemoryRepository()
  return { catalog, groups: new UserGroupMemoryRepository(catalog) }
}
