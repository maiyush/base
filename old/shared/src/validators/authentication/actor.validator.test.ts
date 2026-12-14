import { describe, expect, it } from 'vitest'

import { ActorValidator } from './actor.validator.js'

const OID = 'aaaaaaaaaaaaaaaaaaaaaaaa'

describe('ActorValidator', () => {
  it('accepts the claims of a session', () => {
    expect(
      ActorValidator.parse({
        id: OID,
        email: 'ana@exemplo.com',
        roles: ['MASTER'],
        locale: 'es',
      }),
    ).toEqual({
      id: OID,
      email: 'ana@exemplo.com',
      roles: ['MASTER'],
      locale: 'es',
    })
  })

  it('refuses a role or a locale outside the lists', () => {
    const roleError = ActorValidator.safeParse({
      id: OID,
      email: 'ana@exemplo.com',
      roles: ['ROOT'],
      locale: 'pt-BR',
    })
    const localeError = ActorValidator.safeParse({
      id: OID,
      email: 'ana@exemplo.com',
      roles: ['REGISTERED'],
      locale: 'fr',
    })

    expect(roleError.success).toBe(false)
    expect(localeError.success).toBe(false)
  })

  it('refuses claims without the user id', () => {
    const error = ActorValidator.safeParse({
      email: 'ana@exemplo.com',
      roles: ['REGISTERED'],
      locale: 'pt-BR',
    })

    expect(error.success).toBe(false)
  })
})
