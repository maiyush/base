import { JWT_TYPE, ROLE } from '@lowcodejs/shared'
import type { User } from '@lowcodejs/shared'

import { UserFactory } from '#database/factories/user.factory'
import type { StoredAccount } from '#services/session/session.service'

/**
 * The session as the account routes see it (`SessionContract`), over
 * plain state: `live` holds the accounts whose session still holds, `spent`
 * the refresh tokens already presented, and `revoked` the families dropped.
 */
export class StubSession {
  readonly live = new Map<string, User>()
  readonly spent = new Set<string>()
  readonly revoked: string[] = []

  async currentSessionUser(payload: { sub: string }): Promise<User | null> {
    return this.live.get(payload.sub) ?? null
  }

  async consumeRefreshToken(payload: { jti?: string }): Promise<boolean> {
    const jti = payload.jti ?? ''
    if (this.spent.has(jti)) return false
    this.spent.add(jti)
    return true
  }

  async revokeSessionFamily(accountId: string): Promise<void> {
    this.revoked.push(accountId)
  }
}

/** An account of the browser with its refresh token (`jti` = `refresh-<id>`). */
export function storedAccount(accountId: string): StoredAccount {
  return {
    accountId,
    refreshToken: `refresh-${accountId}`,
    payload: {
      sub: accountId,
      email: `${accountId}@lowcodejs.test`,
      role: ROLE.REGISTERED,
      type: JWT_TYPE.REFRESH,
      jti: `refresh-${accountId}`,
    },
  }
}

/** An account whose session still holds, in `session.live`. */
export function liveAccount(
  session: StubSession,
  accountId: string,
): StoredAccount {
  session.live.set(accountId, UserFactory.makeUser({ _id: accountId }))
  return storedAccount(accountId)
}
