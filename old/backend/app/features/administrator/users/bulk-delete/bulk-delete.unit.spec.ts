import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import type { UserServiceCalls, UserWorld } from '#tests/user-fixtures'
import {
  seedTrashedUser,
  seedUser,
  USER_ACTOR_ID,
  userMocks,
} from '#tests/user-fixtures'

import AdministratorUserBulkDeleteUseCase from './bulk-delete.use-case'

function useCaseFor(
  users: UserMemoryRepository,
  world: UserWorld = {},
  calls?: UserServiceCalls,
): AdministratorUserBulkDeleteUseCase {
  return configureServiceTest({
    service: AdministratorUserBulkDeleteUseCase,
    mocks: userMocks(users, world, calls),
  })
}

describe('users > bulk-delete', () => {
  it('deletes the eligible trashed accounts and drops their memberships', async () => {
    const users = new UserMemoryRepository()
    const a = await seedTrashedUser(users)
    const owner = await seedTrashedUser(users)
    const protectedOne = await seedTrashedUser(users)
    const live = await seedUser(users)
    const calls: UserServiceCalls = { orphanChecks: [] }
    const ids = [a.id, owner.id, protectedOne.id, live.id]

    const result = await useCaseFor(
      users,
      { tableOwners: [owner.id], protectedIds: [protectedOne.id] },
      calls,
    ).execute({ ids, actor: actorOf(USER_ACTOR_ID) })

    expect(result.value).toEqual({ deleted: 1 })
    expect(await users.detail(a.id)).toBeNull()
    expect(await users.findTrashedById(owner.id)).not.toBeNull()
    expect(await users.findTrashedById(protectedOne.id)).not.toBeNull()
    expect(await users.findActiveById(live.id)).not.toBeNull()
    expect(calls.orphanChecks).toEqual([ids])
  })

  it('refuses a batch with the own account', async () => {
    const users = new UserMemoryRepository()
    const a = await seedTrashedUser(users)

    const result = await useCaseFor(users).execute({
      ids: [a.id, USER_ACTOR_ID],
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'CANNOT_DELETE_SELF',
    })
    expect(await users.findTrashedById(a.id)).not.toBeNull()
  })

  it('does not look for orphans when nothing went', async () => {
    const users = new UserMemoryRepository()
    const calls: UserServiceCalls = { orphanChecks: [] }

    const result = await useCaseFor(users, {}, calls).execute({
      ids: ['000000000000000000000099'],
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.value).toEqual({ deleted: 0 })
    expect(calls.orphanChecks).toEqual([])
  })
})
