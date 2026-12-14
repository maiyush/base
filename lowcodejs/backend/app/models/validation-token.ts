import { TOKEN_STATUS, TOKEN_PURPOSE } from '@lowcodejs/shared'
import type { ValidationToken as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const VALIDATION_TOKEN_MODEL = ModelRegistry.defineModel<Core>({
  name: 'ValidationToken',
  collection: 'validation-tokens',
  scoped: false,
  softDelete: true,
  fields: {
    user: { kind: 'objectId', required: true, ref: 'User' },
    // The code HMAC (`ValidationTokenService.hashCode`), never the
    // code in clear text.
    code: { kind: 'string', required: true },
    status: {
      kind: 'string',
      required: true,
      default: TOKEN_STATUS.REQUESTED,
      enum: Object.values(TOKEN_STATUS),
    },
    purpose: {
      kind: 'string',
      required: true,
      default: TOKEN_PURPOSE.PASSWORD_RECOVERY,
      enum: Object.values(TOKEN_PURPOSE),
    },
  },
  indexes: [
    { keys: { code: 1, purpose: 1 } },
    // Cleanup: the code is valid for 10 minutes (`validate-code`), and the document stayed
    // forever -- one per recovery request, with the code in clear text. One
    // day after being created it leaves on its own, way beyond any use.
    { keys: { createdAt: 1 }, options: { expireAfterSeconds: 60 * 60 * 24 } },
  ],
})
