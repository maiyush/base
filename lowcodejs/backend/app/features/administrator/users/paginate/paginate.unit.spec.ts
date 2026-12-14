import { USER_STATUS } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import type { UserWorld } from '#tests/user-fixtures'
import { seedTrashedUser, seedUser, userMocks } from '#tests/user-fixtures'

import AdministratorUserPaginateUseCase from './paginate.use-case'

type Payload = Parameters<AdministratorUserPaginateUseCase['execute']>[0]

function useCaseFor(
  users: UserMemoryRepository,
  world: UserWorld = {},
): AdministratorUserPaginateUseCase {
  return configureServiceTest({
    service: AdministratorUserPaginateUseCase,
    mocks: userMocks(users, world),
  })
}

function payload(overrides: Partial<Payload> = {}): Payload {
  return { locale: 'pt-BR', page: 1, perPage: 10, ...overrides }
}

describe('users > paginated', () => {
  it('lists the live accounts by name, without the hash', async () => {
    const users = new UserMemoryRepository()
    await seedUser(users, { name: 'Carla' })
    await seedUser(users, { name: 'Ana' })
    await seedTrashedUser(users, { name: 'Bia' })

    const result = await useCaseFor(users).execute(payload())

    expect(result.isRight()).toBe(true)
    if (result.isRight()) {
      expect(result.value.data.map((user) => user.name)).toEqual([
        'Ana',
        'Carla',
      ])
      expect(result.value.meta.total).toBe(2)
      expect(result.value.data.every((user) => !('password' in user))).toBe(
        true,
      )
    }
  })

  it('filters the trash, the status and the workspace members', async () => {
    const users = new UserMemoryRepository()
    const ana = await seedUser(users, { name: 'Ana' })
    await seedUser(users, { name: 'Bia', status: USER_STATUS.INACTIVE })
    const trashed = await seedTrashedUser(users, { name: 'Carla' })

    const inTrash = await useCaseFor(users).execute(payload({ trashed: true }))
    const disabled = await useCaseFor(users).execute(
      payload({ status: USER_STATUS.INACTIVE }),
    )
    const members = await useCaseFor(users, { memberIds: [ana.id] }).execute(
      payload(),
    )

    expect(inTrash.isRight() && inTrash.value.data.map((u) => u._id)).toEqual([
      trashed.id,
    ])
    expect(
      disabled.isRight() && disabled.value.data.map((u) => u.name),
    ).toEqual(['Bia'])
    expect(members.isRight() && members.value.data.map((u) => u._id)).toEqual([
      ana.id,
    ])
  })
})
