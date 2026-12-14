import { AI_ACCESS_SCOPE } from '@lowcodejs/shared'
import type { AiAccess as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

/**
 * Agent access credential to ONE board of ONE environment.
 *
 * `scoped: true`: the credential is born tied to the plane the board lives in and the
 * lookup by `tokenHash` already comes out filtered by the request plane. The MCP client
 * sends `X-Workspace` (it goes in the copied command), the global hook pins the plane
 * before the credential is resolved, and a credential of another plane
 * is simply not found — `null` (installation) only matches `null`.
 *
 * **The secret is never stored.** We keep only its sha256. The lookup is by
 * hash, so there is no variable-time comparison to protect. `tokenPrefix` is
 * only so the screen can say "this is credential such-and-such" without revealing anything.
 */
export const AI_ACCESS_MODEL = ModelRegistry.defineModel<Core>({
  name: 'AiAccess',
  collection: 'ai-accesses',
  scoped: true,
  softDelete: true,
  fields: {
    /**
     * The owner. The agent acts AS them: `request.actor` is built from here,
     * so everything the agent does shows up with the human's authorship, with no AI
     * mark anywhere. It was an explicit requirement.
     */
    user: { kind: 'objectId', required: true, ref: 'User' },
    /** A credential reaches one table and no other. */
    table: { kind: 'objectId', required: true, ref: 'Table' },
    label: { kind: 'string', required: true },
    tokenHash: { kind: 'string', required: true },
    tokenPrefix: { kind: 'string', required: true },
    /**
     * It never includes removal. There is no delete scope in the enum — the absence is the
     * guarantee, not a check someone may forget to do.
     */
    scopes: {
      kind: 'array',
      required: true,
      of: { kind: 'string', enum: Object.values(AI_ACCESS_SCOPE) },
      default: () => [
        AI_ACCESS_SCOPE.KANBAN_READ,
        AI_ACCESS_SCOPE.KANBAN_WRITE,
      ],
    },
    expiresAt: { kind: 'date', required: true },
    revokedAt: { kind: 'date', default: null },
    lastUsedAt: { kind: 'date', default: null },
    usageCount: { kind: 'number', default: 0 },
    createdBy: { kind: 'objectId', ref: 'User', default: null },
  },
  indexes: [
    // Every MCP request resolves by hash. Without a unique index it would be a collection scan
    // on the hottest route of the feature — and the unique index also prevents two
    // credentials from colliding on the same secret.
    { keys: { tokenHash: 1 }, options: { unique: true } },
    // The screen lists the credentials of a board.
    { keys: { table: 1, revokedAt: 1 } },
    // Cleanup: 30 days after expiring, the document leaves on its own. It does not replace
    // the `expiresAt` check on resolve — Mongo's TTL runs every 60s and
    // is no guarantee of punctuality.
    {
      keys: { expiresAt: 1 },
      options: { expireAfterSeconds: 60 * 60 * 24 * 30 },
    },
  ],
})
