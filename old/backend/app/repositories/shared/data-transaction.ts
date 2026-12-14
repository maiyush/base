import type { Pool, PoolClient } from 'pg'

import { logger } from '#core/logger'
import type { Queryable } from '#core/transaction-context'
import { TransactionContext } from '#core/transaction-context'

/**
 * Opens and closes the Postgres transaction, and picks the executor of the moment.
 * The client of the open transaction travels in `TransactionContext`
 * (`core/transaction-context.ts`), which the repositories read.
 */
export class TransactionScope {
  /** The right executor for the moment: an open transaction, or the pool. */
  static queryableOf(pool: Pool): Queryable {
    return TransactionContext.currentPgClient() ?? pool
  }

  /**
   * A transaction of its own on a pool client: `BEGIN`, the `before` (the DDL advisory
   * lock), the callback with the client in `AsyncLocalStorage`, `COMMIT` — or
   * `ROLLBACK` if something throws. Whoever reuses the current transaction decides that before
   * calling.
   *
   * A ROLLBACK that fails does not hide the original error: with `rollbackLog` it goes
   * to the log, without it, it is swallowed. `mapError` translates the rethrown error. The connection that
   * errored goes back to the pool marked (`release(err)` discards it instead of handing
   * another caller a session in an uncertain state).
   */
  static async withPgTransaction<T>(
    pool: Pool,
    cb: (client: PoolClient) => Promise<T>,
    options: {
      readonly before?: (client: PoolClient) => Promise<unknown>
      readonly rollbackLog?: string
      readonly mapError?: (error: unknown) => unknown
    } = {},
  ): Promise<T> {
    const client = await pool.connect()
    let failed: unknown = null
    try {
      await client.query('BEGIN')
      if (options.before) await options.before(client)
      const result = await TransactionContext.run(client, () => cb(client))
      await client.query('COMMIT')
      return result
    } catch (error) {
      failed = error
      try {
        await client.query('ROLLBACK')
      } catch (rollbackError) {
        if (options.rollbackLog)
          logger.error({ err: rollbackError }, options.rollbackLog)
      }
      if (options.mapError) throw options.mapError(error)
      throw error
    } finally {
      if (failed instanceof Error) client.release(failed)
      else client.release()
    }
  }
}
