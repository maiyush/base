import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { stores } from '#tests/stores-fixtures'

import { PasswordChannelMemoryRepository } from './password-channel.memory.repository'
import PasswordChannelMongoRepository from './password-channel.mongo.repository'
import type {
  PasswordChannelRecord,
  PasswordChannelRepository,
} from './password-channel.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): PasswordChannelRepository =>
    getInstanceByToken<PasswordChannelRepository>(
      PasswordChannelMongoRepository,
    ),
  memory: (): PasswordChannelRepository =>
    new PasswordChannelMemoryRepository(),
} satisfies Record<string, () => PasswordChannelRepository>

const ALICE = new ObjectId().toHexString()
const BOB = new ObjectId().toHexString()
const CAROL = new ObjectId().toHexString()

describe.each(Object.entries(IMPLEMENTATIONS))(
  'PasswordChannelRepository (%s)',
  (_name, make) => {
    let channels: PasswordChannelRepository

    beforeEach(async () => {
      await stores.passwordChannels.collection().deleteMany({})
      channels = make()
    })

    function inPlane<T>(callback: () => Promise<T>): Promise<T> {
      return TenantScope.runInInstallationScope(callback)
    }

    function seed(
      name: string,
      owner: string,
      options: { members?: string[]; private?: boolean } = {},
    ): Promise<PasswordChannelRecord> {
      return inPlane(() =>
        channels.create({
          name,
          description: null,
          private: options.private ?? true,
          owner,
          members: options.members ?? [owner],
        }),
      )
    }

    it('create then findById returns the same channel', async () => {
      const created = await seed('Cofre', ALICE, { members: [ALICE, BOB] })

      const found = await inPlane(() => channels.findById(created._id))

      expect(found).toMatchObject({
        _id: created._id,
        name: 'Cofre',
        description: null,
        private: true,
        owner: ALICE,
        members: [ALICE, BOB],
      })
      expect(found?.createdAt).toBeInstanceOf(Date)
    })

    it('lists what the user owns, joined, or is not private', async () => {
      await seed('Dono', ALICE)
      await seed('Membro', BOB, { members: [BOB, ALICE] })
      await seed('Publico', CAROL, { private: false })
      await seed('Fechado', CAROL)

      const visible = await inPlane(() => channels.listVisibleTo(ALICE))

      expect(visible.map((channel) => channel.name).sort()).toEqual([
        'Dono',
        'Membro',
        'Publico',
      ])
    })

    it('update writes the patch; null when the channel is gone', async () => {
      const created = await seed('Cofre', ALICE)

      const updated = await inPlane(() =>
        channels.update(created._id, {
          name: 'Cofre 2',
          private: false,
          members: [ALICE, BOB],
        }),
      )
      await inPlane(() => channels.delete(created._id))

      expect(updated).toMatchObject({
        name: 'Cofre 2',
        private: false,
        members: [ALICE, BOB],
      })
      expect(
        await inPlane(() => channels.update(created._id, { name: 'x' })),
      ).toBeNull()
      expect(await inPlane(() => channels.findById(created._id))).toBeNull()
    })
  },
)
