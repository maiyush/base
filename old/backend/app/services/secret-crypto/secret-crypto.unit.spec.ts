import { createCipheriv, createHash, randomBytes } from 'node:crypto'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { logger } from '#core/logger'
import {
  PUBLISHED_PLACEHOLDER_KEY,
  SecretCryptoBase,
} from '#services/secret-crypto/secret-crypto.base'
import type { SecretCryptoContract } from '#services/secret-crypto/secret-crypto.contract'
import SecretCryptoService from '#services/secret-crypto/secret-crypto.service'
import { Env } from '#start/env'
import { fromContainer } from '#tests/di-fixtures'

/**
 * The encryption of the secret fields: the Senhas (passwords) module vault and the six
 * `Setting` secrets.
 *
 * What these cases guard:
 *
 *  - the AAD ties the ciphertext to the field — moving a value from one field to
 *    another directly in the collection does not hand over the secret;
 *  - the old format (`enc:v1`, SHA-256 key and no AAD) stays
 *    readable: an already stored vault cannot become unreadable because of the upgrade;
 *  - an unreadable value returns `null`, not an exception — a corrupted entry in a
 *    vault of fifty cannot become a 500 of the whole listing.
 */
describe('encryption of the secret fields', () => {
  const original = Env.PASSWORDS_ENCRYPTION_KEY
  const originalPrevious = Env.PASSWORDS_ENCRYPTION_KEY_PREVIOUS

  // The key is read from `Env` on every call, so the container instance
  // (the same production registry, `di-registry`) serves all cases.
  const service = fromContainer<SecretCryptoContract>(SecretCryptoService)

  afterEach(() => {
    Env.PASSWORDS_ENCRYPTION_KEY = original
    Env.PASSWORDS_ENCRYPTION_KEY_PREVIOUS = originalPrevious
    vi.restoreAllMocks()
  })

  /** The `enc:v1` as it was stored: SHA-256 of the secret, GCM without AAD. */
  function sealV1(secret: string, plaintext: string): string {
    const iv = randomBytes(12)
    const cipher = createCipheriv(
      'aes-256-gcm',
      createHash('sha256').update(secret, 'utf8').digest(),
      iv,
    )
    const ciphertext = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ])
    return [
      'enc:v1',
      iv.toString('base64'),
      cipher.getAuthTag().toString('base64'),
      ciphertext.toString('base64'),
    ].join(':')
  }

  it('encrypts and decrypts with the dedicated key', () => {
    Env.PASSWORDS_ENCRYPTION_KEY = 'chave-dedicada-do-cofre'

    const payload = service().encrypt('senha-do-banco', 'setting:LLM_API_KEY')

    expect(payload).not.toBeNull()
    expect(payload).not.toContain('senha-do-banco')
    expect(service().decrypt(payload, 'setting:LLM_API_KEY')).toBe(
      'senha-do-banco',
    )
  })

  it('always writes in the new format', () => {
    Env.PASSWORDS_ENCRYPTION_KEY = 'chave-dedicada-do-cofre'

    expect(service().encrypt('senha', 'setting:LLM_API_KEY')).toMatch(
      /^enc:v2:/,
    )
  })

  // The case the AAD exists to close: whoever writes directly to the collection
  // copied the ciphertext from one field to another and read it decrypted from there.
  it('a ciphertext of one field does not open in another', () => {
    Env.PASSWORDS_ENCRYPTION_KEY = 'chave-dedicada-do-cofre'
    const failure = vi.spyOn(logger, 'error').mockImplementation(() => {})

    const doSmtp = service().encrypt(
      'senha-do-smtp',
      'setting:EMAIL_PROVIDER_PASSWORD',
    )

    expect(service().decrypt(doSmtp, 'setting:STORAGE_SECRET_KEY')).toBeNull()
    expect(service().decrypt(doSmtp, 'setting:EMAIL_PROVIDER_PASSWORD')).toBe(
      'senha-do-smtp',
    )
    expect(failure).toHaveBeenCalled()
  })

  it('the entry of one channel does not open in the context of another', () => {
    Env.PASSWORDS_ENCRYPTION_KEY = 'chave-dedicada-do-cofre'
    vi.spyOn(logger, 'error').mockImplementation(() => {})

    const doCanalA = service().encrypt('senha', 'senhas:canal-a:secret')

    expect(service().decrypt(doCanalA, 'senhas:canal-b:secret')).toBeNull()
    expect(service().decrypt(doCanalA, 'senhas:canal-a:notes')).toBeNull()
    expect(service().decrypt(doCanalA, 'senhas:canal-a:secret')).toBe('senha')
  })

  // Every existing vault is in `enc:v1`, written without any AAD.
  it('reads the old format stored with the dedicated key', () => {
    Env.PASSWORDS_ENCRYPTION_KEY = 'chave-dedicada-do-cofre'
    const antigo = sealV1('chave-dedicada-do-cofre', 'senha-antiga')

    expect(service().decrypt(antigo, 'senhas:canal-a:secret')).toBe(
      'senha-antiga',
    )
  })

  // What the installation encrypted before the current key (the fallback
  // COOKIE_SECRET, or a rotated key) opens through the transition key.
  it('reads what the previous key encrypted, through PASSWORDS_ENCRYPTION_KEY_PREVIOUS', () => {
    Env.PASSWORDS_ENCRYPTION_KEY = 'chave-de-antes'
    const fresh = service().encrypt('senha', 'setting:LLM_API_KEY')
    const antigo = sealV1('chave-de-antes', 'senha-antiga')

    Env.PASSWORDS_ENCRYPTION_KEY = 'chave-dedicada-do-cofre'
    Env.PASSWORDS_ENCRYPTION_KEY_PREVIOUS = 'chave-de-antes'

    expect(service().decrypt(fresh, 'setting:LLM_API_KEY')).toBe('senha')
    expect(service().decrypt(antigo, 'senhas:canal-a:secret')).toBe(
      'senha-antiga',
    )
  })

  // COOKIE_SECRET no longer encrypts: without the transition key, what it
  // sealed no longer opens (and migration 81 leaves it pending).
  it('no longer falls back to COOKIE_SECRET', () => {
    Env.PASSWORDS_ENCRYPTION_KEY = 'chave-dedicada-do-cofre'
    vi.spyOn(logger, 'error').mockImplementation(() => {})

    expect(
      service().decrypt(
        sealV1(Env.COOKIE_SECRET, 'senha'),
        'senhas:canal-a:secret',
      ),
    ).toBeNull()
  })

  /**
   * Before this threw, and the exception went up through `serialize` to the
   * use-case `catch`: one unreadable entry brought down the whole channel listing with
   * 500. The contract already said "returns `null` when decryption fails"; it was the
   * implementation that did not.
   */
  it('an unreadable value returns null instead of throwing', () => {
    Env.PASSWORDS_ENCRYPTION_KEY = 'chave-dedicada-do-cofre'
    const failure = vi.spyOn(logger, 'error').mockImplementation(() => {})
    const stored = service().encrypt('senha', 'setting:LLM_API_KEY')

    Env.PASSWORDS_ENCRYPTION_KEY = 'outra-chave-qualquer'

    expect(service().decrypt(stored, 'setting:LLM_API_KEY')).toBeNull()
    expect(failure).toHaveBeenCalled()
  })

  it('a value tampered in the database returns null', () => {
    Env.PASSWORDS_ENCRYPTION_KEY = 'chave-dedicada-do-cofre'
    vi.spyOn(logger, 'error').mockImplementation(() => {})

    expect(
      service().decrypt('enc:v2:quebrado', 'setting:LLM_API_KEY'),
    ).toBeNull()
    expect(service().decrypt('enc:v9:a:b:c', 'setting:LLM_API_KEY')).toBeNull()
  })

  it('returns a clear value and null as they are', () => {
    Env.PASSWORDS_ENCRYPTION_KEY = 'chave-dedicada-do-cofre'

    expect(
      service().decrypt('senha-legada-em-claro', 'setting:LLM_API_KEY'),
    ).toBe('senha-legada-em-claro')
    expect(service().decrypt(null, 'setting:LLM_API_KEY')).toBeNull()
    expect(service().encrypt(null, 'setting:LLM_API_KEY')).toBeNull()
  })

  // The documented setup kept the published placeholder as the
  // key. The generator now replaces it, and nothing sealed with it may become
  // unreadable when it does.
  it('still opens what the published placeholder sealed after the key changes', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {})
    Env.PASSWORDS_ENCRYPTION_KEY = PUBLISHED_PLACEHOLDER_KEY
    const sealed = service().encrypt('senha-do-smtp', 'setting:SMTP')

    Env.PASSWORDS_ENCRYPTION_KEY = 'chave-nova-gerada-pelo-script'

    expect(service().decrypt(sealed, 'setting:SMTP')).toBe('senha-do-smtp')
    expect(service().encrypt('x', 'setting:SMTP')).not.toBeNull()
    warn.mockRestore()
  })

  /**
   * The migration 81 path: what another key (or `enc:v1`) sealed is
   * re-encrypted with the current one; what is already on the current one is not; what no key
   * opens is left to the operator.
   */
  describe('re-encryption with the current key', () => {
    // The base as the migrations use it, without the container.
    class Material extends SecretCryptoBase {}
    const material = new Material()

    it('re-encrypts what the previous key sealed', () => {
      Env.PASSWORDS_ENCRYPTION_KEY = 'chave-de-antes'
      const antigo = material.seal('senha', 'setting:LLM_API_KEY')

      Env.PASSWORDS_ENCRYPTION_KEY = 'chave-dedicada-do-cofre'
      Env.PASSWORDS_ENCRYPTION_KEY_PREVIOUS = 'chave-de-antes'
      const outcome = material.reseal(antigo, 'setting:LLM_API_KEY')

      expect(outcome.status).toBe('resealed')
      if (outcome.status !== 'resealed') return
      Env.PASSWORDS_ENCRYPTION_KEY_PREVIOUS = undefined
      expect(material.unseal(outcome.value, 'setting:LLM_API_KEY')).toBe(
        'senha',
      )
    })

    it('upgrades the current key enc:v1 to enc:v2', () => {
      Env.PASSWORDS_ENCRYPTION_KEY = 'chave-dedicada-do-cofre'
      const outcome = material.reseal(
        sealV1('chave-dedicada-do-cofre', 'senha'),
        'senhas:canal-a:secret',
      )

      expect(outcome.status).toBe('resealed')
      if (outcome.status !== 'resealed') return
      expect(outcome.value).toMatch(/^enc:v2:/)
    })

    it('does not touch what is already on the current key', () => {
      Env.PASSWORDS_ENCRYPTION_KEY = 'chave-dedicada-do-cofre'
      Env.PASSWORDS_ENCRYPTION_KEY_PREVIOUS = 'chave-de-antes'

      expect(
        material.reseal(
          material.seal('senha', 'setting:LLM_API_KEY'),
          'setting:LLM_API_KEY',
        ),
      ).toEqual({ status: 'current' })
    })

    it('marks as unreadable what no known key opens', () => {
      Env.PASSWORDS_ENCRYPTION_KEY = 'chave-perdida'
      const perdido = material.seal('senha', 'setting:LLM_API_KEY')

      Env.PASSWORDS_ENCRYPTION_KEY = 'chave-dedicada-do-cofre'

      expect(material.reseal(perdido, 'setting:LLM_API_KEY')).toEqual({
        status: 'unreadable',
      })
    })
  })
})
