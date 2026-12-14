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

import PasswordsEntryUpdateUseCase from './update.use-case'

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

function setup(): PasswordsEntryUpdateUseCase {
  return configureServiceTest({
    service: PasswordsEntryUpdateUseCase,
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

describe('passwords > entries > update', () => {
  it('rewrites the entry and answers 404 for one outside the channel', async () => {
    const channel = await channelOf(alice)
    const entry = await world.entries.create({
      channel: channel._id,
      title: 'Banco',
      username: null,
      url: null,
      secret: 'sealed',
      notes: null,
      author: alice,
    })

    const updated = await setup().execute(
      actorOf(alice),
      channel._id,
      entry._id,
      {
        title: 'Banco 2',
        secret: 'nova',
      },
    )
    const missing = await setup().execute(
      actorOf(alice),
      channel._id,
      'missing',
      {
        title: 'x',
      },
    )

    expect(updated.value).toMatchObject({ title: 'Banco 2', secret: 'nova' })
    expect(missing.value).toMatchObject({
      status: 404,
      code: 'PASSWORDS_ENTRY_NOT_FOUND',
    })
  })

  // §4.6: a private channel the actor is not in does not exist for them; the
  // 403 is only for a channel they see.
  it('answers a private channel of others like a missing one; a public one PASSWORDS_CHANNEL_MEMBER_REQUIRED', async () => {
    const { privateId, publicId } = await outsiderChannels(world, alice)
    const act = (id: string): ReturnType<ReturnType<typeof setup>['execute']> =>
      setup().execute(actorOf(bob), id, '507f1f77bcf86cd799439011', {
        title: 'x',
      })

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
