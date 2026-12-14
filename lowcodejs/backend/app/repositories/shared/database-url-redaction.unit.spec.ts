/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
/**
 * The Mongo URL carries the database credential inside it — the format
 * documented by the driver is `mongodb://[usuario:senha@]host[...]`
 * (https://www.mongodb.com/docs/drivers/node/current/connect/mongoclient/).
 *
 * The `withDatabase` error message interpolated the whole URL, and whoever reads it
 * is the process stdout: the boot dies, the container prints, the log
 * aggregator keeps it. The production database user and password ended up in a place that
 * many more people read than those who have access to `.env`.
 */
describe('withDatabase', () => {
  const URL_TORTA = 'postgres://mongo:S3nh4Secreta@db.interno:27017/app'

  it('the invalid URL error does not repeat the received value', () => {
    let message = ''
    try {
      Database.withDatabase(URL_TORTA, 'lowcodejs')
    } catch (error) {
      if (error instanceof Error) message = error.message
    }

    expect(message).not.toBe('')
    expect(message).not.toContain('S3nh4Secreta')
    expect(message).not.toContain('db.interno')
    expect(message).not.toContain(URL_TORTA)
  })

  it('the error keeps saying what the operator needs to fix it', () => {
    expect(() => Database.withDatabase(URL_TORTA, 'lowcodejs')).toThrow(
      /DATABASE_URL/,
    )
    expect(() => Database.withDatabase(URL_TORTA, 'lowcodejs')).toThrow(
      /mongodb:\/\//,
    )
  })

  it('a valid URL keeps getting the database in the path, with the query intact', () => {
    expect(
      Database.withDatabase(
        'mongodb://user:pass@h1:27017,h2:27017/?authSource=admin',
        'sistema',
      ),
    ).toBe('mongodb://user:pass@h1:27017,h2:27017/sistema?authSource=admin')
  })
})
