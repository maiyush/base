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
  userGroupServiceFor,
} from '#tests/user-group-fixtures'

import AdministratorUserGroupPaginateUseCase from './paginate.use-case'

type Payload = Parameters<AdministratorUserGroupPaginateUseCase['execute']>[0]

async function setup(): Promise<AdministratorUserGroupPaginateUseCase> {
  const stores = memoryStores()
  await seedSystemGroup(stores.groups, ROLE.MASTER)
  await seedGroup(stores.groups, {
    name: 'Vendas',
    slug: 'vendas',
    description: 'Time comercial',
  })
  await seedGroup(stores.groups, { name: 'Compras', slug: 'compras' })
  await seedGroup(stores.groups, { name: 'Suporte', slug: 'suporte' })
  return new AdministratorUserGroupPaginateUseCase(
    userGroupServiceFor(stores),
    stores.groups,
    new I18nService(),
  )
}

function payload(overrides: Partial<Payload> = {}): Payload {
  return { page: 1, perPage: 2, actor: actorOf(ACTOR_ID), ...overrides }
}

describe('user-groups > paginated', () => {
  it('pages the visible groups by name, with the total', async () => {
    const useCase = await setup()

    const result = await useCase.execute(payload())
    if (result.isLeft()) throw new Error(result.value.code)

    expect(result.value.data.map((group) => group.slug)).toEqual([
      'compras',
      'suporte',
    ])
    expect(result.value.meta).toMatchObject({ total: 3, page: 1, perPage: 2 })
  })

  it('sorts by the order parameter', async () => {
    const useCase = await setup()

    const result = await useCase.execute(
      payload({ 'order-name': 'desc', perPage: 10 }),
    )
    if (result.isLeft()) throw new Error(result.value.code)

    expect(result.value.data.map((group) => group.slug)).toEqual([
      'vendas',
      'suporte',
      'compras',
    ])
  })

  it('searches name and description', async () => {
    const useCase = await setup()

    const result = await useCase.execute(payload({ search: 'comercial' }))
    if (result.isLeft()) throw new Error(result.value.code)

    expect(result.value.data.map((group) => group.slug)).toEqual(['vendas'])
    expect(result.value.meta.total).toBe(1)
  })
})

/** The catalog and the groups in memory, for this spec. */
function memoryStores(): UserGroupStores {
  const catalog = new PermissionMemoryRepository()
  return { catalog, groups: new UserGroupMemoryRepository(catalog) }
}
