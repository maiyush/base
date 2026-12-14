import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { GroupFactory } from '#database/factories/group.factory'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { WorkspaceMemberMemoryRepository } from '#repositories/workspace-member/workspace-member.memory.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import { provide } from '#tests/di-fixtures'
import type { UserWorld } from '#tests/user-fixtures'
import { seedTrashedUser, seedUser, userMocks } from '#tests/user-fixtures'

import AdministratorUserShowUseCase from './show.use-case'

const WORKSPACE = { _id: '0000000000000000000000ee', dataDatabase: 'unit_ws' }
const WORKSPACE_GROUP = GroupFactory.makeGroup({
  _id: 'group-ws',
  name: 'Vendas',
})

function setup(world: UserWorld = {}): {
  readonly users: UserMemoryRepository
  readonly members: WorkspaceMemberMemoryRepository
  readonly useCase: AdministratorUserShowUseCase
} {
  const users = new UserMemoryRepository()
  const members = new WorkspaceMemberMemoryRepository({
    groups: [WORKSPACE_GROUP],
  })
  return {
    users,
    members,
    useCase: configureServiceTest({
      service: AdministratorUserShowUseCase,
      mocks: [
        ...userMocks(users, world),
        provide(WorkspaceMemberRepository, members),
      ],
    }),
  }
}

describe('users > show', () => {
  it('opens a trashed account too, without the hash', async () => {
    const { users, useCase } = setup()
    const user = await seedTrashedUser(users, { name: 'Ana' })

    const result = await useCase.execute({ locale: 'pt-BR', _id: user.id })

    expect(result.isRight()).toBe(true)
    expect(result.value).toMatchObject({ _id: user.id, trashed: true })
    expect(result.value).not.toHaveProperty('password')
  })

  it('answers 404 outside the workspace and for an unknown account', async () => {
    const { users, useCase } = setup({ memberIds: [] })
    const user = await seedUser(users)

    const outside = await useCase.execute({ locale: 'pt-BR', _id: user.id })
    const unknown = await setup().useCase.execute({
      locale: 'pt-BR',
      _id: user.id,
    })

    expect(outside.value).toMatchObject({ status: 404, code: 'USER_NOT_FOUND' })
    expect(unknown.value).toMatchObject({ status: 404, code: 'USER_NOT_FOUND' })
  })

  it('inside a workspace answers the groups of the membership', async () => {
    const { users, members, useCase } = setup()
    const user = await seedUser(users)
    await members.enroll({
      workspace: WORKSPACE._id,
      user: user.id,
      groups: [WORKSPACE_GROUP._id],
    })

    const result = await TenantScope.runWithWorkspaceScope(WORKSPACE, () =>
      useCase.execute({ locale: 'pt-BR', _id: user.id }),
    )

    expect(result.isRight()).toBe(true)
    expect(result.value).toMatchObject({
      groups: [{ _id: WORKSPACE_GROUP._id, name: 'Vendas' }],
    })
  })
})
