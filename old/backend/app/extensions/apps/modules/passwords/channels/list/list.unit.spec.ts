import { configureServiceTest } from 'fastify-decorators/testing'
import { beforeEach, describe, expect, it } from 'vitest'

import { PasswordChannelMemoryRepository } from '#extensions/apps/modules/passwords/repositories/password-channel/password-channel.memory.repository'
import { PasswordEntryMemoryRepository } from '#extensions/apps/modules/passwords/repositories/password-entry/password-entry.memory.repository'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import type { PasswordsWorld } from '#tests/passwords-fixtures'
import { passwordsMocks } from '#tests/passwords-fixtures'
import { seedUser } from '#tests/user-fixtures'

import PasswordsChannelListUseCase from './list.use-case'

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

function setup(): PasswordsChannelListUseCase {
  return configureServiceTest({
    service: PasswordsChannelListUseCase,
    mocks: passwordsMocks(world),
  })
}

/** A channel of `owner` with `members`, straight in the repository. */
function channelOf(
  owner: string,
  members: string[] = [owner],
  isPrivate = true,
): ReturnType<PasswordChannelMemoryRepository['create']> {
  return world.channels.create({
    name: 'Cofre',
    description: null,
    private: isPrivate,
    owner,
    members,
  })
}

describe('passwords > channels > list', () => {
  it('lists owned, joined and public channels, hiding e-mails from outsiders', async () => {
    await channelOf(alice)
    await channelOf(bob, [bob], false)
    await channelOf(bob)

    const result = await setup().execute(actorOf(alice))

    expect(result.isRight()).toBe(true)
    if (!result.isRight()) return
    expect(result.value).toHaveLength(2)
    const publicChannel = result.value.find(
      (channel) => channel.private === false,
    )
    expect(publicChannel?.owner).toMatchObject({ name: 'Bob', email: '' })
  })
})
