import { ROLE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'
import { UserGroupMemoryRepository } from '#repositories/user-group/user-group.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { actorOf } from '#tests/actor-fixtures'
import type { UserGroupStores } from '#tests/user-group-fixtures'
import {
  ACTOR_ID,
  seedGroup,
  seedSystemGroup,
  seedTrashedGroup,
  userGroupServiceFor,
} from '#tests/user-group-fixtures'

import AdministratorUserGroupListUseCase from './list.use-case'

async function listAs(master: boolean): Promise<string[]> {
  const stores = memoryStores()
  await seedSystemGroup(stores.groups, ROLE.MASTER)
  await seedGroup(stores.groups, { name: 'Vendas', slug: 'vendas' })
  await seedGroup(stores.groups, { name: 'compras', slug: 'compras' })
  await seedTrashedGroup(stores.groups, { name: 'Antigo', slug: 'antigo' })
  const useCase = new AdministratorUserGroupListUseCase(
    userGroupServiceFor(stores, { master }),
    stores.groups,
    new I18nService(),
  )

  const result = await useCase.execute({ actor: actorOf(ACTOR_ID) })
  if (result.isLeft()) throw new Error(result.value.code)
  return result.value.map((group) => group.slug)
}

describe('user-groups > list', () => {
  it('lists the live groups by name, without MASTER for a non-MASTER', async () => {
    expect(await listAs(false)).toEqual(['compras', 'vendas'])
  })

  it('shows MASTER to a MASTER', async () => {
    expect(await listAs(true)).toEqual(['compras', ROLE.MASTER, 'vendas'])
  })
})

/** The catalog and the groups in memory, for this spec. */
function memoryStores(): UserGroupStores {
  const catalog = new PermissionMemoryRepository()
  return { catalog, groups: new UserGroupMemoryRepository(catalog) }
}
