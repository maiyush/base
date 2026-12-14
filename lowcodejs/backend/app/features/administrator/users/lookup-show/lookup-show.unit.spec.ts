import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import type { UserWorld } from '#tests/user-fixtures'
import { seedTrashedUser, seedUser, userMocks } from '#tests/user-fixtures'

import AdministratorUserLookupShowUseCase from './lookup-show.use-case'

function useCaseFor(
  users: UserMemoryRepository,
  world: UserWorld,
): AdministratorUserLookupShowUseCase {
  return configureServiceTest({
    service: AdministratorUserLookupShowUseCase,
    mocks: userMocks(users, world),
  })
}

describe('users > lookup-show', () => {
  it('names a member, even one in the trash', async () => {
    const users = new UserMemoryRepository()
    const gone = await seedTrashedUser(users, { name: 'Ana' })

    const result = await useCaseFor(users, { memberIds: [gone.id] }).execute({
      locale: 'pt-BR',
      _id: gone.id,
    })

    expect(result.value).toEqual({ _id: gone.id, name: 'Ana' })
  })

  it('answers 404 for an account outside the workspace', async () => {
    const users = new UserMemoryRepository()
    const user = await seedUser(users)

    const outside = await useCaseFor(users, { memberIds: [] }).execute({
      locale: 'pt-BR',
      _id: user.id,
    })
    const installation = await useCaseFor(users, { memberIds: null }).execute({
      locale: 'pt-BR',
      _id: user.id,
    })

    expect(outside.value).toMatchObject({ status: 404, code: 'USER_NOT_FOUND' })
    expect(installation.value).toMatchObject({ code: 'USER_NOT_FOUND' })
  })
})
