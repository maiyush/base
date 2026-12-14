import { USER_STATUS } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import type { UserWorld } from '#tests/user-fixtures'
import {
  seedTrashedUser,
  seedUser,
  USER_ACTOR_ID,
  userMocks,
} from '#tests/user-fixtures'

import AdministratorUserBulkUpdateUseCase from './bulk-update.use-case'

function useCaseFor(
  users: UserMemoryRepository,
  world: UserWorld & { readonly master?: boolean } = {},
): AdministratorUserBulkUpdateUseCase {
  return configureServiceTest({
    service: AdministratorUserBulkUpdateUseCase,
    mocks: [
      ...userMocks(users, world),
      provide(UserGroupAuthorityService, {
        isMaster: async (): Promise<boolean> => world.master ?? false,
      }),
    ],
  })
}

describe('users > bulk-update', () => {
  it('disables the reachable accounts and ends their sessions', async () => {
    const users = new UserMemoryRepository()
    const a = await seedUser(users)
    const protectedOne = await seedUser(users)
    const trashed = await seedTrashedUser(users)
    const actor = await seedUser(users, { id: USER_ACTOR_ID })

    const result = await useCaseFor(users, {
      protectedIds: [protectedOne.id],
    }).execute({
      ids: [a.id, protectedOne.id, trashed.id, actor.id],
      status: USER_STATUS.INACTIVE,
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.value).toEqual({ modified: 1 })
    expect((await users.findActiveById(a.id))?.snapshot()).toMatchObject({
      status: USER_STATUS.INACTIVE,
      sessionVersion: 1,
    })
    expect((await users.findActiveById(protectedOne.id))?.status).toBe(
      USER_STATUS.ACTIVE,
    )
    expect((await users.findActiveById(actor.id))?.status).toBe(
      USER_STATUS.ACTIVE,
    )
  })

  it('a MASTER reaches the protected accounts; enabling keeps the sessions', async () => {
    const users = new UserMemoryRepository()
    const protectedOne = await seedUser(users, {
      status: USER_STATUS.INACTIVE,
    })

    const result = await useCaseFor(users, {
      master: true,
      protectedIds: [protectedOne.id],
    }).execute({
      ids: [protectedOne.id],
      status: USER_STATUS.ACTIVE,
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.value).toEqual({ modified: 1 })
    expect(
      (await users.findActiveById(protectedOne.id))?.snapshot(),
    ).toMatchObject({ status: USER_STATUS.ACTIVE, sessionVersion: 1 })
  })

  it('answers zero when nothing is reachable', async () => {
    const users = new UserMemoryRepository()

    const result = await useCaseFor(users).execute({
      ids: [USER_ACTOR_ID],
      status: USER_STATUS.INACTIVE,
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.value).toEqual({ modified: 0 })
  })
})
