import { USER_STATUS } from '@lowcodejs/shared'
import type { User as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'
import { BASE_LOCALE, LOCALES } from '#core/i18n'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const USER_MODEL = ModelRegistry.defineModel<Core>({
  name: 'User',
  collection: 'users',
  scoped: false,
  softDelete: true,
  fields: {
    name: { kind: 'string', required: true },
    email: { kind: 'string', required: true },
    // `hidden` is the only barrier: the response comes out with `additionalProperties:
    // true`, so whatever is in the entity reaches the wire. Whoever needs the
    // hash (sign-in, profile/update) reads the raw document with `includeHidden`.
    password: { kind: 'string', required: true, hidden: true },
    // The e-mail asked for and not yet confirmed (`backend.md` §5.7 item 7).
    // Hidden like the hash: it is the owner's and the confirmation's business,
    // never a field of the response. No migration: an account stored before reads `null`.
    pendingEmail: { kind: 'string', hidden: true },
    status: {
      kind: 'string',
      default: USER_STATUS.INACTIVE,
      enum: Object.values(USER_STATUS),
    },
    group: { kind: 'objectId', ref: 'UserGroup' },
    groups: { kind: 'array', of: { kind: 'objectId', ref: 'UserGroup' } },
    notificationsEnabled: { kind: 'boolean', default: true },
    sessionVersion: { kind: 'number', default: 0 },
    // Expand: the default covers the account stored before the field (migration 82
    // stores pt-BR on it) and the one created by the previous image during the deploy.
    locale: { kind: 'string', default: BASE_LOCALE, enum: [...LOCALES] },
    // Values of the metadata groups, by group slug and field slug. No migration:
    // an account stored before the key reads the default `{}`.
    metadata: {
      kind: 'mixed',
      default: (): Record<string, unknown> => ({}),
    },
  },
  indexes: [
    { keys: { email: 1, trashed: 1 } },
    { keys: { email: 1 }, options: { unique: true, name: 'email_unique' } },
  ],
})
