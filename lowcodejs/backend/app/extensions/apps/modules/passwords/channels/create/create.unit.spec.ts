import { configureServiceTest } from 'fastify-decorators/testing'
import { beforeEach, describe, expect, it } from 'vitest'

import { PasswordChannelMemoryRepository } from '#extensions/apps/modules/passwords/repositories/password-channel/password-channel.memory.repository'
import { PasswordEntryMemoryRepository } from '#extensions/apps/modules/passwords/repositories/password-entry/password-entry.memory.repository'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import type { PasswordsWorld } from '#tests/passwords-fixtures'
import { passwordsMocks } from '#tests/passwords-fixtures'
import { seedUser } from '#tests/user-fixtures'

import PasswordsChannelCreateUseCase from './create.use-case'

let world: PasswordsWorld
let alice = ''
let bob = ''

beforeEach(async () => {
  world = {
    users: new UserMemoryRepository(),
    channels: new PasswordChannelMemoryRepository(),
    entries: new PasswordEntryMemoryRepository(),
  }
  alice = (await seedUser(world.users, { name: 'Alice' })).id
  bob = (await seedUser(world.users, { name: 'Bob' })).id
})

function setup(): PasswordsChannelCreateUseCase {
  return configureServiceTest({
    service: PasswordsChannelCreateUseCase,
    mocks: passwordsMocks(world),
  })
}

describe('passwords > channels > create', () => {
  it('creates the channel with the owner as member and drops unknown ids', async () => {
    const result = await setup().execute(actorOf(alice), {
      name: 'Cofre',
      private: true,
      members: [bob, 'nobody'],
    })

    expect(result.value).toMatchObject({ name: 'Cofre', entriesCount: 0 })
    const [stored] = await world.channels.listVisibleTo(alice)
    expect(stored?.members).toEqual([alice, bob])
  })
})
