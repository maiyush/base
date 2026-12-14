import { describe, expect, it } from 'vitest'

import {
  AuthenticationSessionRequestCodeValidator,
  AuthenticationSessionResetPasswordValidator,
  AuthenticationSessionSignInValidator,
  AuthenticationSessionSignUpValidator,
  AuthenticationSessionValidateCodeValidator,
} from './sessions.validator.js'
import { validationOptions } from '../../validator.js'
import type { z } from '../../validator.js'

class Probe {
  /** The messages of a parse that failed; `[]` when it passed. */
  static messagesOf(schema: z.ZodType, data: unknown): string[] {
    const result = schema.safeParse(data, validationOptions('pt-BR'))
    if (result.success) return []
    return result.error.issues.map((issue) => issue.message)
  }
}

describe('authentication validators', () => {
  it('sign-in lowercases the e-mail and keeps the password as typed', () => {
    expect(
      AuthenticationSessionSignInValidator.parse({
        email: ' Ana@Exemplo.COM ',
        password: ' segredo ',
      }),
    ).toEqual({ email: 'ana@exemplo.com', password: 'segredo' })
  })

  it('sign-in reports the missing fields in Portuguese', () => {
    const messages = Probe.messagesOf(AuthenticationSessionSignInValidator, {
      email: '',
      password: '',
    })

    expect(messages).toHaveLength(2)
    expect(messages.every((message) => message.startsWith('Informe'))).toBe(
      true,
    )
  })

  it('request-code refuses an e-mail out of shape', () => {
    const messages = Probe.messagesOf(
      AuthenticationSessionRequestCodeValidator,
      { email: 'ana@' },
    )

    expect(messages).toHaveLength(1)
  })

  it('sign-up does not read a confirmation the screen keeps to itself', () => {
    expect(
      AuthenticationSessionSignUpValidator.parse({
        name: 'Ana',
        email: 'ana@exemplo.com',
        password: 'Aa1@aaaa',
        confirmPassword: 'Aa1@aaaa',
      }),
    ).toEqual({ name: 'Ana', email: 'ana@exemplo.com', password: 'Aa1@aaaa' })
  })

  it('validate-code scopes the code to the e-mail', () => {
    const messages = Probe.messagesOf(
      AuthenticationSessionValidateCodeValidator,
      { code: '123456' },
    )

    expect(messages).toHaveLength(1)
  })

  it('reset-password refuses a 7 character password', () => {
    const messages = Probe.messagesOf(
      AuthenticationSessionResetPasswordValidator,
      {
        password: 'Aa1@aaa',
      },
    )

    expect(messages).toHaveLength(1)
  })
})
