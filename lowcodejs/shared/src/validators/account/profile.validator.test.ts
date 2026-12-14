import { describe, expect, it } from 'vitest'

import { AccountProfileUpdateValidator } from './profile.validator.js'

describe('profile validator', () => {
  it('keeps the password untouched without the change flag', () => {
    expect(
      AccountProfileUpdateValidator.parse({
        name: 'Ana',
        email: 'Ana@Exemplo.com',
      }),
    ).toEqual({
      name: 'Ana',
      email: 'ana@exemplo.com',
      allowPasswordChange: false,
    })
  })

  it('refuses a new password sent without the change flag', () => {
    expect(() =>
      AccountProfileUpdateValidator.parse({
        name: 'Ana',
        email: 'ana@exemplo.com',
        newPassword: 'Aa1@aaaa',
      }),
    ).toThrow()
  })

  it('requires both passwords when the flag is on', () => {
    expect(() =>
      AccountProfileUpdateValidator.parse({
        name: 'Ana',
        email: 'ana@exemplo.com',
        allowPasswordChange: true,
      }),
    ).toThrow()
  })

  it('takes one of the three languages, and nothing else', () => {
    const base = { name: 'Ana', email: 'ana@exemplo.com' }

    expect(
      AccountProfileUpdateValidator.parse({ ...base, locale: 'es' }),
    ).toMatchObject({ locale: 'es' })
    expect(() =>
      AccountProfileUpdateValidator.parse({ ...base, locale: 'fr' }),
    ).toThrow()
  })
})
