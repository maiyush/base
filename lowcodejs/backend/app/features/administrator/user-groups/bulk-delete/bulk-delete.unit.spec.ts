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

import AdministratorUserGroupBulkDeleteUseCase from './bulk-delete.use-case'

describe('user-groups > bulk-delete', () => {
  it('deletes the removable trashed groups and clears the references', async () => {
    const stores = memoryStores()
    const { groups } = stores
    const gone = await seedTrashedGroup(groups)
    const occupied = await seedTrashedGroup(groups)
    const live = await seedGroup(groups, {
      encompasses: [gone.id, occupied.id],
    })
    const useCase = new AdministratorUserGroupBulkDeleteUseCase(
      groups,
      userGroupServiceFor(stores, { withMembers: [occupied.id] }),
      new I18nService(),
    )

    const result = await useCase.execute({
      locale: 'pt-BR',
      ids: [gone.id, occupied.id, live.id],
    })

    expect(result.value).toEqual({ deleted: 1 })
    expect(await groups.detail(gone.id)).toBeNull()
    expect(await groups.detail(occupied.id)).not.toBeNull()
    expect((await groups.findActiveById(live.id))?.encompasses).toEqual([
      occupied.id,
    ])
  })
})

/** The catalog and the groups in memory, for this spec. */
function memoryStores(): UserGroupStores {
  const catalog = new PermissionMemoryRepository()
  return { catalog, groups: new UserGroupMemoryRepository(catalog) }
}
