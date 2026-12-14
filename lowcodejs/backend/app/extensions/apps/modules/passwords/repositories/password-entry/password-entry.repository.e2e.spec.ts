import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { stores } from '#tests/stores-fixtures'

import { PasswordEntryMemoryRepository } from './password-entry.memory.repository'
import PasswordEntryMongoRepository from './password-entry.mongo.repository'
import type {
  PasswordEntryRecord,
  PasswordEntryRepository,
} from './password-entry.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): PasswordEntryRepository =>
    getInstanceByToken<PasswordEntryRepository>(PasswordEntryMongoRepository),
  memory: (): PasswordEntryRepository => new PasswordEntryMemoryRepository(),
} satisfies Record<string, () => PasswordEntryRepository>

const CHANNEL = new ObjectId().toHexString()
const OTHER = new ObjectId().toHexString()
const AUTHOR = new ObjectId().toHexString()

describe.each(Object.entries(IMPLEMENTATIONS))(
  'PasswordEntryRepository (%s)',
  (_name, make) => {
    let entries: PasswordEntryRepository

    beforeEach(async () => {
      await stores.passwordEntries.collection().deleteMany({})
      entries = make()
    })

    function inPlane<T>(callback: () => Promise<T>): Promise<T> {
      return TenantScope.runInInstallationScope(callback)
    }

    function seed(
      title: string,
      channel = CHANNEL,
    ): Promise<PasswordEntryRecord> {
      return inPlane(() =>
        entries.create({
          channel,
          title,
          username: null,
          url: null,
          secret: 'enc:sealed',
          notes: null,
          author: AUTHOR,
        }),
      )
    }

    it('create then findInChannel, and nothing from another channel', async () => {
      const created = await seed('Banco')

      expect(
        await inPlane(() => entries.findInChannel(created._id, CHANNEL)),
      ).toMatchObject({
        _id: created._id,
        channel: CHANNEL,
        title: 'Banco',
        secret: 'enc:sealed',
        author: AUTHOR,
      })
      expect(
        await inPlane(() => entries.findInChannel(created._id, OTHER)),
      ).toBeNull()
    })

    it('lists and counts by channel', async () => {
      await seed('A')
      await seed('B')
      await seed('C', OTHER)

      const listed = await inPlane(() => entries.listByChannel(CHANNEL))

      expect(listed.map((entry) => entry.title).sort()).toEqual(['A', 'B'])
      expect(await inPlane(() => entries.countByChannel(CHANNEL))).toBe(2)
    })

    it('update writes the patch; deleteInChannel only inside the channel', async () => {
      const created = await seed('Banco')

      const updated = await inPlane(() =>
        entries.update(created._id, { title: 'Banco 2', url: 'https://x' }),
      )
      const foreign = await inPlane(() =>
        entries.deleteInChannel(created._id, OTHER),
      )
      const own = await inPlane(() =>
        entries.deleteInChannel(created._id, CHANNEL),
      )

      expect(updated).toMatchObject({ title: 'Banco 2', url: 'https://x' })
      expect([foreign, own]).toEqual([false, true])
    })

    it('deleteByChannel removes every entry of the channel', async () => {
      await seed('A')
      await seed('B')

      await inPlane(() => entries.deleteByChannel(CHANNEL))

      expect(await inPlane(() => entries.countByChannel(CHANNEL))).toBe(0)
    })
  },
)
