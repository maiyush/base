import { describe, expect, it } from 'vitest'

import type { Queryable } from '#core/transaction-context'
import { TransactionContext } from '#core/transaction-context'

/**
 * The current Postgres transaction travels by `AsyncLocalStorage`: inside `run`
 * the repositories see the client; outside, nothing (`domain.md` §6).
 */
describe('TransactionContext', () => {
  const client: Queryable = {
    query: () => Promise.reject(new Error('not used by this spec')),
  }

  it('has no client outside a transaction', () => {
    expect(TransactionContext.currentPgClient()).toBeNull()
  })

  it('hands the client to whoever runs inside, across awaits', async () => {
    const seen = await TransactionContext.run(client, async () => {
      await Promise.resolve()
      return TransactionContext.currentPgClient()
    })

    expect(seen).toBe(client)
    expect(TransactionContext.currentPgClient()).toBeNull()
  })
})
