import { createHash, randomBytes } from 'node:crypto'

import { USER_STATUS } from '@lowcodejs/shared'
import type { AiAccessResolution } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { AiAccessRepository } from '#repositories/ai-access/ai-access.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { DateContract } from '#services/date/date.contract'

/** Prefix of the secret: it makes the credential recognizable in a log or a paste. */
const SECRET_PREFIX = 'lcj_'
/** 32 bytes = 256 bits of entropy. base64url so it fits a URL without escaping. */
const SECRET_BYTES = 32
/** How much of the secret the screen may show to identify the credential. */
const PREFIX_VISIBLE = 6

/**
 * A freshly minted secret. The plain `secret` exists **once**, in the answer
 * of the creation, and never again: not in the database, not in a log, not in
 * a listing. Whoever loses it revokes and issues another.
 */
export type AiAccessSecret = {
  readonly secret: string
  readonly tokenHash: string
  readonly tokenPrefix: string
}

/**
 * Agent credentials to a board: the secret and the resolution path.
 *
 * The resolution (the only path that runs without session, cookie or
 * workspace header) has one place, testable without a route
 * (`ai-access.spec.ts`), and the middleware stays a shell. No contract
 * (`solid.md` §2): no I/O of its own, the reads go through the repository and
 * the contracts it is built with. The rules of the credential itself are the
 * `AiAccess` entity's.
 */
@Service()
export default class AiAccessService {
  constructor(
    private readonly users: UserRepository,
    private readonly accesses: AiAccessRepository,
    private readonly date: DateContract,
  ) {}

  private hash(secret: string): string {
    return createHash('sha256').update(secret).digest('hex')
  }

  /** A new secret, its hash (what is stored) and its visible prefix. */
  mint(): AiAccessSecret {
    const secret =
      SECRET_PREFIX + randomBytes(SECRET_BYTES).toString('base64url')

    return {
      secret,
      tokenHash: this.hash(secret),
      tokenPrefix: secret.slice(0, SECRET_PREFIX.length + PREFIX_VISIBLE),
    }
  }

  /**
   * Resolves a secret to owner + credential.
   *
   * Returns `null` for **every** reason of refusal: missing, revoked, expired,
   * trashed, inactive owner. The uniformity is on purpose: telling "does not
   * exist" from "exists but expired" turns the URL into an oracle that confirms
   * valid-but-expired secrets.
   *
   * **Changing the password does NOT drop the credential.** A browser session
   * dies on the change (the user's `sessionVersion` is compared in the cookie);
   * an agent credential does not: it behaves like a personal access token, and
   * revoking is explicit. Deactivating or trashing the owner does drop it, at
   * once.
   */
  async resolve(secret: string): Promise<AiAccessResolution | null> {
    // Without the prefix it is not our secret. Cutting early saves a database
    // round trip per scanning request.
    if (!secret || !secret.startsWith(SECRET_PREFIX)) return null

    const access = await this.accesses.findActiveByTokenHash(this.hash(secret))
    if (!access) return null
    if (access.usableAt(this.date.now()).isLeft()) return null

    // The owner has to keep existing and active. Deactivating a user has to
    // drop their credentials with them, or the agent outlives the human.
    const owner = await this.users.findActiveView(access.user)
    if (!owner) return null
    // `findActiveById` filters only `trashed`: "active" there means "not
    // trashed", not `status: ACTIVE`. Without this line, deactivating the user
    // on the users screen would drop their browser session and leave the AI
    // credential working. The `inactive owner` test covers exactly this.
    if (owner.status !== USER_STATUS.ACTIVE) return null

    return {
      access: { _id: access.id, table: access.table, user: access.user },
      user: owner,
    }
  }

  /** Counts a use. Best effort: a failure here never drops the agent request. */
  async touch(_id: string): Promise<void> {
    // The agent request is already authorized when this runs, and failing to
    // count the use cannot drop the call.
    try {
      await this.accesses.recordUse(_id, this.date.now())
    } catch (error) {
      logger.error({ err: error }, '[ai-access > touch][error]:')
    }
  }
}
