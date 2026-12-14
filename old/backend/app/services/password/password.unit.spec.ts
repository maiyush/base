import { describe, expect, it } from 'vitest'

import { PasswordContract } from './password.contract'
import { PasswordFake } from './password.fake'

describe('PasswordFake', () => {
  it('honors the contract: it is a PasswordContract', () => {
    expect(new PasswordFake()).toBeInstanceOf(PasswordContract)
  })

  it('the hash only matches the password that generated it', async () => {
    const password = new PasswordFake()

    const hashed = await password.hash('Senha!Forte123')

    expect(hashed).not.toBe('Senha!Forte123')
    expect(await password.compare('Senha!Forte123', hashed)).toBe(true)
    expect(await password.compare('outra', hashed)).toBe(false)
  })
})
