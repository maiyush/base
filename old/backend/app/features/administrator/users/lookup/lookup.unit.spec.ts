import { USER_STATUS } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import type { UserWorld } from '#tests/user-fixtures'
import { seedTrashedUser, seedUser, userMocks } from '#tests/user-fixtures'

import AdministratorUserLookupUseCase from './lookup.use-case'

function useCaseFor(
  users: UserMemoryRepository,
  world: UserWorld,
): AdministratorUserLookupUseCase {
  return configureServiceTest({
    service: AdministratorUserLookupUseCase,
    mocks: userMocks(users, world),
  })
}

describe('users > lookup', () => {
  it('offers only the enabled live members, by name, with id and name', async () => {
    const users = new UserMemoryRepository()
    const bia = await seedUser(users, { name: 'Bia' })
    const ana = await seedUser(users, { name: 'Ana' })
    const off = await seedUser(users, {
      name: 'Off',
      status: USER_STATUS.INACTIVE,
    })
    const gone = await seedTrashedUser(users, { name: 'Gone' })
    await seedUser(users, { name: 'Stranger' })

    const result = await useCaseFor(users, {
      memberIds: [bia.id, ana.id, off.id, gone.id],
    }).execute({ locale: 'pt-BR', page: 1, perPage: 10 })

    expect(result.value).toEqual({
      data: [
        { _id: ana.id, name: 'Ana' },
        { _id: bia.id, name: 'Bia' },
      ],
      meta: expect.objectContaining({ total: 2 }),
    })
  })

  it('searches by name only', async () => {
    const users = new UserMemoryRepository()
    const ana = await seedUser(users, {
      name: 'Ana',
      email: 'bia@example.com',
    })

    const result = await useCaseFor(users, { memberIds: [ana.id] }).execute({
      locale: 'pt-BR',
      page: 1,
      perPage: 10,
      search: 'bia',
    })

    expect(result.value).toMatchObject({ data: [], meta: { total: 0 } })
  })

  it('answers empty on the installation plane', async () => {
    const users = new UserMemoryRepository()
    await seedUser(users)

    const result = await useCaseFor(users, { memberIds: null }).execute({
      locale: 'pt-BR',
      page: 1,
      perPage: 10,
    })

    expect(result.value).toMatchObject({ data: [], meta: { total: 0 } })
  })
})
