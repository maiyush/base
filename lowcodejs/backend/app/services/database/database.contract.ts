import { type DataDriver } from '@lowcodejs/shared'

/**
 * The health of the database connections, for setup and the health check: whether the data
 * driver is configured and whether each database answers. Whoever reads and writes goes
 * through the repositories (`repositories/`), never through here. The Mongo client is
 * a single one; whoever opens it is the kernel. The Postgres pool exists when the installation
 * has `DATA_POSTGRES_URL`.
 */
export abstract class DatabaseContract {
  /** `true` if Mongo answered the `ping`. Never throws. */
  abstract ping(): Promise<boolean>

  /** `true` if Postgres answered (`SELECT 1`). `false` without a pool. Never throws. */
  abstract pingPostgres(): Promise<boolean>

  /**
   * `true` if the installation has a connection configured for the data driver:
   * Mongo always; Postgres only with `DATA_POSTGRES_URL`.
   */
  abstract configured(driver: DataDriver): boolean

  /** `true` if the data driver database answered. Never throws. */
  abstract pingDriver(driver: DataDriver): Promise<boolean>
}
