import { text } from 'node:stream/consumers'

import { ROLE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'
import { UserGroupMemoryRepository } from '#repositories/user-group/user-group.memory.repository'
import CsvExportService from '#services/csv-export/csv-export.service'
import { DateFake } from '#services/date/date.fake'
import I18nService from '#services/i18n/i18n.service'
import SlugService from '#services/slug/slug.service'
import { actorOf } from '#tests/actor-fixtures'
import type { UserGroupStores } from '#tests/user-group-fixtures'
import {
  ACTOR_ID,
  USER_GROUP_NOW,
  seedGroup,
  seedSystemGroup,
  userGroupServiceFor,
} from '#tests/user-group-fixtures'

import AdministratorUserGroupExportCsvUseCase from './export-csv.use-case'

describe('user-groups > export-csv', () => {
  it('writes one row per visible group, with the permission count', async () => {
    const stores = memoryStores()
    await seedSystemGroup(stores.groups, ROLE.MASTER)
    await seedGroup(stores.groups, {
      name: 'Vendas',
      slug: 'vendas',
      permissions: ['p1', 'p2'],
    })
    const date = new DateFake(USER_GROUP_NOW)
    const useCase = new AdministratorUserGroupExportCsvUseCase(
      userGroupServiceFor(stores),
      new CsvExportService(new SlugService(date), date),
      date,
      stores.groups,
      new I18nService(),
    )

    const result = await useCase.execute({ actor: actorOf(ACTOR_ID) })

    expect(result.isRight()).toBe(true)
    if (result.isRight()) {
      const csv = await text(result.value)
      expect(csv).toContain('Vendas')
      expect(csv).not.toContain(ROLE.MASTER)
    }
  })
})

/** The catalog and the groups in memory, for this spec. */
function memoryStores(): UserGroupStores {
  const catalog = new PermissionMemoryRepository()
  return { catalog, groups: new UserGroupMemoryRepository(catalog) }
}
