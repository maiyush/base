import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'
import { UserGroupMemoryRepository } from '#repositories/user-group/user-group.memory.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import { provide } from '#tests/di-fixtures'
import { seedGroup, seedTrashedGroup } from '#tests/user-group-fixtures'

import AdministratorWorkspaceGroupListUseCase from './list.use-case'

const ACME = { _id: 'ws-acme', dataDatabase: 'acme' }
const OTHER = { _id: 'ws-other', dataDatabase: 'other' }

function setup(
  groups: UserGroupRepository = new UserGroupMemoryRepository(
    new PermissionMemoryRepository(),
  ),
): AdministratorWorkspaceGroupListUseCase {
  return configureServiceTest({
    service: AdministratorWorkspaceGroupListUseCase,
    mocks: [provide(UserGroupRepository, groups)],
  })
}

describe('groups > list', () => {
  it('lists only the live groups of the asked workspace, by name', async () => {
    const groups = new UserGroupMemoryRepository(
      new PermissionMemoryRepository(),
    )
    await TenantScope.runWithWorkspaceScope(ACME, async () => {
      await seedGroup(groups, { name: 'Vendas' })
      await seedGroup(groups, { name: 'Compras' })
      await seedTrashedGroup(groups, { name: 'Antigo' })
    })
    await TenantScope.runWithWorkspaceScope(OTHER, () =>
      seedGroup(groups, { name: 'Alheio' }),
    )

    const result = await setup(groups).execute({
      locale: 'pt-BR',
      workspaceId: ACME._id,
    })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.data.map((group) => group.name)).toEqual([
      'Compras',
      'Vendas',
    ])
  })

  it('answers 500 with its code when the store fails', async () => {
    const broken = new UserGroupMemoryRepository(
      new PermissionMemoryRepository(),
    )
    broken.listActiveInWorkspace = (): Promise<never> =>
      Promise.reject(new Error('down'))

    const result = await setup(broken).execute({
      locale: 'pt-BR',
      workspaceId: ACME._id,
    })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'ADMINISTRATOR_WORKSPACE_GROUP_LIST_ERROR',
    })
  })
})
