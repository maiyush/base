import { DATA_DRIVER, type DataDriver } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { Database } from '#repositories/shared/database'

import { DatabaseContract } from './database.contract'

@Service()
export default class DatabaseService implements DatabaseContract {
  async ping(): Promise<boolean> {
    try {
      await Database.systemDb().command({ ping: 1 })
      return true
    } catch {
      // Legitimate: a health probe, where a failure is the answer.
      return false
    }
  }

  async pingPostgres(): Promise<boolean> {
    const pool = Database.boundPostgres()
    if (!pool) return false
    try {
      await pool.query('SELECT 1')
      return true
    } catch {
      // Legitimate: a health probe, where a failure is the answer.
      return false
    }
  }

  configured(driver: DataDriver): boolean {
    const BY_DRIVER = {
      [DATA_DRIVER.MONGO]: (): boolean => true,
      [DATA_DRIVER.POSTGRES]: (): boolean => Database.boundPostgres() !== null,
    } satisfies Record<DataDriver, () => boolean>
    return BY_DRIVER[driver]()
  }

  pingDriver(driver: DataDriver): Promise<boolean> {
    const BY_DRIVER = {
      [DATA_DRIVER.MONGO]: (): Promise<boolean> => this.ping(),
      [DATA_DRIVER.POSTGRES]: (): Promise<boolean> => this.pingPostgres(),
    } satisfies Record<DataDriver, () => Promise<boolean>>
    return BY_DRIVER[driver]()
  }
}
