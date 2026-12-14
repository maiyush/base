import { TABLE_STYLE, AI_ACCESS_SCOPE } from '@lowcodejs/shared'
import type { Table, ValueOf } from '@lowcodejs/shared'

import type { Either } from '#core/either'
import { left, right } from '#core/either'

import type {
  AiAccessIssueError,
  AiAccessRevokeError,
  AiAccessUseError,
} from './ai-access.errors'

export type AiAccessScope = ValueOf<typeof AI_ACCESS_SCOPE>

export type AiAccessProps = {
  readonly id: string
  /** The owner: the agent acts as this user. */
  readonly user: string
  readonly table: string
  readonly label: string
  /** sha256 of the secret. The plain secret never reaches the record. */
  readonly tokenHash: string
  /** The visible start of the secret, so the screen can tell credentials apart. */
  readonly tokenPrefix: string
  readonly scopes: ReadonlyArray<AiAccessScope>
  readonly expiresAt: Date
  revokedAt: Date | null
  readonly lastUsedAt: Date | null
  readonly usageCount: number
  readonly createdBy: string | null
  readonly trashed: boolean
  readonly createdAt: Date | null
  readonly updatedAt: Date | null
}

/** The board a credential is issued for, as the issue rule reads it. */
export type AiAccessBoard = {
  readonly id: string
  readonly trashed: boolean
  readonly style: Table['style']
}

/** What a new credential is born with; the rest takes the stored defaults. */
export type AiAccessIssueInput = {
  readonly id: string
  readonly user: string
  readonly table: AiAccessBoard
  readonly label: string
  readonly tokenHash: string
  readonly tokenPrefix: string
  readonly expiresAt: Date
  readonly createdBy: string
}

/** The fact a revocation returns: which credential, and since when. */
export type AiAccessRevoked = {
  readonly id: string
  readonly revokedAt: Date
}

/**
 * An agent credential: a secret (kept as its hash) that lets an MCP client act
 * as its owner on ONE Kanban board, until it expires or is revoked. The rules
 * of the credential itself live here; persistence is the `AiAccessRepository`
 * and the secret itself comes from the `AiAccessService`.
 */
export class AiAccess {
  private constructor(private readonly props: AiAccessProps) {}

  /**
   * Issues a credential for a board. A trashed board would give a credential
   * born dead (the MCP reads only live tables), and every tool of the catalog
   * speaks of board, column and card: outside a Kanban the agent would read a
   * truncated list and move "cards" along a column that does not exist.
   *
   * **No removal scope, and that absence is the guarantee**: the credential is
   * born with the read and write scopes, never more.
   */
  static issue(
    input: AiAccessIssueInput,
  ): Either<AiAccessIssueError, AiAccess> {
    if (input.table.trashed) return left({ code: 'AI_ACCESS_TABLE_TRASHED' })
    if (input.table.style !== TABLE_STYLE.KANBAN)
      return left({ code: 'AI_ACCESS_TABLE_NOT_KANBAN' })

    return right(
      new AiAccess({
        id: input.id,
        user: input.user,
        table: input.table.id,
        label: input.label,
        tokenHash: input.tokenHash,
        tokenPrefix: input.tokenPrefix,
        scopes: [AI_ACCESS_SCOPE.KANBAN_READ, AI_ACCESS_SCOPE.KANBAN_WRITE],
        expiresAt: input.expiresAt,
        revokedAt: null,
        lastUsedAt: null,
        usageCount: 0,
        createdBy: input.createdBy,
        trashed: false,
        createdAt: null,
        updatedAt: null,
      }),
    )
  }

  /** Rehydration by the repository: the stored data already passed the rules. */
  static restore(props: AiAccessProps): AiAccess {
    return new AiAccess({ ...props })
  }

  /**
   * Revokes at `at`. A credential already revoked stays as it was: revoking is
   * a one-way door, and the first instant is the one that counts.
   */
  revoke(at: Date): Either<AiAccessRevokeError, AiAccessRevoked> {
    if (this.props.revokedAt) return left({ code: 'AI_ACCESS_ALREADY_REVOKED' })
    this.props.revokedAt = at
    return right({ id: this.props.id, revokedAt: at })
  }

  /**
   * Can the credential act at `now`? Revoked or expired, no. The expiry is
   * inclusive: at `expiresAt` itself the credential is already dead.
   */
  usableAt(now: Date): Either<AiAccessUseError, AiAccess> {
    if (this.props.revokedAt) return left({ code: 'AI_ACCESS_REVOKED' })
    if (this.props.expiresAt.getTime() <= now.getTime())
      return left({ code: 'AI_ACCESS_EXPIRED' })
    return right(this)
  }

  get id(): string {
    return this.props.id
  }

  get user(): string {
    return this.props.user
  }

  get table(): string {
    return this.props.table
  }

  snapshot(): Readonly<AiAccessProps> {
    return { ...this.props }
  }
}
