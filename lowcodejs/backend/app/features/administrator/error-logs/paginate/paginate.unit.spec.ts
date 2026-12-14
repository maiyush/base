import { describe, expect, it } from 'vitest'

import { ErrorLogMemoryRepository } from '#repositories/error-log/error-log.memory.repository'
import { DateFake } from '#services/date/date.fake'
import ErrorLogFilterService from '#services/error-log-filter/error-log-filter.service'
import I18nService from '#services/i18n/i18n.service'
import {
  LOGGER_NOW,
  tickingClock,
  seedErrorEntry,
} from '#tests/logger-fixtures'

import AdministratorErrorLogPaginateUseCase from './paginate.use-case'

type Payload = Parameters<AdministratorErrorLogPaginateUseCase['execute']>[0]

function setup(): {
  readonly errorLogs: ErrorLogMemoryRepository
  readonly useCase: AdministratorErrorLogPaginateUseCase
} {
  const errorLogs = new ErrorLogMemoryRepository(tickingClock())
  return {
    errorLogs,
    useCase: new AdministratorErrorLogPaginateUseCase(
      new ErrorLogFilterService(new DateFake(LOGGER_NOW)),
      errorLogs,
      new I18nService(),
    ),
  }
}

function payload(overrides: Partial<Payload> = {}): Payload {
  return { locale: 'pt-BR', page: 1, perPage: 10, ...overrides }
}

describe('errors > paginated', () => {
  it('lists the newest first, with the meta', async () => {
    const { errorLogs, useCase } = setup()
    await seedErrorEntry(errorLogs, { url: '/old' })
    await seedErrorEntry(errorLogs, { url: '/new' })

    const result = await useCase.execute(payload({ perPage: 1 }))

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.meta).toMatchObject({ total: 2, page: 1, perPage: 1 })
    expect(result.value.data.map((log) => log.url)).toEqual(['/new'])
  })

  it('filters by the statuses of the CSV and sorts by the requested column', async () => {
    const { errorLogs, useCase } = setup()
    await seedErrorEntry(errorLogs, { url: '/b', statusCode: 404 })
    await seedErrorEntry(errorLogs, { url: '/a', statusCode: 422 })
    await seedErrorEntry(errorLogs, { url: '/c', statusCode: 500 })

    const result = await useCase.execute(
      payload({ statuses: '404,422,abc', 'order-url': 'asc' }),
    )

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.data.map((log) => log.url)).toEqual(['/a', '/b'])
    expect(result.value.meta.total).toBe(2)
  })
})
