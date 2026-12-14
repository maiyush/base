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

import AdministratorUserUnarchiveUseCase from './unarchive.use-case'

function useCaseFor(
  users: UserMemoryRepository,
  world: UserWorld = {},
): AdministratorUserUnarchiveUseCase {
  return configureServiceTest({
    service: AdministratorUserUnarchiveUseCase,
    mocks: userMocks(users, world),
  })
}

describe('users > remove-from-trash', () => {
  it('brings the account back from the trash', async () => {
    const users = new UserMemoryRepository()
    const user = await seedTrashedUser(users)

    const result = await useCaseFor(users).execute({
      _id: user.id,
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.isRight()).toBe(true)
    expect((await users.findActiveById(user.id))?.snapshot()).toMatchObject({
      trashed: false,
      trashedAt: null,
    })
  })

  it('answers 409 for a live account, 404 for an unknown one or one outside the workspace', async () => {
    const users = new UserMemoryRepository()
    const live = await seedUser(users)
    const trashed = await seedTrashedUser(users)

    const notTrashed = await useCaseFor(users).execute({
      _id: live.id,
      actor: actorOf(USER_ACTOR_ID),
    })
    const outside = await useCaseFor(users, { memberIds: [] }).execute({
      _id: trashed.id,
      actor: actorOf(USER_ACTOR_ID),
    })

    const unknown = await useCaseFor(users).execute({
      _id: 'nao-existe',
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(notTrashed.value).toMatchObject({
      status: 409,
      code: 'USER_NOT_ARCHIVED',
    })
    expect(outside.value).toMatchObject({ code: 'USER_NOT_FOUND' })
    expect(unknown.value).toMatchObject({ code: 'USER_NOT_FOUND' })
    expect(await users.findTrashedById(trashed.id)).not.toBeNull()
  })

  it('keeps a protected account in the trash', async () => {
    const users = new UserMemoryRepository()
    const user = await seedTrashedUser(users)

    const result = await useCaseFor(users, { protectedIds: [user.id] }).execute(
      { _id: user.id, actor: actorOf(USER_ACTOR_ID) },
    )

    expect(result.value).toMatchObject({
      status: 403,
      code: 'CANNOT_RESTORE_PRIVILEGED',
    })
    expect(await users.findTrashedById(user.id)).not.toBeNull()
  })
})
