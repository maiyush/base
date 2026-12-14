import { describe, expect, it } from 'vitest'

import { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'
import { UserGroupMemoryRepository } from '#repositories/user-group/user-group.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import type { UserGroupStores } from '#tests/user-group-fixtures'
import {
  seedGroup,
  seedTrashedGroup,
  userGroupServiceFor,
} from '#tests/user-group-fixtures'

import AdministratorUserGroupPurgeUseCase from './purge.use-case'

describe('user-groups > empty-trash', () => {
  it('deletes the removable trashed groups and clears the references', async () => {
    const stores = memoryStores()
    const { groups } = stores
    const gone = await seedTrashedGroup(groups)
    const occupied = await seedTrashedGroup(groups)
    const live = await seedGroup(groups, { encompasses: [gone.id] })
    const useCase = new AdministratorUserGroupPurgeUseCase(
      groups,
      userGroupServiceFor(stores, { withMembers: [occupied.id] }),
      new I18nService(),
    )

    expect((await useCase.execute({ locale: 'pt-BR' })).value).toEqual({
      deleted: 1,
    })
    expect(await groups.detail(gone.id)).toBeNull()
    expect(await groups.findTrashedById(occupied.id)).not.toBeNull()
    expect((await groups.findActiveById(live.id))?.encompasses).toEqual([])
  })

  it('deletes nothing from an empty trash', async () => {
    const stores = memoryStores()
    await seedGroup(stores.groups)
    const useCase = new AdministratorUserGroupPurgeUseCase(
      stores.groups,
      userGroupServiceFor(stores),
      new I18nService(),
    )

    expect((await useCase.execute({ locale: 'pt-BR' })).value).toEqual({
      deleted: 0,
    })
  })
})

/** The catalog and the groups in memory, for this spec. */
function memoryStores(): UserGroupStores {
  const catalog = new PermissionMemoryRepository()
  return { catalog, groups: new UserGroupMemoryRepository(catalog) }
}
