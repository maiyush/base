import type { User } from './auth.js'
import type { Base, ValueOf } from './common.js'
import type { Merge } from '../merge.js'
import type { Table } from './table.js'

/**
 * What an agent credential can do.
 *
 * **There is no removal scope, and that absence is the guarantee.** It was a product
 * requirement that the agent never delete a card. Expressing that as the lack of a
 * value in the enum is stronger than a check in some use-case: there is nothing to
 * forget to verify, and granting removal would require changing this, the place where
 * the decision is written.
 */
export const AI_ACCESS_SCOPE = {
  KANBAN_READ: 'KANBAN_READ',
  KANBAN_WRITE: 'KANBAN_WRITE',
} as const

export type AiAccess = Merge<
  Base,
  {
    /** The owner. The agent acts as them, with no AI mark anywhere. */
    user: User
    table: Table
    label: string
    /** sha256 of the secret. The clear secret never touches the database nor a log. */
    tokenHash: string
    /** A visible prefix, only for the screen to identify the credential. */
    tokenPrefix: string
    scopes: Array<ValueOf<typeof AI_ACCESS_SCOPE>>
    expiresAt: Date
    revokedAt: Date | null
    lastUsedAt: Date | null
    usageCount: number
    createdBy: User | null
  }
>

/**
 * The credential that authenticated an agent request, as the MCP handler reads
 * it: the table it reaches and the owner it acts as, both by id.
 */
export type AiAccessCredential = {
  _id: string
  table: string
  user: string
}

/** What resolve returns when the credential is valid. */
export type AiAccessResolution = {
  access: AiAccessCredential
  user: User
}
