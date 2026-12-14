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

import PasswordsChannelUpdateUseCase from './update.use-case'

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

function setup(): PasswordsChannelUpdateUseCase {
  return configureServiceTest({
    service: PasswordsChannelUpdateUseCase,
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

describe('passwords > channels > update', () => {
  it('lets only the owner edit, and keeps the owner a member', async () => {
    const channel = await channelOf(alice, [alice, bob])

    const byMember = await setup().execute(actorOf(bob), channel._id, {
      name: 'x',
    })
    const byOwner = await setup().execute(actorOf(alice), channel._id, {
      name: 'Cofre 2',
      members: [],
    })

    expect(byMember.value).toMatchObject({
      status: 403,
      code: 'PASSWORDS_CHANNEL_OWNER_REQUIRED',
    })
    expect(byOwner.value).toMatchObject({ name: 'Cofre 2' })
    expect((await world.channels.findById(channel._id))?.members).toEqual([
      alice,
    ])
  })

  it('answers 404 for a channel that does not exist', async () => {
    const result = await setup().execute(actorOf(alice), 'missing', {
      name: 'x',
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'PASSWORDS_CHANNEL_NOT_FOUND',
    })
  })

  // §4.6: a private channel the actor is not in does not exist for them; the
  // 403 is only for a channel they see.
  it('answers a private channel of others like a missing one; a public one PASSWORDS_CHANNEL_OWNER_REQUIRED', async () => {
    const { privateId, publicId } = await outsiderChannels(world, alice)
    const act = (id: string): ReturnType<ReturnType<typeof setup>['execute']> =>
      setup().execute(actorOf(bob), id, { name: 'x' })

    const missing = await act('missing')
    const hidden = await act(privateId)
    const seen = await act(publicId)

    expectLikeMissingChannel(hidden, missing)
    expect(seen.value).toMatchObject({
      status: 403,
      code: 'PASSWORDS_CHANNEL_OWNER_REQUIRED',
    })
  })
})
