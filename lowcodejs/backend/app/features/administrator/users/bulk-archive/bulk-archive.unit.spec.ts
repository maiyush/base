import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import type { UserWorld } from '#tests/user-fixtures'
import {
  seedTrashedUser,
  seedUser,
  USER_ACTOR_ID,
  userMocks,
} from '#tests/user-fixtures'

import AdministratorUserBulkArchiveUseCase from './bulk-archive.use-case'

function useCaseFor(
  users: UserMemoryRepository,
  world: UserWorld = {},
): AdministratorUserBulkArchiveUseCase {
  return configureServiceTest({
    service: AdministratorUserBulkArchiveUseCase,
    mocks: userMocks(users, world),
  })
}

describe('users > bulk-trash', () => {
  it('trashes the live accounts the batch reaches, ending their sessions', async () => {
    const users = new UserMemoryRepository()
    const a = await seedUser(users)
    const b = await seedUser(users)
    const outside = await seedUser(users)
    const protectedOne = await seedUser(users)
    const trashed = await seedTrashedUser(users)

    const result = await useCaseFor(users, {
      memberIds: [a.id, b.id, protectedOne.id, trashed.id],
      protectedIds: [protectedOne.id],
    }).execute({
      ids: [a.id, b.id, outside.id, protectedOne.id, trashed.id],
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.value).toEqual({ modified: 2 })
    expect((await users.findTrashedById(a.id))?.snapshot().sessionVersion).toBe(
      1,
    )
    expect(await users.findTrashedById(b.id)).not.toBeNull()
    expect(await users.findActiveById(outside.id)).not.toBeNull()
    expect(await users.findActiveById(protectedOne.id)).not.toBeNull()
  })

  it('refuses a batch with the own account, trashing nobody', async () => {
    const users = new UserMemoryRepository()
    const a = await seedUser(users)

    const result = await useCaseFor(users).execute({
      ids: [a.id, USER_ACTOR_ID],
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'CANNOT_TRASH_SELF',
    })
    expect(await users.findActiveById(a.id)).not.toBeNull()
  })
})
