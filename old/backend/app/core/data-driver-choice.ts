import { DATA_DRIVER, type DataDriver } from '@lowcodejs/shared'

/**
 * Which database holds the low-code data tables, remembered for the life of
 * the process (decision #7).
 *
 * The choice is written once by the `database` step of the Setup Wizard and
 * never changes, so the first stored answer holds. Before the wizard writes
 * it nothing is remembered: the choice is still to come, and the answer is
 * Mongo meanwhile.
 *
 * It lives in `core/` because two layers pick by it and neither may import
 * the other: the `DataDriverConfigService` (the row driver, the transaction)
 * and the `RelationshipLinkRepository` (the N:N pivot). One memory for both
 * keeps them on the same database, also when a spec switches the driver and
 * calls `forget()`.
 */
export class DataDriverChoice {
  private static chosen: DataDriver | null = null

  /** The remembered driver, or the one `read` finds stored (Mongo if none). */
  static async resolve(
    read: () => Promise<DataDriver | null>,
  ): Promise<DataDriver> {
    if (DataDriverChoice.chosen) return DataDriverChoice.chosen

    const stored = await read()
    if (!stored) return DATA_DRIVER.MONGO

    DataDriverChoice.chosen = stored
    return stored
  }

  /** Drops the remembered driver: only the wizard (and specs) call it. */
  static forget(): void {
    DataDriverChoice.chosen = null
  }
}
