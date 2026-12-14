import { LOGGER_ACTION_TYPE, LOGGER_OBJECT_TYPE } from '@lowcodejs/shared'
import type { ErrorLog, Logger } from '@lowcodejs/shared'

import type { ErrorLogMemoryRepository } from '#repositories/error-log/error-log.memory.repository'
import type { ErrorLogEntry } from '#repositories/error-log/error-log.repository'
import type { LoggerMemoryRepository } from '#repositories/logger/logger.memory.repository'
import type { LoggerEntry } from '#repositories/logger/logger.repository'

/** The instant every logger unit spec runs at. */
export const LOGGER_NOW = new Date('2026-10-16T12:00:00Z')

/** The author of the seeded entries, by id. */
export const LOGGER_USER = '68b0000000000000000000a1'

/**
 * A clock that starts at `LOGGER_NOW` and moves 1 ms per reading: two entries
 * never share a stamp, so "newest first" has one answer.
 */
export function tickingClock(): () => Date {
  let ticks = 0
  return (): Date => {
    ticks += 1
    return new Date(LOGGER_NOW.getTime() + ticks)
  }
}

/** An audit entry: a CREATE of a ROW by the user, by default. */
export async function seedAuditEntry(
  logs: LoggerMemoryRepository,
  overrides: Partial<LoggerEntry> = {},
): Promise<Logger> {
  await logs.append({
    url: '/tables/clientes/rows',
    user: LOGGER_USER,
    action: LOGGER_ACTION_TYPE.CREATE,
    object: LOGGER_OBJECT_TYPE.ROW,
    object_id: 'row-1',
    content: { name: 'Fulano' },
    ...overrides,
  })
  return newestOf(
    await logs.pageMatching({
      criteria: { actions: null, objects: [], users: [], period: null },
      sort: {},
      skip: 0,
      limit: 1,
    }),
  )
}

/** An error entry: a 500 of `POST /tables/clientes/rows`, by default. */
export async function seedErrorEntry(
  errorLogs: ErrorLogMemoryRepository,
  overrides: Partial<ErrorLogEntry> = {},
): Promise<ErrorLog> {
  await errorLogs.append({
    statusCode: 500,
    message: 'Erro interno do servidor',
    cause: 'SERVER_ERROR',
    method: 'POST',
    url: '/tables/clientes/rows',
    user: LOGGER_USER,
    errors: null,
    ...overrides,
  })
  return newestOf(
    await errorLogs.pageMatching({
      criteria: { statuses: [], period: null },
      sort: {},
      skip: 0,
      limit: 1,
    }),
  )
}

function newestOf<T>(page: T[]): T {
  const [newest] = page
  if (!newest) throw new Error('the seeded entry was not stored')
  return newest
}
