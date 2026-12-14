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

import AdministratorUserPurgeUseCase from './purge.use-case'

function useCaseFor(
  users: UserMemoryRepository,
  world: UserWorld = {},
  calls?: UserServiceCalls,
): AdministratorUserPurgeUseCase {
  return configureServiceTest({
    service: AdministratorUserPurgeUseCase,
    mocks: userMocks(users, world, calls),
  })
}

describe('users > empty-trash', () => {
  it('empties the whole trash of the installation, but the guarded', async () => {
    const users = new UserMemoryRepository()
    const a = await seedTrashedUser(users)
    const owner = await seedTrashedUser(users)
    const live = await seedUser(users)
    const calls: UserServiceCalls = { orphanChecks: [] }

    const result = await useCaseFor(
      users,
      { tableOwners: [owner.id] },
      calls,
    ).execute({ actor: actorOf(USER_ACTOR_ID) })

    expect(result.value).toEqual({ deleted: 1 })
    expect(await users.detail(a.id)).toBeNull()
    expect(await users.findTrashedById(owner.id)).not.toBeNull()
    expect(await users.findActiveById(live.id)).not.toBeNull()
    expect(calls.orphanChecks).toEqual([[a.id, owner.id]])
  })

  it('inside a workspace reaches only its members', async () => {
    const users = new UserMemoryRepository()
    const member = await seedTrashedUser(users)
    const stranger = await seedTrashedUser(users)

    const result = await useCaseFor(users, { memberIds: [member.id] }).execute({
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.value).toEqual({ deleted: 1 })
    expect(await users.detail(member.id)).toBeNull()
    expect(await users.findTrashedById(stranger.id)).not.toBeNull()
  })
})
