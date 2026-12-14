import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { DateContract } from '#services/date/date.contract'
import DateService from '#services/date/date.service'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { seedErrorLog } from '#tests/logger-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

/** The resolve is an implicit `$set` through the ScopedCollection. */
describe('E2E Error Logs Resolve Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.errorLogs)
  })

  describe('PATCH /error-logs/:id/resolve', () => {
    it('marks the record as resolved with the date', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const id = await seedErrorLog(user._id)

      const response = await supertest(kernel.server)
        .patch(`/error-logs/${id.toHexString()}/resolve`)
        .set('Cookie', cookies)
        .send({ resolved: true })

      expect(response.statusCode).toBe(200)
      expect(response.body.resolved).toBe(true)
      const stored = await stores.errorLogs.collection().findOne({ _id: id })
      expect(stored?.resolved).toBe(true)
      expect(stored?.resolvedAt).toBeInstanceOf(Date)
    })

    it('stamps resolvedAt with the injected clock', async () => {
      const fixed = new Date('2026-01-02T03:04:05.000Z')
      const now = vi
        .spyOn(getInstanceByToken<DateContract>(DateService), 'now')
        .mockReturnValue(fixed)
      const { cookies, user } = await createAuthenticatedUser()
      const id = await seedErrorLog(user._id)

      await supertest(kernel.server)
        .patch(`/error-logs/${id.toHexString()}/resolve`)
        .set('Cookie', cookies)
        .send({ resolved: true })

      const stored = await stores.errorLogs.collection().findOne({ _id: id })
      expect(stored?.resolvedAt).toEqual(fixed)
      now.mockRestore()
    })

    it('404 ERROR_LOG_NOT_FOUND for a non-existent record', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .patch('/error-logs/507f1f77bcf86cd799439011/resolve')
        .set('Cookie', cookies)
        .send({ resolved: true })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('ERROR_LOG_NOT_FOUND')
    })

    it('403 for whoever is neither MASTER nor ADMINISTRATOR', async () => {
      const { user } = await createAuthenticatedUser()
      const id = await seedErrorLog(user._id)
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .patch(`/error-logs/${id.toHexString()}/resolve`)
        .set('Cookie', outsider.cookies)
        .send({ resolved: true })

      expect(response.statusCode).toBe(403)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server)
        .patch('/error-logs/507f1f77bcf86cd799439011/resolve')
        .send({ resolved: true })

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * Reopen and validate the resolution in the API suite (LOG-02): resolving returns the
 * id and the state, reopening clears the date, and an empty body and a malformed id are
 * refused.
 */
describe('E2E Error Logs Resolve and reopen', () => {
  beforeEach(async () => {
    await resetSuite(stores.errorLogs)
  })

  it('resolves, reopens clearing the date, and refuses an empty body and a malformed id', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const id = String(await seedErrorLog(user._id))
    const resolve = (target: string, body: object): supertest.Test =>
      supertest(kernel.server)
        .patch(`/error-logs/${target}/resolve`)
        .set('Cookie', cookies)
        .send(body)
    const show = (): supertest.Test =>
      supertest(kernel.server).get(`/error-logs/${id}`).set('Cookie', cookies)

    const resolved = await resolve(id, { resolved: true })
    const afterResolve = await show()
    await resolve(id, { resolved: false }).expect(200)
    const afterReopen = await show()
    const empty = await resolve(id, {})
    const malformed = await resolve('abc', { resolved: true })
    const showMalformed = await supertest(kernel.server)
      .get('/error-logs/abc')
      .set('Cookie', cookies)

    expect(resolved.body).toEqual({ id, resolved: true })
    expect(afterResolve.body.resolvedAt).toBeTruthy()
    expect(afterReopen.body.resolvedAt ?? null).toBeNull()
    for (const response of [empty, malformed, showMalformed]) {
      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    }
  })
})
