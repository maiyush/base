import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { WorkspaceMemberMemoryRepository } from '#repositories/workspace-member/workspace-member.memory.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import type { UserWorld } from '#tests/user-fixtures'
import {
  seedTrashedUser,
  seedUser,
  USER_ACTOR_ID,
  userMocks,
} from '#tests/user-fixtures'

import AdministratorUserDeleteUseCase from './delete.use-case'

function setup(
  world: UserWorld = {},
  members: WorkspaceMemberRepository = new WorkspaceMemberMemoryRepository(),
): {
  readonly users: UserMemoryRepository
  readonly members: WorkspaceMemberRepository
  readonly useCase: AdministratorUserDeleteUseCase
} {
  const users = new UserMemoryRepository()
  return {
    users,
    members,
    useCase: configureServiceTest({
      service: AdministratorUserDeleteUseCase,
      mocks: [
        provide(UnitOfWork, new MemoryUnitOfWork()),
        ...userMocks(users, world),
        provide(WorkspaceMemberRepository, members),
      ],
    }),
  }
}

describe('users > delete', () => {
  it('deletes the account from the trash with its memberships', async () => {
    const { users, members, useCase } = setup()
    const user = await seedTrashedUser(users)
    await members.enroll({ workspace: 'ws-1', user: user.id, groups: [] })

    const result = await useCase.execute({
      _id: user.id,
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.isRight()).toBe(true)
    expect(await users.detail(user.id)).toBeNull()
    expect(await members.findOf('ws-1', user.id)).toBeNull()
  })

  it('refuses the own account', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({
      _id: USER_ACTOR_ID,
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'CANNOT_DELETE_SELF',
    })
  })

  it('answers 409 for a live account: only the trash is deleted', async () => {
    const { users, useCase } = setup()
    const user = await seedUser(users)

    const result = await useCase.execute({
      _id: user.id,
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'USER_NOT_ARCHIVED',
    })
    expect(await users.findActiveById(user.id)).not.toBeNull()
  })

  it('answers 404 for an account that does not exist', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({
      _id: 'nao-existe',
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.value).toMatchObject({ status: 404, code: 'USER_NOT_FOUND' })
  })

  it('refuses the owner of a live table', async () => {
    const users = new UserMemoryRepository()
    const user = await seedTrashedUser(users)
    const useCase = configureServiceTest({
      service: AdministratorUserDeleteUseCase,
      mocks: [
        provide(UnitOfWork, new MemoryUnitOfWork()),
        ...userMocks(users, { tableOwners: [user.id] }),
        provide(
          WorkspaceMemberRepository,
          new WorkspaceMemberMemoryRepository(),
        ),
      ],
    })

    const result = await useCase.execute({
      _id: user.id,
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.value).toMatchObject({ status: 409, code: 'OWNER_OF_TABLES' })
    expect(await users.findTrashedById(user.id)).not.toBeNull()
  })

  // Root last: the account, which the retry looks for, is the last to go.
  it('keeps the account when the memberships do not go, and the retry finishes', async () => {
    const failing = new (class extends WorkspaceMemberMemoryRepository {
      private failed = false

      override async deleteOfUsers(
        userIds: ReadonlyArray<string>,
      ): Promise<void> {
        if (this.failed) return super.deleteOfUsers(userIds)
        this.failed = true
        throw new Error('membership write failed')
      }
    })()
    const { users, members, useCase } = setup({}, failing)
    const user = await seedTrashedUser(users)
    await members.enroll({ workspace: 'ws-1', user: user.id, groups: [] })

    const result = await useCase.execute({
      _id: user.id,
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'ADMINISTRATOR_USER_DELETE_ERROR',
    })
    expect(await users.findTrashedById(user.id)).not.toBeNull()

    const retried = await useCase.execute({
      _id: user.id,
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(retried.isRight()).toBe(true)
    expect(await users.detail(user.id)).toBeNull()
    expect(await members.findOf('ws-1', user.id)).toBeNull()
  })
})
