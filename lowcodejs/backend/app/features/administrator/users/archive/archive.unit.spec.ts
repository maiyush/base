import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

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

import AdministratorUserArchiveUseCase from './archive.use-case'

function setup(world: UserWorld = {}): {
  readonly users: UserMemoryRepository
  readonly useCase: AdministratorUserArchiveUseCase
} {
  const users = new UserMemoryRepository()
  return {
    users,
    useCase: configureServiceTest({
      service: AdministratorUserArchiveUseCase,
      mocks: userMocks(users, world),
    }),
  }
}

describe('users > send-to-trash', () => {
  it('sends the account to the trash and ends its sessions', async () => {
    const { users, useCase } = setup()
    const user = await seedUser(users)

    const result = await useCase.execute({
      _id: user.id,
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.isRight()).toBe(true)
    expect((await users.findTrashedById(user.id))?.snapshot()).toMatchObject({
      trashed: true,
      trashedAt: USER_NOW,
      sessionVersion: 1,
    })
  })

  it('refuses the own account before anything else', async () => {
    const { useCase } = setup({ memberIds: [] })

    const result = await useCase.execute({
      _id: USER_ACTOR_ID,
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'CANNOT_TRASH_SELF',
    })
  })

  it('answers 409 for an account already in the trash', async () => {
    const { users, useCase } = setup()
    const user = await seedTrashedUser(users)

    const result = await useCase.execute({
      _id: user.id,
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'USER_ALREADY_ARCHIVED',
    })
    expect(
      (await users.findTrashedById(user.id))?.snapshot().sessionVersion,
    ).toBe(1)
  })

  it('answers 404 for an unknown account or one outside the workspace', async () => {
    const { users, useCase } = setup({ memberIds: [] })
    const user = await seedUser(users)

    const outside = await useCase.execute({
      _id: user.id,
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(outside.value).toMatchObject({ status: 404, code: 'USER_NOT_FOUND' })
    expect(await users.findActiveById(user.id)).not.toBeNull()
  })

  it('keeps a protected account out of the trash', async () => {
    const users = new UserMemoryRepository()
    const user = await seedUser(users)
    const useCase = configureServiceTest({
      service: AdministratorUserArchiveUseCase,
      mocks: userMocks(users, { protectedIds: [user.id] }),
    })

    const result = await useCase.execute({
      _id: user.id,
      actor: actorOf(USER_ACTOR_ID),
    })

    expect(result.value).toMatchObject({
      status: 403,
      code: 'CANNOT_TRASH_MASTER',
    })
    expect(await users.findActiveById(user.id)).not.toBeNull()
  })
})
