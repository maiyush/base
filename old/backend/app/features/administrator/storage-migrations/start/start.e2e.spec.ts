import { ROLE, STORAGE_LOCATION } from '@lowcodejs/shared'
import { Queue } from 'bullmq'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import type { RedisContract } from '#services/redis/redis.contract'
import IoredisService from '#services/redis/redis.service'
import { STORAGE_MIGRATION_QUEUE_NAME } from '#services/storage-migration-queue/storage-migration-queue.contract'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Storage Migration Start Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.storages)
  })

  describe('POST /storage/migration/start', () => {
    it('400 NO_FILES_TO_MIGRATE without a file to migrate', async () => {
      // No real job is enqueued here.
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/storage/migration/start')
        .set('Cookie', cookies)
        .send({})

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('NO_FILES_TO_MIGRATE')
    })

    it('quando quatro starts chegam ao mesmo tempo, so um job entra na fila e os outros recebem o mesmo job ou 409', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await stores.storages.create({
        filename: 'a.pdf',
        mimetype: 'application/pdf',
        originalName: 'a.pdf',
        size: 10,
        location: STORAGE_LOCATION.S3,
        owner: user._id,
      })
      const redis = getInstanceByToken<RedisContract>(IoredisService)
      const queue = new Queue(STORAGE_MIGRATION_QUEUE_NAME, {
        connection: redis.createQueueConnection(),
        prefix: redis.queuePrefix(),
      })
      await queue.obliterate({ force: true })
      const send = (): Promise<supertest.Response> =>
        supertest(kernel.server)
          .post('/storage/migration/start')
          .set('Cookie', cookies)
          .send({})

      try {
        const responses = await Promise.all(Array.from({ length: 4 }, send))
        const queued = await queue.getJobs(['active', 'waiting', 'delayed'])

        for (const response of responses)
          expect([200, 201, 202, 409]).toContain(response.statusCode)
        const started = responses.filter((r) => r.statusCode !== 409)
        expect(started.length).toBeGreaterThan(0)
        expect(new Set(started.map((r) => r.body.job_id)).size).toBe(1)
        expect(queued).toHaveLength(1)
      } finally {
        await queue.obliterate({ force: true })
        await queue.close()
      }
    })

    it('403 for whoever is not MASTER', async () => {
      const registered = await createAuthenticatedUserInGroup({
        groupSlug: ROLE.REGISTERED,
        groupName: 'Registered',
        permissionSlugs: [],
        email: 'comum@lowcodejs.test',
      })

      const response = await supertest(kernel.server)
        .post('/storage/migration/start')
        .set('Cookie', registered.cookies)
        .send({})

      expect(response.statusCode).toBe(403)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server)
        .post('/storage/migration/start')
        .send({})

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The migration start in the API suite (MIG-01): only failures with nothing to migrate
 * is also 400 without enqueuing; concurrency out of range and an invalid flag 422.
 */
describe('E2E Storage Migration Start validation', () => {
  beforeEach(async () => {
    await resetSuite(stores.storages)
  })

  it('retry_failed_only with nothing 400 and no job; invalid concurrency and flag 422', async () => {
    const { cookies } = await createAuthenticatedUser()
    const start = (body: object): supertest.Test =>
      supertest(kernel.server)
        .post('/storage/migration/start')
        .set('Cookie', cookies)
        .send(body)

    const retry = await start({ retry_failed_only: true })
    const invalid = [
      await start({ concurrency: 21 }),
      await start({ concurrency: 1.5 }),
      await start({ retry_failed_only: 'talvez' }),
    ]
    const status = await supertest(kernel.server)
      .get('/storage/migration/status')
      .set('Cookie', cookies)

    expect(retry.statusCode).toBe(400)
    expect(retry.body.code).toBe('NO_FILES_TO_MIGRATE')
    for (const response of invalid) {
      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    }
    expect(status.body.data.active_job_id ?? null).toBeNull()
  })
})
