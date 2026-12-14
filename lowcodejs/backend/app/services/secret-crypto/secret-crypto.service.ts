import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'

import { SecretCryptoBase } from './secret-crypto.base'
import { SecretCryptoContract } from './secret-crypto.contract'

/**
 * Encrypts the secret fields with the installation key.
 *
 * The key comes from `PASSWORDS_ENCRYPTION_KEY`, required at boot. The name is from the
 * time when only the passwords vault encrypted, and it stayed: renaming the variable
 * would make every already stored vault of every installation unreadable, which is exactly
 * what this class exists to avoid. The read also tries
 * `PASSWORDS_ENCRYPTION_KEY_PREVIOUS` while it exists (migration 81
 * transition).
 */
@Service()
export default class SecretCryptoService
  extends SecretCryptoBase
  implements SecretCryptoContract
{
  encrypt(plain: string, context: string): string
  encrypt(plain: string | null, context: string): string | null
  encrypt(plain: string | null | undefined, context: string): string | null {
    if (plain === null || plain === undefined) return null
    return this.seal(plain, context)
  }

  decrypt(stored: string | null | undefined, context: string): string | null {
    const opened = this.unseal(stored, context)
    if (opened !== null) return opened

    // Absent and corrupted arrive here the same way, and only the second deserves
    // a log. The `context` says which field it is; the value, never.
    if (typeof stored === 'string' && this.isSealed(stored)) {
      logger.error(
        `[secret-crypto] valor ilegível em "${context}": chave trocada ou dado adulterado. O campo responde vazio.`,
      )
    }

    return null
  }
}
