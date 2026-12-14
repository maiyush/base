import { configureServiceTest } from 'fastify-decorators/testing'
import { beforeEach, describe, expect, it } from 'vitest'

import { PasswordChannelMemoryRepository } from '#extensions/apps/modules/passwords/repositories/password-channel/password-channel.memory.repository'
import { PasswordEntryMemoryRepository } from '#extensions/apps/modules/passwords/repositories/password-entry/password-entry.memory.repository'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import type { PasswordsWorld } from '#tests/passwords-fixtures'
import {
  expectLikeMissingChannel,
  outsiderChannels,
  passwordsMocks,
} from '#tests/passwords-fixtures'
import { seedUser } from '#tests/user-fixtures'

import PasswordsEntryCreateUseCase from './create.use-case'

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

function setup(): PasswordsEntryCreateUseCase {
  return configureServiceTest({
    service: PasswordsEntryCreateUseCase,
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

describe('passwords > entries > create', () => {
  it('stores the secret sealed and answers it open', async () => {
    const channel = await channelOf(alice)

    const result = await setup().execute(actorOf(alice), channel._id, {
      title: 'Banco',
      secret: 'senha',
    })

    expect(result.value).toMatchObject({ title: 'Banco', secret: 'senha' })
    const [stored] = await world.entries.listByChannel(channel._id)
    expect(stored?.secret).toMatch(/^enc:/)
  })

  it('refuses whoever is not a member of a public channel', async () => {
    const channel = await channelOf(alice, [alice], false)

    const result = await setup().execute(actorOf(bob), channel._id, {
      title: 'Banco',
      secret: 'senha',
    })

    expect(result.value).toMatchObject({
      status: 403,
      code: 'PASSWORDS_CHANNEL_MEMBER_REQUIRED',
    })
  })

  // §4.6: a private channel the actor is not in does not exist for them; the
  // 403 is only for a channel they see.
  it('answers a private channel of others like a missing one; a public one PASSWORDS_CHANNEL_MEMBER_REQUIRED', async () => {
    const { privateId, publicId } = await outsiderChannels(world, alice)
    const act = (id: string): ReturnType<ReturnType<typeof setup>['execute']> =>
      setup().execute(actorOf(bob), id, { title: 'Banco', secret: 'senha' })

    const missing = await act('missing')
    const hidden = await act(privateId)
    const seen = await act(publicId)

    expectLikeMissingChannel(hidden, missing)
    expect(seen.value).toMatchObject({
      status: 403,
      code: 'PASSWORDS_CHANNEL_MEMBER_REQUIRED',
    })
  })
})
