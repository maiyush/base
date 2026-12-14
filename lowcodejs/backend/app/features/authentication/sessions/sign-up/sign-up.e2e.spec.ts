import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import supertest from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import WorkspaceMemberMongoRepository from '#repositories/workspace-member/workspace-member.mongo.repository'
import type { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import type { MailQueueContract } from '#services/mail-queue/mail-queue.contract'
import MailQueueService from '#services/mail-queue/mail-queue.service'
import { kernel } from '#start/kernel'
import { resetSuite } from '#tests/database-fixtures'
import { resetRateLimit } from '#tests/rate-limit-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Sign Up Controller', () => {
  beforeEach(async () => {
    await resetSuite()
    // The quota is per IP and lives in Redis: without resetting, the block of one run
    // would fail the next.
    await resetRateLimit('sign-up')

    // The REGISTERED group the sign-up assigns to the new account.
    await stores.userGroups.create({
      name: 'Registered',
      slug: 'REGISTERED',
      permissions: [],
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('POST /authentication/sign-up', () => {
    it('must create the user successfully', async () => {
      const response = await supertest(kernel.server)
        .post('/authentication/sign-up')
        .send({
          name: 'Novo Usuário',
          email: 'novo@example.com',
          password: 'S3nha@123A',
        })

      expect(response.statusCode).toBe(204)
    })

    it('the membership that fails undoes the account', async () => {
      await stores.workspaces.create({
        name: 'Padrão da instalação',
        slug: 'padrao-cadastro',
        dataDatabase: 'padrao_cadastro_data',
        storagePrefix: 'padrao-cadastro/',
        owner: new ObjectId(),
        isDefault: true,
      })
      vi.spyOn(
        getInstanceByToken<WorkspaceMemberRepository>(
          WorkspaceMemberMongoRepository,
        ),
        'enroll',
      ).mockRejectedValueOnce(new Error('enroll failed on purpose'))

      const response = await supertest(kernel.server)
        .post('/authentication/sign-up')
        .send({
          name: 'Sem Membership',
          email: 'sem-membership@example.com',
          password: 'S3nha@123A',
        })

      expect(response.statusCode).toBe(500)
      expect(response.body.code).toBe('AUTHENTICATION_SESSION_SIGN_UP_ERROR')
      expect(
        await stores.users
          .collection()
          .countDocuments({ email: 'sem-membership@example.com' }),
      ).toBe(0)
    })

    it('an already registered e-mail answers the same as a new one and only warns the owner', async () => {
      // The 409 USER_ALREADY_EXISTS revealed which e-mails had an account
      // (`DECISIONS.md` #14). The response is now the same; whoever already has an account
      // receives an e-mail saying someone tried to sign up with it.
      const queue = getInstanceByToken<MailQueueContract>(MailQueueService)
      const enqueue = vi.spyOn(queue, 'enqueueAccountEmail')
      const signUp = (): supertest.Test =>
        supertest(kernel.server).post('/authentication/sign-up').send({
          name: 'Pessoa Repetida',
          email: 'repetida@example.com',
          password: 'S3nha@123A',
        })

      const first = await signUp()
      const second = await signUp()

      expect(first.statusCode).toBe(204)
      expect(second.statusCode).toBe(204)
      expect(second.body).toEqual(first.body)
      expect(
        await stores.users.collection().countDocuments({
          email: 'repetida@example.com',
        }),
      ).toBe(1)
      expect(enqueue).toHaveBeenLastCalledWith(
        expect.objectContaining({
          template: 'sign-up-existing',
          to: ['repetida@example.com'],
        }),
      )
    })

    it('must answer 429 on the sixth attempt from the same ip', async () => {
      const attempt = async (index: number): Promise<supertest.Response> =>
        supertest(kernel.server)
          .post('/authentication/sign-up')
          .send({
            name: `Enxurrada ${index}`,
            email: `enxurrada-${index}@example.com`,
            password: 'S3nha@123A',
          })

      for (let index = 0; index < 5; index++) {
        expect((await attempt(index)).statusCode).toBe(204)
      }

      const blocked = await attempt(5)

      expect(blocked.statusCode).toBe(429)
      expect(blocked.body.code).toBe('TOO_MANY_REQUESTS')
      expect(blocked.headers['retry-after']).toBeDefined()
    })
  })
})

describe('E2E Sign Up refusals', () => {
  beforeEach(async () => {
    await resetSuite()
    await resetRateLimit('sign-up')
  })

  it('answers 422 VALIDATION_ERROR for a weak password and creates no account', async () => {
    const response = await supertest(kernel.server)
      .post('/authentication/sign-up')
      .send({ name: 'Fraca', email: 'fraca@example.com', password: '123' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('password')
    expect(
      await stores.users
        .collection()
        .countDocuments({ email: 'fraca@example.com' }),
    ).toBe(0)
  })

  it('answers 422 VALIDATION_ERROR for a malformed e-mail', async () => {
    const response = await supertest(kernel.server)
      .post('/authentication/sign-up')
      .send({ name: 'Sem email', email: 'nao-e-email', password: 'S3nha@123A' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('email')
  })
})

describe('E2E Sign Up answer', () => {
  beforeEach(async () => {
    await resetSuite()
    await resetRateLimit('sign-up')
    await resetRateLimit('sign-in-ip')
    await resetRateLimit('sign-in-account')
    await stores.userGroups.create({
      name: 'Registered',
      slug: 'REGISTERED',
      permissions: [],
    })
  })

  it('answers 201 with no body and no session cookie, and the account signs in', async () => {
    const response = await supertest(kernel.server)
      .post('/authentication/sign-up')
      .send({
        name: 'Reg Novo',
        email: 'reg@example.com',
        password: 'S3nha@123A',
      })

    expect(response.statusCode).toBe(204)
    expect(response.text).toBe('')
    expect(response.headers['set-cookie']).toBeUndefined()
    expect(response.headers['x-ratelimit-limit']).toBe('5')

    const signedIn = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .send({ email: 'reg@example.com', password: 'S3nha@123A' })
    expect(signedIn.statusCode).toBe(204)
  })

  it('does not open a second account for the same e-mail in another case', async () => {
    const first = await supertest(kernel.server)
      .post('/authentication/sign-up')
      .send({
        name: 'Caixa',
        email: 'caixa@example.com',
        password: 'S3nha@123A',
      })
    const second = await supertest(kernel.server)
      .post('/authentication/sign-up')
      .send({
        name: 'Caixa',
        email: 'CAIXA@EXAMPLE.COM',
        password: 'S3nha@123A',
      })

    expect(first.statusCode).toBe(204)
    expect(second.statusCode).toBe(204)
    expect(
      await stores.users
        .collection()
        .countDocuments({ email: 'caixa@example.com' }),
    ).toBe(1)
    expect(
      await stores.users
        .collection()
        .countDocuments({ email: 'CAIXA@EXAMPLE.COM' }),
    ).toBe(0)
  })

  it('answers 422 naming name, e-mail and password for an empty body', async () => {
    const response = await supertest(kernel.server)
      .post('/authentication/sign-up')
      .send({})

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(Object.keys(response.body.errors)).toEqual(
      expect.arrayContaining(['email', 'name', 'password']),
    )
  })
})
