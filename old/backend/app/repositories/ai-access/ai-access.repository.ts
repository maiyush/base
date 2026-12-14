import type { AiAccess } from '#domain/ai-access/ai-access.entity'

/**
 * A credential as the board screen lists it. **Never** the `tokenHash`: the
 * hash is not the secret, but it is the only material an offline attempt
 * would have; the screen needs only the prefix to tell credentials apart.
 */
export type AiAccessListItem = {
  _id: string
  label: string
  tokenPrefix: string
  expiresAt: Date
  revokedAt: Date | null
  lastUsedAt: Date | null
  usageCount: number
}

/** A credential reached by its owner on its board, and nobody else. */
export type AiAccessOwnedCriteria = {
  readonly id: string
  readonly table: string
  readonly user: string
}

/**
 * The agent credentials of the current workspace (`domain.md` §5). The
 * collection is scoped: a lookup by hash already comes filtered by the plane
 * of the request, so a credential of another plane is simply not found.
 * Writing paths take and return the `AiAccess` entity; the listing returns
 * the response shape straight from the query. Every read leaves the trash out.
 */
export abstract class AiAccessRepository {
  /** A fresh id for `AiAccess.issue`. */
  abstract nextId(): string

  abstract create(access: AiAccess): Promise<void>

  /** The live credential behind a secret's hash; the unique index resolves it. */
  abstract findActiveByTokenHash(tokenHash: string): Promise<AiAccess | null>

  /**
   * The live credential with that id, on that board, of that owner. Board and
   * owner are not redundant: without them, knowing the id would be enough to
   * reach the credential of another board or of another person.
   */
  abstract findOwned(criteria: AiAccessOwnedCriteria): Promise<AiAccess | null>

  /**
   * Writes the revocation of `access` only while the stored credential is
   * still unrevoked: `false` when another request revoked it first.
   */
  abstract saveRevocation(access: AiAccess): Promise<boolean>

  /**
   * The live credentials of `user` on `table`, newest first. Filtered by owner
   * on purpose: the credential acts as the human, so seeing someone else's list
   * is seeing which agents a colleague works with.
   */
  abstract listOwnedByTable(
    table: string,
    user: string,
  ): Promise<AiAccessListItem[]>

  /**
   * Counts one use at `at`. Atomic on the stored counter, so two concurrent
   * requests of the agent never count one.
   */
  abstract recordUse(id: string, at: Date): Promise<void>
}
