import { TABLE_STYLE } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import type { AiAccessIssueInput } from '#domain/ai-access/ai-access.entity'
import { AiAccess } from '#domain/ai-access/ai-access.entity'
import { stores } from '#tests/stores-fixtures'

import { AiAccessMemoryRepository } from './ai-access.memory.repository'
import AiAccessMongoRepository from './ai-access.mongo.repository'
import type { AiAccessRepository } from './ai-access.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): AiAccessRepository =>
    getInstanceByToken<AiAccessRepository>(AiAccessMongoRepository),
  memory: (): AiAccessRepository => new AiAccessMemoryRepository(),
} satisfies Record<string, () => AiAccessRepository>

const OWNER = new ObjectId().toHexString()
const BOARD = new ObjectId().toHexString()
const EXPIRES = new Date('2027-01-14T12:00:00.000Z')
const NOW = new Date('2026-10-16T12:00:00.000Z')

describe.each(Object.entries(IMPLEMENTATIONS))(
  'AiAccessRepository (%s)',
  (_name, make) => {
    let accesses: AiAccessRepository
    let hashes = 0

    beforeEach(async () => {
      await stores.aiAccesses.collection().deleteMany({})
      accesses = make()
    })

    async function seed(
      overrides: Partial<AiAccessIssueInput> = {},
    ): Promise<AiAccess> {
      hashes += 1
      const issued = AiAccess.issue({
        id: accesses.nextId(),
        user: OWNER,
        table: { id: BOARD, trashed: false, style: TABLE_STYLE.KANBAN },
        label: 'Claude no board',
        tokenHash: hashes.toString(16).padStart(64, '0'),
        tokenPrefix: 'lcj_abcdef',
        expiresAt: EXPIRES,
        createdBy: OWNER,
        ...overrides,
      })
      if (issued.isLeft()) throw new Error(issued.value.code)
      await accesses.create(issued.value)
      return issued.value
    }

    it('create then findActiveByTokenHash returns the same state', async () => {
      const access = await seed()

      const found = await accesses.findActiveByTokenHash(
        access.snapshot().tokenHash,
      )

      expect(found?.snapshot()).toMatchObject({
        id: access.id,
        user: OWNER,
        table: BOARD,
        label: 'Claude no board',
        tokenPrefix: 'lcj_abcdef',
        scopes: ['KANBAN_READ', 'KANBAN_WRITE'],
        expiresAt: EXPIRES,
        revokedAt: null,
        lastUsedAt: null,
        usageCount: 0,
        createdBy: OWNER,
        trashed: false,
      })
    })

    it('findActiveByTokenHash answers null for an unknown hash', async () => {
      await seed()

      expect(await accesses.findActiveByTokenHash('f'.repeat(64))).toBeNull()
    })

    it('findOwned reaches the credential only with its board and owner', async () => {
      const access = await seed()
      const other = new ObjectId().toHexString()

      expect(
        (await accesses.findOwned({ id: access.id, table: BOARD, user: OWNER }))
          ?.id,
      ).toBe(access.id)
      expect(
        await accesses.findOwned({ id: access.id, table: other, user: OWNER }),
      ).toBeNull()
      expect(
        await accesses.findOwned({ id: access.id, table: BOARD, user: other }),
      ).toBeNull()
    })

    it('saveRevocation writes the instant once', async () => {
      const access = await seed()
      const first = await accesses.findOwned({
        id: access.id,
        table: BOARD,
        user: OWNER,
      })
      const second = await accesses.findOwned({
        id: access.id,
        table: BOARD,
        user: OWNER,
      })
      if (!first || !second) throw new Error('seeded credential not found')
      first.revoke(NOW)
      second.revoke(new Date('2026-10-17T12:00:00.000Z'))

      expect(await accesses.saveRevocation(first)).toBe(true)
      // The second request loaded it before the first wrote: it loses.
      expect(await accesses.saveRevocation(second)).toBe(false)

      const stored = await accesses.findActiveByTokenHash(
        access.snapshot().tokenHash,
      )
      expect(stored?.snapshot().revokedAt).toEqual(NOW)
    })

    it('listOwnedByTable lists the owner credentials on the board, without the hash', async () => {
      const older = await seed({ label: 'primeira' })
      const newer = await seed({ label: 'segunda' })
      await seed({
        label: 'de outra pessoa',
        user: new ObjectId().toHexString(),
      })
      await seed({
        label: 'de outro quadro',
        table: {
          id: new ObjectId().toHexString(),
          trashed: false,
          style: TABLE_STYLE.KANBAN,
        },
      })

      const listed = await accesses.listOwnedByTable(BOARD, OWNER)

      // Newest first by `createdAt`; two inserts in the same millisecond tie
      // on Mongo, so the order is not part of this case.
      expect(listed).toHaveLength(2)
      expect(listed).toEqual(
        expect.arrayContaining([
          {
            _id: newer.id,
            label: 'segunda',
            tokenPrefix: 'lcj_abcdef',
            expiresAt: EXPIRES,
            revokedAt: null,
            lastUsedAt: null,
            usageCount: 0,
          },
          {
            _id: older.id,
            label: 'primeira',
            tokenPrefix: 'lcj_abcdef',
            expiresAt: EXPIRES,
            revokedAt: null,
            lastUsedAt: null,
            usageCount: 0,
          },
        ]),
      )
    })

    it('recordUse counts each use and stamps the last one', async () => {
      const access = await seed()

      await accesses.recordUse(access.id, NOW)
      await accesses.recordUse(access.id, NOW)

      const stored = await accesses.findActiveByTokenHash(
        access.snapshot().tokenHash,
      )
      expect(stored?.snapshot()).toMatchObject({
        usageCount: 2,
        lastUsedAt: NOW,
      })
    })

    it('recordUse on an unknown id changes nothing and does not throw', async () => {
      await expect(
        accesses.recordUse(new ObjectId().toHexString(), NOW),
      ).resolves.toBeUndefined()
    })
  },
)
