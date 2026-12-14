import { describe, expect, it } from 'vitest'

import { ErrorLogMemoryRepository } from '#repositories/error-log/error-log.memory.repository'
import { DateFake } from '#services/date/date.fake'
import ErrorLogFilterService from '#services/error-log-filter/error-log-filter.service'
import I18nService from '#services/i18n/i18n.service'
import { LOGGER_NOW, seedErrorEntry } from '#tests/logger-fixtures'

import AdministratorErrorLogStatsUseCase from './stats.use-case'

const DAY = 24 * 60 * 60 * 1000

describe('errors > stats', () => {
  it('counts the total, today, server and client failures of the filter', async () => {
    // "Today" starts where the real clock's day starts (`startOfTodayIn`):
    // the history stamps by a clock the case moves.
    let stamp = new Date(Date.now() - 3 * DAY)
    const errorLogs = new ErrorLogMemoryRepository(() => stamp)
    const date = new DateFake(LOGGER_NOW)
    const useCase = new AdministratorErrorLogStatsUseCase(
      errorLogs,
      new ErrorLogFilterService(date),
      date,
      new I18nService(),
    )
    await seedErrorEntry(errorLogs, { statusCode: 500 })
    stamp = new Date()
    await seedErrorEntry(errorLogs, { statusCode: 502 })
    await seedErrorEntry(errorLogs, { statusCode: 404 })
    await seedErrorEntry(errorLogs, { statusCode: 422, message: 'Outro' })

    const result = await useCase.execute({ locale: 'pt-BR', search: 'interno' })

    expect(result.value).toEqual({ total: 3, today: 2, server: 2, client: 1 })
  })
})
