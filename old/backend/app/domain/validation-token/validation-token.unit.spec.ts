import { TOKEN_STATUS, TOKEN_PURPOSE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import type { ValidationTokenStatus } from './validation-token.entity'
import { ValidationToken } from './validation-token.entity'

const NOW = new Date('2026-10-16T12:00:00.000Z')
const MINUTE = 60 * 1000

function stored(
  status: ValidationTokenStatus,
  createdAt: Date = NOW,
): ValidationToken {
  return ValidationToken.restore({
    id: 'token-1',
    user: 'user-1',
    code: 'hash',
    status,
    purpose: TOKEN_PURPOSE.PASSWORD_RECOVERY,
    createdAt,
    updatedAt: createdAt,
  })
}

describe('ValidationToken', () => {
  it('is born REQUESTED, with the hash it was given', () => {
    const token = ValidationToken.create({
      id: 'token-1',
      user: 'user-1',
      code: 'hash',
      purpose: TOKEN_PURPOSE.PASSWORD_RECOVERY,
    })

    expect(token.snapshot()).toMatchObject({
      id: 'token-1',
      user: 'user-1',
      code: 'hash',
      status: TOKEN_STATUS.REQUESTED,
      purpose: TOKEN_PURPOSE.PASSWORD_RECOVERY,
    })
  })

  describe('redeem', () => {
    it('turns a live REQUESTED code VALIDATED', () => {
      const token = stored(
        TOKEN_STATUS.REQUESTED,
        new Date(NOW.getTime() - 9 * MINUTE),
      )

      const result = token.redeem(NOW)

      expect(result.isRight()).toBe(true)
      expect(token.snapshot().status).toBe(TOKEN_STATUS.VALIDATED)
    })

    it('accepts the code exactly at the end of its lifetime', () => {
      const token = stored(
        TOKEN_STATUS.REQUESTED,
        new Date(NOW.getTime() - ValidationToken.LIFETIME_MINUTES * MINUTE),
      )

      expect(token.redeem(NOW).isRight()).toBe(true)
    })

    it('refuses a code already used, and leaves it as it was', () => {
      const token = stored(TOKEN_STATUS.VALIDATED)

      const result = token.redeem(NOW)

      expect(result.isLeft() && result.value.code).toBe(
        'VALIDATION_TOKEN_ALREADY_USED',
      )
      expect(token.snapshot().status).toBe(TOKEN_STATUS.VALIDATED)
    })

    it('refuses an expired code', () => {
      const token = stored(TOKEN_STATUS.EXPIRED)

      const result = token.redeem(NOW)

      expect(result.isLeft() && result.value.code).toBe(
        'VALIDATION_TOKEN_EXPIRED',
      )
    })

    it('expires a code older than its lifetime', () => {
      const token = stored(
        TOKEN_STATUS.REQUESTED,
        new Date(NOW.getTime() - 11 * MINUTE),
      )

      const result = token.redeem(NOW)

      expect(result.isLeft() && result.value.code).toBe(
        'VALIDATION_TOKEN_LAPSED',
      )
      expect(token.snapshot().status).toBe(TOKEN_STATUS.EXPIRED)
    })
  })

  it('validatedSince is the lifetime before now', () => {
    expect(ValidationToken.validatedSince(NOW)).toEqual(
      new Date(NOW.getTime() - 10 * MINUTE),
    )
  })
})
