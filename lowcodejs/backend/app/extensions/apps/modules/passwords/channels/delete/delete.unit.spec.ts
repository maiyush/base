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

import PasswordsChannelDeleteUseCase from './delete.use-case'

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

function setup(): PasswordsChannelDeleteUseCase {
  return configureServiceTest({
    service: PasswordsChannelDeleteUseCase,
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

describe('passwords > channels > delete', () => {
  it('deletes the channel and its entries, only for the owner', async () => {
    const channel = await channelOf(alice, [alice, bob])
    await world.entries.create({
      channel: channel._id,
      title: 'Banco',
      username: null,
      url: null,
      secret: 'sealed',
      notes: null,
      author: alice,
    })

    const byMember = await setup().execute(actorOf(bob), channel._id)
    const byOwner = await setup().execute(actorOf(alice), channel._id)

    expect(byMember.value).toMatchObject({ status: 403 })
    expect(byOwner.value).toEqual({ _id: channel._id })
    expect(await world.channels.findById(channel._id)).toBeNull()
    expect(await world.entries.countByChannel(channel._id)).toBe(0)
  })

  // Mongo runs without a transaction (DECISIONS #69): the channel goes last,
  // so a failed delete leaves it in place and running it again finishes.
  it('a delete that fails on the channel can run again and finishes', async () => {
    const failOnce = { pending: true }
    world = {
      ...world,
      channels: new (class extends PasswordChannelMemoryRepository {
        override delete(id: string): Promise<void> {
          if (failOnce.pending) {
            failOnce.pending = false
            return Promise.reject(new Error('delete failed on purpose'))
          }
          return super.delete(id)
        }
      })(),
    }
    const channel = await channelOf(alice)
    await world.entries.create({
      channel: channel._id,
      title: 'Banco',
      username: null,
      url: null,
      secret: 'sealed',
      notes: null,
      author: alice,
    })

    const failed = await setup().execute(actorOf(alice), channel._id)
    const kept = await world.channels.findById(channel._id)
    const retried = await setup().execute(actorOf(alice), channel._id)

    expect(failed.value).toMatchObject({ status: 500 })
    expect(kept?._id).toBe(channel._id)
    expect(retried.value).toEqual({ _id: channel._id })
    expect(await world.channels.findById(channel._id)).toBeNull()
    expect(await world.entries.countByChannel(channel._id)).toBe(0)
  })

  // §4.6: a private channel the actor is not in does not exist for them; the
  // 403 is only for a channel they see.
  it('answers a private channel of others like a missing one; a public one PASSWORDS_CHANNEL_OWNER_REQUIRED', async () => {
    const { privateId, publicId } = await outsiderChannels(world, alice)
    const act = (id: string): ReturnType<ReturnType<typeof setup>['execute']> =>
      setup().execute(actorOf(bob), id)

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
