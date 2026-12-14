import { describe, expect, it } from 'vitest'

import {
  AdministratorUserCreateValidator,
  AdministratorUserUpdateValidator,
} from './users.validator.js'

const OID = 'aaaaaaaaaaaaaaaaaaaaaaaa'

describe('users validators', () => {
  it('create lowercases the e-mail and keeps the extra groups optional', () => {
    expect(
      AdministratorUserCreateValidator.parse({
        name: ' Ana ',
        email: 'Ana@Exemplo.com',
        group: OID,
        password: 'Aa1@aaaa',
      }),
    ).toEqual({
      name: 'Ana',
      email: 'ana@exemplo.com',
      group: OID,
      password: 'Aa1@aaaa',
    })
  })

  it('create refuses a weak password', () => {
    expect(() =>
      AdministratorUserCreateValidator.parse({
        name: 'Ana',
        email: 'ana@exemplo.com',
        group: OID,
        password: 'fraca',
      }),
    ).toThrow()
  })

  it('update reads the id from params and every body field is optional', () => {
    expect(
      AdministratorUserUpdateValidator.parse({
        params: { _id: OID },
        body: { status: 'INACTIVE' },
      }),
    ).toEqual({ params: { _id: OID }, body: { status: 'INACTIVE' } })
  })
})
