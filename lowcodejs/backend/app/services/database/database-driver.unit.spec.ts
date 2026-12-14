import { DATA_DRIVER } from '@lowcodejs/shared'
import { describe, expect, it, vi } from 'vitest'

import { Database } from '#repositories/shared/database'
import type { DatabaseContract } from '#services/database/database.contract'
import DatabaseService from '#services/database/database.service'
import { fromContainer } from '#tests/di-fixtures'

const database = fromContainer<DatabaseContract>(DatabaseService)

/**
 * The data driver the setup wizard receives picks the database to check here,
 * by lookup, so the use-case never branches on the driver name.
 */
describe('DatabaseService by data driver', () => {
  it('pings the database of the chosen driver', async () => {
    const mongo = vi.spyOn(database(), 'ping').mockResolvedValue(true)
    const postgres = vi
      .spyOn(database(), 'pingPostgres')
      .mockResolvedValue(false)

    expect(await database().pingDriver(DATA_DRIVER.MONGO)).toBe(true)
    expect(await database().pingDriver(DATA_DRIVER.POSTGRES)).toBe(false)
    expect(mongo).toHaveBeenCalledTimes(1)
    expect(postgres).toHaveBeenCalledTimes(1)

    mongo.mockRestore()
    postgres.mockRestore()
  })

  it('has Mongo always configured and Postgres only with a pool', () => {
    const pool = vi.spyOn(Database, 'boundPostgres').mockReturnValue(null)

    expect(database().configured(DATA_DRIVER.MONGO)).toBe(true)
    expect(database().configured(DATA_DRIVER.POSTGRES)).toBe(false)

    pool.mockRestore()
  })
})
