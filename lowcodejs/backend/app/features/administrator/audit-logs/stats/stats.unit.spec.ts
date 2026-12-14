import { LOGGER_ACTION_TYPE } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { LoggerMemoryRepository } from '#repositories/logger/logger.memory.repository'
import { LoggerRepository } from '#repositories/logger/logger.repository'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import LoggerAuditFilterService from '#services/logger-audit-filter/logger-audit-filter.service'
import SettingService from '#services/setting/setting.service'
import { provide } from '#tests/di-fixtures'
import { LOGGER_NOW, seedAuditEntry } from '#tests/logger-fixtures'

import AdministratorAuditLogStatsUseCase from './stats.use-case'

const DAY = 24 * 60 * 60 * 1000

/**
 * "Today" starts where the real clock's day starts (`startOfTodayIn`), so the
 * history stamps by a clock the case moves: an entry of three days ago is
 * never today.
 */
function setup(): {
  readonly logs: LoggerMemoryRepository
  readonly at: { stamp: Date }
  readonly useCase: AdministratorAuditLogStatsUseCase
} {
  const at = { stamp: new Date() }
  const logs = new LoggerMemoryRepository(() => at.stamp)
  const date = new DateFake(LOGGER_NOW)
  const useCase = configureServiceTest({
    service: AdministratorAuditLogStatsUseCase,
    mocks: [
      provide(LoggerRepository, logs),
      provide(LoggerAuditFilterService, new LoggerAuditFilterService(date)),
      provide(SettingService, { current: async () => null }),
      provide(DateContract, date),
    ],
  })
  return { logs, at, useCase }
}

describe('audit > stats', () => {
  it('counts the total, today and each action the setting shows', async () => {
    const { logs, at, useCase } = setup()
    at.stamp = new Date(Date.now() - 3 * DAY)
    await seedAuditEntry(logs, { action: LOGGER_ACTION_TYPE.UPDATE })
    at.stamp = new Date()
    await seedAuditEntry(logs, { action: LOGGER_ACTION_TYPE.CREATE })
    await seedAuditEntry(logs, { action: LOGGER_ACTION_TYPE.CREATE })
    // VIEW is off by default: it is left out of every card.
    await seedAuditEntry(logs, { action: LOGGER_ACTION_TYPE.VIEW })

    const result = await useCase.execute({ locale: 'pt-BR' })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value).toEqual({
      total: 3,
      today: 2,
      byAction: {
        [LOGGER_ACTION_TYPE.UPDATE]: 1,
        [LOGGER_ACTION_TYPE.CREATE]: 2,
      },
    })
  })

  it('counts what the screen filter lists', async () => {
    const { logs, useCase } = setup()
    await seedAuditEntry(logs, { url: '/tables/clientes/rows' })
    await seedAuditEntry(logs, { url: '/menus' })

    const result = await useCase.execute({
      locale: 'pt-BR',
      search: 'clientes',
    })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.total).toBe(1)
  })
})
