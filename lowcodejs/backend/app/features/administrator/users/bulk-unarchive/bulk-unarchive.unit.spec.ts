import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { User } from '#domain/user/user.entity'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import type { UserWorld } from '#tests/user-fixtures'
import {
  seedTrashedUser,
  seedUser,
  USER_ACTOR_ID,
  USER_NOW,
  userMocks,
} from '#tests/user-fixtures'

import AdministratorUserBulkUnarchiveUseCase from './bulk-unarchive.use-case'

function useCaseFor(
  users: UserMemoryRepository,
  world: UserWorld = {},
): AdministratorUserBulkUnarchiveUseCase {
  return configureServiceTest({
    service: AdministratorUserBulkUnarchiveUseCase,
    mocks: userMocks(users, world),
  })
}

describe('users > bulk-restore', () => {
  it('brings back the trashed accounts the batch reaches', async () => {
    const users = new UserMemoryRepository()
    const a = await seedTrashedUser(users)
    const protectedOne = await seedTrashedUser(users)
    const outside = await seedTrashedUser(users)

    const result = await useCaseFor(users, {
      memberIds: [a.id, protectedOne.id],
      protectedIds: [protectedOne.id],
    }).execute({
      ids: [a.id, protectedOne.id, outside.id],
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.value).toEqual({ modified: 1 })
    expect(await users.findActiveById(a.id)).not.toBeNull()
    expect(await users.findTrashedById(protectedOne.id)).not.toBeNull()
    expect(await users.findTrashedById(outside.id)).not.toBeNull()
  })

  it('leaves in the trash an account whose e-mail a live one took', async () => {
    const users = new UserMemoryRepository()
    const live = await seedUser(users, { email: 'ana@example.com' })
    // Two accounts with one e-mail: the old trash, before the unique index.
    const twin = User.restore({
      ...live.snapshot(),
      id: users.nextId(),
      email: 'outra@example.com',
      trashed: true,
      trashedAt: USER_NOW,
    })
    await users.create(twin)
    await users.save(User.restore({ ...twin.snapshot(), email: live.email }))

    const result = await useCaseFor(users).execute({
      ids: [twin.id],
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.value).toEqual({ modified: 0 })
    expect(await users.findTrashedById(twin.id)).not.toBeNull()
  })
})
