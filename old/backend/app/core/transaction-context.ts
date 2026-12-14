import { AsyncLocalStorage } from 'node:async_hooks'

import type { QueryResult, QueryResultRow } from 'pg'

/** What executes SQL: the pool, or the client of the current transaction. */
export type Queryable = {
  query<R extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<R>>
}

/**
 * The current Postgres transaction, through `AsyncLocalStorage` like the environment
 * scope in `tenant-scope.ts`: the client with `BEGIN` open. Two or more repositories read
 * it (`domain.md` §6, `architecture.md` §3); whoever opens and closes the transaction is
 * `TransactionScope` (`repositories/shared/data-transaction.ts`). Outside a transaction,
 * `null`, and the operation uses the pool. Mongo has no transaction here (decision #69):
 * a standalone `mongod` refuses it.
 */
export class TransactionContext {
  private static readonly clients = new AsyncLocalStorage<Queryable>()

  /** The client of the current transaction, or `null` outside one. */
  static currentPgClient(): Queryable | null {
    return TransactionContext.clients.getStore() ?? null
  }

  /** Runs `cb` with `client` as the current transaction. */
  static run<T>(client: Queryable, cb: () => Promise<T>): Promise<T> {
    return TransactionContext.clients.run(client, cb)
  }
}
