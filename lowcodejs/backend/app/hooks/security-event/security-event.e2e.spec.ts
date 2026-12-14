import supertest from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { logger } from '#core/logger'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { resetRateLimit } from '#tests/rate-limit-fixtures'
import { seedUserGroup, seedUserWithPassword } from '#tests/user-seed-fixtures'

type WarnCall = { fields: Record<string, unknown>; message: string }

/** The `[security > <event>]` lines written while the test ran. */
function securityLines(warn: ReturnType<typeof vi.spyOn>): WarnCall[] {
  const lines: WarnCall[] = []
  for (const [fields, message] of warn.mock.calls) {
    if (typeof message !== 'string' || !message.startsWith('[security > '))
      continue
    if (typeof fields !== 'object' || fields === null) continue
    lines.push({ fields: Object.fromEntries(Object.entries(fields)), message })
  }
  return lines
}

describe('security events (backend.md §5.5)', () => {
  let warn: ReturnType<typeof vi.spyOn>

  beforeEach(async () => {
    await resetSuite()
    await resetRateLimit('sign-in-account')
    warn = vi.spyOn(logger, 'warn')
  })

  afterEach(() => {
    warn.mockRestore()
  })

  it('logs a failed login with the request id and no e-mail in clear', async () => {
    await seedUserWithPassword({ email: 'vitima@example.com' })

    const response = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .send({ email: 'vitima@example.com', password: 'Errada@123' })

    expect(response.statusCode).toBe(401)
    const [line] = securityLines(warn)
    expect(line?.message).toBe('[security > login-failed]')
    expect(line?.fields).toMatchObject({
      event: 'login-failed',
      actorId: null,
      route: '/authentication/sign-in',
    })
    expect(typeof line?.fields.requestId).toBe('string')
    expect(JSON.stringify(line?.fields)).not.toContain('vitima@example.com')
  })

  it('logs an authorization denial with the actor id', async () => {
    const outsider = await createOutsider()

    const response = await supertest(kernel.server)
      .get('/users/paginated')
      .set('Cookie', outsider.cookies)

    expect(response.statusCode).toBe(403)
    const [line] = securityLines(warn)
    expect(line?.message).toBe('[security > policy-denied]')
    expect(typeof line?.fields.actorId).toBe('string')
    expect(line?.fields.route).toBe('/users/paginated')
  })

  it('logs a password change, and nothing for a profile edit without it', async () => {
    const { cookies, user } = await createAuthenticatedUser({
      password: 'password123',
    })

    const edit = await supertest(kernel.server)
      .put('/profile')
      .set('Cookie', cookies)
      .send({ name: 'Outro Nome', email: user.email })
    expect(edit.statusCode).toBe(200)
    expect(securityLines(warn)).toEqual([])

    const change = await supertest(kernel.server)
      .put('/profile')
      .set('Cookie', cookies)
      .send({
        name: 'Outro Nome',
        email: user.email,
        allowPasswordChange: true,
        currentPassword: 'password123',
        newPassword: 'NovaSenha@123',
      })
    expect(change.statusCode).toBe(200)

    const [line] = securityLines(warn)
    expect(line?.message).toBe('[security > password-changed]')
    expect(line?.fields.actorId).toBe(user._id)
    expect(JSON.stringify(line?.fields)).not.toContain('NovaSenha@123')
  })

  it('logs a role change and a password change made by an administrator', async () => {
    const { cookies, user, permissions } = await createAuthenticatedUser()
    const group = await seedUserGroup({
      name: 'Customer',
      slug: 'customer',
      permissions,
    })

    const response = await supertest(kernel.server)
      .patch(`/users/${user._id}`)
      .set('Cookie', cookies)
      .send({ group: group._id.toString(), password: 'S3nha@123A' })

    expect(response.statusCode).toBe(200)
    const lines = securityLines(warn)
    expect(lines.map((line) => line.message)).toEqual([
      '[security > password-changed]',
      '[security > role-changed]',
    ])
    expect(lines[1]?.fields).toMatchObject({
      actorId: user._id,
      target: user._id,
    })
  })
})
