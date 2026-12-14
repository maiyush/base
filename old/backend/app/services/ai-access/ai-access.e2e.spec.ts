import { TABLE_STYLE, USER_STATUS } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { AiAccess } from '#domain/ai-access/ai-access.entity'
import AiAccessMongoRepository from '#repositories/ai-access/ai-access.mongo.repository'
import type { AiAccessRepository } from '#repositories/ai-access/ai-access.repository'
import { stores } from '#tests/stores-fixtures'

import AiAccessService from './ai-access.service'

/**
 * `.spec.ts` (not `.unit.spec.ts`) to land in the e2e suite, the only one with
 * a real Mongo, for the same reason as `socket-auth.spec.ts`. What is tested
 * here is the resolution path of the credential, which runs without session,
 * cookie or workspace header. It is the only point of the system where a raw
 * string becomes `request.user`, so it has its own test.
 */
describe('AiAccessService', () => {
  let service: AiAccessService
  let accesses: AiAccessRepository
  let ownerId: string
  let tableId: string

  const issue = async (
    overrides: Partial<{ expiresInDays: number; user: string }> = {},
  ): Promise<{ secret: string; id: string }> => {
    const { secret, tokenHash, tokenPrefix } = service.mint()
    const issued = AiAccess.issue({
      id: accesses.nextId(),
      user: overrides.user ?? ownerId,
      table: { id: tableId, trashed: false, style: TABLE_STYLE.KANBAN },
      label: 'Claude no board',
      tokenHash,
      tokenPrefix,
      expiresAt: new Date(
        Date.now() + (overrides.expiresInDays ?? 90) * 24 * 60 * 60 * 1000,
      ),
      createdBy: ownerId,
    })
    if (issued.isLeft()) throw new Error(issued.value.code)
    await accesses.create(issued.value)
    return { secret, id: issued.value.id }
  }

  beforeEach(async () => {
    await stores.aiAccesses.collection().deleteMany({})
    await stores.users.collection().deleteMany({})

    service = getInstanceByToken<AiAccessService>(AiAccessService)
    accesses = getInstanceByToken<AiAccessRepository>(AiAccessMongoRepository)

    const owner = await stores.users.create({
      name: 'Dona do board',
      email: `dona-${Date.now()}@example.com`,
      password: 'hash-irrelevante',
      status: USER_STATUS.ACTIVE,
    })
    ownerId = owner._id.toString()
    tableId = new ObjectId().toString()
  })

  describe('mint', () => {
    it('stores only the hash of the secret it returns once', async () => {
      const { secret, id } = await issue()

      expect(secret.startsWith('lcj_')).toBe(true)
      expect(secret.length).toBeGreaterThan(40)

      // The whole document, serialized, cannot hold the secret.
      const doc = await stores.aiAccesses.collection().findOne({ _id: id })
      expect(JSON.stringify(doc)).not.toContain(secret)
      expect(doc?.tokenHash).not.toBe(secret)
      expect(doc?.tokenHash).toHaveLength(64) // sha256 hex
      expect(secret.startsWith(doc?.tokenPrefix)).toBe(true)
    })

    it('mints a different secret on every call', () => {
      expect(service.mint().secret).not.toBe(service.mint().secret)
    })
  })

  describe('resolve', () => {
    it('accepts a valid secret and returns the owner', async () => {
      const { secret, id } = await issue()

      const resolved = await service.resolve(secret)

      expect(resolved).not.toBeNull()
      expect(resolved?.access).toEqual({
        _id: id,
        table: tableId,
        user: ownerId,
      })
      expect(String(resolved?.user._id)).toBe(ownerId)
    })

    // The uniformity is the point: if one reason answered differently from
    // another, the URL would become an oracle that confirms a valid-but-expired
    // secret.
    it.each([
      ['missing', async (): Promise<string> => 'lcj_naoexisteesse'],
      [
        'revoked',
        async function (this: void): Promise<string> {
          const { secret, id } = await issue()
          await stores.aiAccesses
            .collection()
            .updateOne({ _id: id }, { $set: { revokedAt: new Date() } })
          return secret
        },
      ],
      [
        'expired',
        async function (this: void): Promise<string> {
          const { secret, id } = await issue()
          await stores.aiAccesses
            .collection()
            .updateOne(
              { _id: id },
              { $set: { expiresAt: new Date(Date.now() - 1000) } },
            )
          return secret
        },
      ],
      [
        'trashed',
        async function (this: void): Promise<string> {
          const { secret, id } = await issue()
          await stores.aiAccesses
            .collection()
            .updateOne({ _id: id }, { $set: { trashed: true } })
          return secret
        },
      ],
      [
        'with an inactive owner',
        async function (this: void): Promise<string> {
          const { secret } = await issue()
          await stores.users
            .collection()
            .updateOne(
              { _id: ownerId },
              { $set: { status: USER_STATUS.INACTIVE } },
            )
          return secret
        },
      ],
      [
        'with a trashed owner',
        async function (this: void): Promise<string> {
          const { secret } = await issue()
          await stores.users
            .collection()
            .updateOne({ _id: ownerId }, { $set: { trashed: true } })
          return secret
        },
      ],
    ])('refuses a credential %s, always with null', async (_name, prepare) => {
      const secret = await prepare()
      await expect(service.resolve(secret)).resolves.toBeNull()
    })

    it('refuses a string without the prefix', async () => {
      for (const value of [
        '',
        'qualquer-coisa',
        'Bearer abc',
        'lcj-sem-underline',
      ]) {
        await expect(service.resolve(value)).resolves.toBeNull()
      }
    })

    it('a secret does not resolve the credential of another', async () => {
      const a = await issue()
      const b = await issue()

      const resolved = await service.resolve(a.secret)
      expect(resolved?.access._id).toBe(a.id)
      expect(resolved?.access._id).not.toBe(b.id)
    })

    it('a revoked credential stops resolving', async () => {
      const { secret, id } = await issue()
      await expect(service.resolve(secret)).resolves.not.toBeNull()

      const access = await accesses.findOwned({
        id,
        table: tableId,
        user: ownerId,
      })
      if (!access) throw new Error('issued credential not found')
      access.revoke(new Date())
      await accesses.saveRevocation(access)

      await expect(service.resolve(secret)).resolves.toBeNull()
    })
  })

  describe('touch', () => {
    it('counts the use without dropping anything', async () => {
      const { id } = await issue()

      await service.touch(id)
      await service.touch(id)

      const doc = await stores.aiAccesses.collection().findOne({ _id: id })
      expect(doc?.usageCount).toBe(2)
      expect(doc?.lastUsedAt).toBeInstanceOf(Date)
    })

    it('does not throw on a missing id', async () => {
      const ghost = new ObjectId().toString()
      await expect(service.touch(ghost)).resolves.toBeUndefined()
    })
  })
})
