import { DATA_DRIVER, type DataDriver, type Either } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { DataDriverChoice } from '#core/data-driver-choice'
import { TransactionContext } from '#core/transaction-context'
import { SettingRepository } from '#repositories/setting/setting.repository'
import { TransactionScope } from '#repositories/shared/data-transaction'
import { Database } from '#repositories/shared/database'

import { UnitOfWork } from './unit-of-work'

/**
 * The internal `left` signal: thrown only for the transaction to undo the write,
 * and caught right above. It never leaves this file.
 */
class LeftRollback extends Error {}

/**
 * The registered unit of work. Mongo has no transaction (decision #69): a standalone
 * `mongod` refuses it, so with the Mongo data driver `run` only runs the callback and a
 * `left` writes nothing more. With the Postgres data driver, the `pg` transaction wraps
 * the callback and a `left` or a throw rolls it back.
 */
@Service()
export default class MongoUnitOfWork extends UnitOfWork {
  constructor(private readonly settings: SettingRepository) {
    super()
  }

  async run<L, R>(work: () => Promise<Either<L, R>>): Promise<Either<L, R>> {
    // An object, not `let`: the assignment happens inside the callback, which
    // TypeScript flow analysis does not follow.
    const outcome: { refused: Either<L, R> | null } = { refused: null }
    try {
      return await this.transaction(async () => {
        const result = await work()
        if (result.isLeft()) {
          outcome.refused = result
          throw new LeftRollback()
        }
        return result
      })
    } catch (error) {
      if (error instanceof LeftRollback && outcome.refused)
        return outcome.refused
      throw error
    }
  }

  /** The driver is read before the callback: Mongo runs it as it is, Postgres wraps it. */
  private async transaction<T>(cb: () => Promise<T>): Promise<T> {
    const BY_DRIVER = {
      [DATA_DRIVER.MONGO]: (): Promise<T> => cb(),
      [DATA_DRIVER.POSTGRES]: (): Promise<T> => this.postgres(cb),
    } satisfies Record<DataDriver, () => Promise<T>>

    const driver = await DataDriverChoice.resolve(() =>
      this.settings.storedDataDriver(),
    )
    return BY_DRIVER[driver]()
  }

  /**
   * A pool client, `BEGIN`, the callback with the client in `AsyncLocalStorage`
   * (the collections and the pivot read it through `currentPgClient()`), `COMMIT` — or
   * `ROLLBACK` if the callback throws. A nested call reuses the outer transaction.
   */
  private async postgres<T>(cb: () => Promise<T>): Promise<T> {
    if (TransactionContext.currentPgClient()) return cb()
    return TransactionScope.withPgTransaction(Database.requirePostgres(), cb, {
      rollbackLog: '[unit-of-work] rollback do postgres falhou:',
    })
  }
}
