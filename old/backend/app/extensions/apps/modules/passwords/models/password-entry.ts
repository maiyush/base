import { ModelRegistry } from '#core/define-model'
import type { PasswordEntry } from '#extensions/apps/modules/passwords/passwords.types'

/**
 * `password_entries`: password entries. `secret` and `notes` are stored
 * ENCRYPTED (see `app/services/secret-crypto/`); the collection only sees
 * ciphertext. Scoped by environment, like the channel.
 */

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const PASSWORD_ENTRY_MODEL = ModelRegistry.defineModel<PasswordEntry>({
  name: 'PasswordEntry',
  collection: 'password_entries',
  scoped: true,
  softDelete: false,
  fields: {
    channel: { kind: 'objectId', required: true, ref: 'PasswordChannel' },
    title: { kind: 'string', required: true },
    username: { kind: 'string', default: null },
    url: { kind: 'string', default: null },
    secret: { kind: 'string', required: true },
    notes: { kind: 'string', default: null },
    author: { kind: 'objectId', required: true, ref: 'User' },
  },
  indexes: [{ keys: { channel: 1 } }, { keys: { workspace: 1 } }],
})
