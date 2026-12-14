import { LOGGER_ACTION_TYPE, LOGGER_OBJECT_TYPE } from '@lowcodejs/shared'
import type { Logger } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { LoggerMemoryRepository } from '#repositories/logger/logger.memory.repository'
import { LoggerRepository } from '#repositories/logger/logger.repository'
import { DateFake } from '#services/date/date.fake'
import LoggerAuditFilterService from '#services/logger-audit-filter/logger-audit-filter.service'
import LoggerObjectLabelService from '#services/logger-object-label/logger-object-label.service'
import SettingService from '#services/setting/setting.service'
import { provide } from '#tests/di-fixtures'
import {
  LOGGER_NOW,
  tickingClock,
  seedAuditEntry,
} from '#tests/logger-fixtures'

import AdministratorAuditLogPaginateUseCase from './paginate.use-case'

type Payload = Parameters<AdministratorAuditLogPaginateUseCase['execute']>[0]

/**
 * The use-case over the memory history. The setting answers the actions the
 * history shows; the label of each object is the menu name the double knows.
 */
function setup(enabled: ReadonlyArray<string> | null = null): {
  readonly logs: LoggerMemoryRepository
  readonly useCase: AdministratorAuditLogPaginateUseCase
} {
  const logs = new LoggerMemoryRepository(tickingClock())
  let setting: { AUDIT_LOG_ACTIONS: ReadonlyArray<string> } | null = null
  if (enabled) setting = { AUDIT_LOG_ACTIONS: enabled }

  const useCase = configureServiceTest({
    service: AdministratorAuditLogPaginateUseCase,
    mocks: [
      provide(LoggerRepository, logs),
      provide(
        LoggerAuditFilterService,
        new LoggerAuditFilterService(new DateFake(LOGGER_NOW)),
      ),
      provide(SettingService, { current: async () => setting }),
      provide(LoggerObjectLabelService, {
        labels: async (labelled: Logger[]): Promise<Map<string, string>> =>
          new Map(
            labelled
              .filter((log) => log.object === LOGGER_OBJECT_TYPE.MENU)
              .map((log) => [log._id, 'Vendas']),
          ),
      }),
    ],
  })
  return { logs, useCase }
}

function payload(overrides: Partial<Payload> = {}): Payload {
  return { locale: 'pt-BR', page: 1, perPage: 10, ...overrides }
}

describe('audit > paginated', () => {
  it('lists the newest first, with the meta and the object label', async () => {
    const { logs, useCase } = setup()
    await seedAuditEntry(logs, { url: '/old' })
    await seedAuditEntry(logs, {
      url: '/new',
      object: LOGGER_OBJECT_TYPE.MENU,
    })

    const result = await useCase.execute(payload({ perPage: 1 }))

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.meta).toMatchObject({ total: 2, page: 1, perPage: 1 })
    expect(result.value.data).toHaveLength(1)
    expect(result.value.data[0]).toMatchObject({
      url: '/new',
      objectLabel: 'Vendas',
    })
  })

  it('leaves out the actions the setting turned off, already stored ones included', async () => {
    const { logs, useCase } = setup([LOGGER_ACTION_TYPE.CREATE])
    await seedAuditEntry(logs, { url: '/created' })
    await seedAuditEntry(logs, {
      url: '/archived',
      action: LOGGER_ACTION_TYPE.ARCHIVE,
    })
    await seedAuditEntry(logs, {
      url: '/viewed',
      action: LOGGER_ACTION_TYPE.VIEW,
    })

    const result = await useCase.execute(payload())

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.data.map((log) => log.url)).toEqual(['/created'])
  })

  it('a requested action the setting turned off lists nothing', async () => {
    const { logs, useCase } = setup()
    await seedAuditEntry(logs, { action: LOGGER_ACTION_TYPE.VIEW })

    const result = await useCase.execute(payload({ actions: 'VIEW' }))

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.data).toEqual([])
    expect(result.value.meta.total).toBe(0)
  })

  it('sorts by the requested column', async () => {
    const { logs, useCase } = setup()
    await seedAuditEntry(logs, { url: '/b' })
    await seedAuditEntry(logs, { url: '/a' })
    await seedAuditEntry(logs, { url: '/c' })

    const result = await useCase.execute(payload({ 'order-url': 'asc' }))

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.data.map((log) => log.url)).toEqual(['/a', '/b', '/c'])
  })
})
