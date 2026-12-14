import { describe, expect, it } from 'vitest'

import { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'
import { UserGroupMemoryRepository } from '#repositories/user-group/user-group.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import type { UserGroupStores } from '#tests/user-group-fixtures'
import { seedGroup, seedTrashedGroup } from '#tests/user-group-fixtures'

import AdministratorUserGroupBulkUnarchiveUseCase from './bulk-unarchive.use-case'

describe('user-groups > bulk-restore', () => {
  it('restores the trashed groups whose slug no live group holds', async () => {
    const { groups } = memoryStores()
    const useCase = new AdministratorUserGroupBulkUnarchiveUseCase(
      groups,
      new I18nService(),
    )
    const back = await seedTrashedGroup(groups, { slug: 'livre' })
    const clash = await seedTrashedGroup(groups, { slug: 'ocupado' })
    await seedGroup(groups, { slug: 'ocupado' })

    const result = await useCase.execute({
      locale: 'pt-BR',
      ids: [back.id, clash.id],
    })

    expect(result.value).toEqual({ modified: 1 })
    expect(await groups.findActiveById(back.id)).not.toBeNull()
    expect(await groups.findTrashedById(clash.id)).not.toBeNull()
  })
})

/** The catalog and the groups in memory, for this spec. */
function memoryStores(): UserGroupStores {
  const catalog = new PermissionMemoryRepository()
  return { catalog, groups: new UserGroupMemoryRepository(catalog) }
}
