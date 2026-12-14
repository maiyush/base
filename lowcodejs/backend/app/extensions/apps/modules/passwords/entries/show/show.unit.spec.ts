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

import PasswordsEntryShowUseCase from './show.use-case'
import PasswordsEntryCreateUseCase from '../create/create.use-case'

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

function setup(): PasswordsEntryShowUseCase {
  return configureServiceTest({
    service: PasswordsEntryShowUseCase,
    mocks: passwordsMocks(world),
  })
}

describe('passwords > entries > show', () => {
  it('opens one entry for a member, refuses a non-member of a public channel and a missing entry', async () => {
    const channel = await world.channels.create({
      name: 'Cofre',
      description: null,
      private: false,
      owner: alice,
      members: [alice],
    })
    const created = await configureServiceTest({
      service: PasswordsEntryCreateUseCase,
      mocks: passwordsMocks(world),
    }).execute(actorOf(alice), channel._id, { title: 'Banco', secret: 'senha' })
    expect(created.isRight()).toBe(true)
    const [entry] = await world.entries.listByChannel(channel._id)
    const entryId = entry?._id ?? ''

    const own = await setup().execute(actorOf(alice), channel._id, entryId)
    const foreign = await setup().execute(actorOf(bob), channel._id, entryId)
    const missing = await setup().execute(
      actorOf(alice),
      channel._id,
      '507f1f77bcf86cd799439011',
    )

    expect(own.value).toMatchObject({ title: 'Banco', secret: 'senha' })
    expect(foreign.value).toMatchObject({
      status: 403,
      code: 'PASSWORDS_CHANNEL_ACCESS_DENIED',
    })
    expect(missing.value).toMatchObject({
      status: 404,
      code: 'PASSWORDS_ENTRY_NOT_FOUND',
    })
  })

  // §4.6: a private channel the actor is not in does not exist for them; the
  // 403 is only for a channel they see.
  it('answers a private channel of others like a missing one; a public one PASSWORDS_CHANNEL_ACCESS_DENIED', async () => {
    const { privateId, publicId } = await outsiderChannels(world, alice)
    const act = (id: string): ReturnType<ReturnType<typeof setup>['execute']> =>
      setup().execute(actorOf(bob), id, '507f1f77bcf86cd799439011')

    const missing = await act('missing')
    const hidden = await act(privateId)
    const seen = await act(publicId)

    expectLikeMissingChannel(hidden, missing)
    expect(seen.value).toMatchObject({
      status: 403,
      code: 'PASSWORDS_CHANNEL_ACCESS_DENIED',
    })
  })
})
