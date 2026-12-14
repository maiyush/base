import { createHmac } from 'node:crypto'

import { Service } from 'fastify-decorators'

import { Env } from '#start/env'

/**
 * What is stored and looked up in place of a recovery code. No contract
 * (`solid.md` §2): no I/O of its own. The rules of the code itself are the
 * `ValidationToken` entity's; persistence is the `ValidationTokenRepository`.
 */
@Service()
export default class ValidationTokenService {
  /**
   * HMAC-SHA256 with a server key. A digits-only code falls to offline brute
   * force under an unkeyed hash, so whoever reads the database (a backup, a
   * replica) does not get the code back.
   *
   * The key derives from `COOKIE_SECRET` with its own label: a secret the
   * server already requires, kept apart from the cookie use by the label.
   * Changing the secret only invalidates the live codes, which last 10
   * minutes.
   */
  hashCode(code: string): string {
    const key = createHmac('sha256', Env.COOKIE_SECRET)
      .update('validation-token-code')
      .digest()
    return createHmac('sha256', key).update(code).digest('hex')
  }
}
