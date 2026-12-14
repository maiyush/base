import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { seedTrashedUser, seedUser } from '#tests/user-fixtures'
import { metadataMocks } from '#tests/user-metadata-validator-fake'

import AccountProfileShowUseCase from './show.use-case'

function setup(users: UserMemoryRepository): AccountProfileShowUseCase {
  return configureServiceTest({
    service: AccountProfileShowUseCase,
    mocks: [
      ...metadataMocks(),
      provide(UserRepository, users),
      provide(UserGroupAuthorityService, {
        resolveCapabilities: async (): Promise<Set<string>> =>
          new Set(['MANAGE_USERS']),
        resolveUserGroupIds: async (): Promise<Set<string>> =>
          new Set(['group-registered']),
      }),
    ],
  })
}

describe('profile > show', () => {
  it('answers the live account with its closure', async () => {
    const users = new UserMemoryRepository()
    const user = await seedUser(users, { name: 'Ana' })

    const result = await setup(users).execute({ actor: actorOf(user.id) })

    expect(result.value).toMatchObject({
      _id: user.id,
      name: 'Ana',
      capabilities: ['MANAGE_USERS'],
      groupIds: ['group-registered'],
    })
  })

  it('answers 404 for an account in the trash', async () => {
    const users = new UserMemoryRepository()
    const user = await seedTrashedUser(users)

    const result = await setup(users).execute({ actor: actorOf(user.id) })

    expect(result.value).toMatchObject({ status: 404, code: 'USER_NOT_FOUND' })
  })
})
