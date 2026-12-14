import { TOKEN_STATUS, TOKEN_PURPOSE } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { ValidationToken } from '#domain/validation-token/validation-token.entity'
import { stores } from '#tests/stores-fixtures'

import { ValidationTokenMemoryRepository } from './validation-token.memory.repository'
import ValidationTokenMongoRepository from './validation-token.mongo.repository'
import type { ValidationTokenRepository } from './validation-token.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one. The memory
 * clock is the real one here, so both stamp the writes alike.
 */
const IMPLEMENTATIONS = {
  mongo: (): ValidationTokenRepository =>
    getInstanceByToken<ValidationTokenRepository>(
      ValidationTokenMongoRepository,
    ),
  memory: (): ValidationTokenRepository =>
    new ValidationTokenMemoryRepository(new Date()),
} satisfies Record<string, () => ValidationTokenRepository>

const USER = new ObjectId().toHexString()
const OTHER_USER = new ObjectId().toHexString()
const RECOVERY = TOKEN_PURPOSE.PASSWORD_RECOVERY

describe.each(Object.entries(IMPLEMENTATIONS))(
  'ValidationTokenRepository (%s)',
  (_name, make) => {
    let tokens: ValidationTokenRepository

    beforeEach(async () => {
      await stores.validationTokens.collection().deleteMany({})
      tokens = make()
    })

    async function seed(
      code: string,
      user: string = USER,
    ): Promise<ValidationToken> {
      const token = ValidationToken.create({
        id: tokens.nextId(),
        user,
        code,
        purpose: RECOVERY,
      })
      await tokens.create(token)
      return token
    }

    async function statusOf(
      code: string,
      user: string = USER,
    ): Promise<string> {
      const found = await tokens.findByCode({ user, code, purpose: RECOVERY })
      return found?.snapshot().status ?? 'missing'
    }

    it('create then findByCode returns the same state', async () => {
      const token = await seed('hash-a')

      const found = await tokens.findByCode({
        user: USER,
        code: 'hash-a',
        purpose: RECOVERY,
      })

      expect(found?.snapshot()).toMatchObject({
        id: token.id,
        user: USER,
        code: 'hash-a',
        status: TOKEN_STATUS.REQUESTED,
        purpose: RECOVERY,
      })
      expect(found?.snapshot().createdAt).toBeInstanceOf(Date)
    })

    it('findByCode only matches the account it was asked for', async () => {
      await seed('hash-a', OTHER_USER)

      expect(
        await tokens.findByCode({
          user: USER,
          code: 'hash-a',
          purpose: RECOVERY,
        }),
      ).toBeNull()
    })

    it('expireRequested retires only the REQUESTED codes of the account', async () => {
      await seed('hash-a')
      await seed('hash-b', OTHER_USER)

      await tokens.expireRequested(USER, RECOVERY)

      expect(await statusOf('hash-a')).toBe(TOKEN_STATUS.EXPIRED)
      expect(await statusOf('hash-b', OTHER_USER)).toBe(TOKEN_STATUS.REQUESTED)
    })

    it('claim wins once', async () => {
      const token = await seed('hash-a')
      token.redeem(new Date())

      expect(await tokens.claim(token)).toBe(true)
      expect(await tokens.claim(token)).toBe(false)
      expect(await statusOf('hash-a')).toBe(TOKEN_STATUS.VALIDATED)
    })

    it('save writes the status the entity is in', async () => {
      const token = await seed('hash-a')
      const found = await tokens.findByCode({
        user: USER,
        code: 'hash-a',
        purpose: RECOVERY,
      })
      // Lapsed: created long before the instant it is redeemed at.
      found?.redeem(new Date(Date.now() + 60 * 60 * 1000))
      if (found) await tokens.save(found)

      expect(token.id).toBe(found?.id)
      expect(await statusOf('hash-a')).toBe(TOKEN_STATUS.EXPIRED)
    })

    it('spendValidated spends a validated code once, inside the window', async () => {
      const token = await seed('hash-a')
      token.redeem(new Date())
      await tokens.claim(token)
      const criteria = {
        user: USER,
        purpose: RECOVERY,
        validatedSince: new Date(Date.now() - 60 * 1000),
      }

      expect(await tokens.spendValidated(criteria)).toBe(true)
      expect(await tokens.spendValidated(criteria)).toBe(false)
      expect(await statusOf('hash-a')).toBe(TOKEN_STATUS.EXPIRED)
    })

    it('spendValidated ignores a validation older than the window', async () => {
      const token = await seed('hash-a')
      token.redeem(new Date())
      await tokens.claim(token)

      expect(
        await tokens.spendValidated({
          user: USER,
          purpose: RECOVERY,
          validatedSince: new Date(Date.now() + 60 * 1000),
        }),
      ).toBe(false)
      expect(await statusOf('hash-a')).toBe(TOKEN_STATUS.VALIDATED)
    })
  },
)
