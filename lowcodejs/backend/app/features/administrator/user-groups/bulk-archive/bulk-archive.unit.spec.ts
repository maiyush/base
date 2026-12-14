import { ROLE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'
import { UserGroupMemoryRepository } from '#repositories/user-group/user-group.memory.repository'
import { DateFake } from '#services/date/date.fake'
import I18nService from '#services/i18n/i18n.service'
import type { UserGroupStores } from '#tests/user-group-fixtures'
import {
  USER_GROUP_NOW,
  seedGroup,
  seedSystemGroup,
  userGroupServiceFor,
} from '#tests/user-group-fixtures'

import AdministratorUserGroupBulkArchiveUseCase from './bulk-archive.use-case'

describe('user-groups > bulk-trash', () => {
  it('trashes the removable groups and skips system and occupied ones', async () => {
    const stores = memoryStores()
    const { groups } = stores
    const free = await seedGroup(groups)
    const occupied = await seedGroup(groups)
    const system = await seedSystemGroup(groups, ROLE.REGISTERED)
    const useCase = new AdministratorUserGroupBulkArchiveUseCase(
      groups,
      userGroupServiceFor(stores, { withMembers: [occupied.id] }),
      new DateFake(USER_GROUP_NOW),
      new I18nService(),
    )

    const result = await useCase.execute({
      locale: 'pt-BR',
      ids: [free.id, occupied.id, system],
    })

    expect(result.value).toEqual({ modified: 1 })
    expect(await groups.detail(free.id)).toMatchObject({
      trashed: true,
      trashedAt: USER_GROUP_NOW,
    })
    expect(await groups.findActiveById(occupied.id)).not.toBeNull()
    expect(await groups.findActiveById(system)).not.toBeNull()
  })
})

/** The catalog and the groups in memory, for this spec. */
function memoryStores(): UserGroupStores {
  const catalog = new PermissionMemoryRepository()
  return { catalog, groups: new UserGroupMemoryRepository(catalog) }
}
