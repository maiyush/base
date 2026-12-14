import { ModelRegistry } from '#core/define-model'
import type { PasswordChannel } from '#extensions/apps/modules/passwords/passwords.types'

/**
 * Definitions of the Passwords module (system DB).
 *
 * - `password_channels`: channels/vaults. Private by default (`private: true`).
 * - `password_entries`: password entries. `secret` and `notes` are stored
 *   ENCRYPTED (see `app/services/secret-crypto/`); the collection only sees
 *   ciphertext.
 *
 * Both are **scoped by environment**. Without that the vault belonged to the whole
 * installation: a `private: false` channel is visible to any authenticated account, and the
 * entries listing returns the decrypted `secret`.
 */

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const PASSWORD_CHANNEL_MODEL = ModelRegistry.defineModel<
  Omit<PasswordChannel, 'entriesCount'>
>({
  name: 'PasswordChannel',
  collection: 'password_channels',
  scoped: true,
  softDelete: false,
  fields: {
    name: { kind: 'string', required: true },
    description: { kind: 'string', default: null },
    private: { kind: 'boolean', default: true },
    owner: { kind: 'objectId', required: true, ref: 'User' },
    members: {
      kind: 'array',
      of: { kind: 'objectId', ref: 'User' },
      default: [],
    },
  },
  indexes: [{ keys: { owner: 1 } }, { keys: { workspace: 1 } }],
})
