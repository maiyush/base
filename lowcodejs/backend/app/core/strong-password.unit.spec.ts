/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest'

import { strongPassword, z } from '#core/validator'

/**
 * The new password policy (sign-up, create user, reset, change password,
 * setup): at least 8 characters, with uppercase, lowercase, number and
 * special character. The minimum used to be 6.
 */
const validator = z.object({ password: strongPassword() })

function accepts(password: string): boolean {
  return validator.safeParse({ password }).success
}

describe('strongPassword', () => {
  it('rejects a password with fewer than 8 characters', () => {
    expect(accepts('Ab1@xyz')).toBe(false)
  })

  it('accepts an 8-character password with the four classes', () => {
    expect(accepts('Ab1@xyzw')).toBe(true)
  })

  it('rejects a password without a number', () => {
    expect(accepts('Abc@xyzw')).toBe(false)
  })

  it('rejects a password without a letter', () => {
    expect(accepts('1234@567')).toBe(false)
  })
})
