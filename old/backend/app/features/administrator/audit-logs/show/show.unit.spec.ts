import type { Logger } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { LoggerMemoryRepository } from '#repositories/logger/logger.memory.repository'
import { LoggerRepository } from '#repositories/logger/logger.repository'
import LoggerObjectLabelService from '#services/logger-object-label/logger-object-label.service'
import { provide } from '#tests/di-fixtures'
import { tickingClock, seedAuditEntry } from '#tests/logger-fixtures'

import AdministratorAuditLogShowUseCase from './show.use-case'

/** The use-case over the memory history; every object is labelled "Clientes". */
function setup(): {
  readonly logs: LoggerMemoryRepository
  readonly useCase: AdministratorAuditLogShowUseCase
} {
  const logs = new LoggerMemoryRepository(tickingClock())
  const useCase = configureServiceTest({
    service: AdministratorAuditLogShowUseCase,
    mocks: [
      provide(LoggerRepository, logs),
      provide(LoggerObjectLabelService, {
        labels: async (labelled: Logger[]): Promise<Map<string, string>> =>
          new Map(labelled.map((log) => [log._id, 'Clientes'])),
      }),
    ],
  })
  return { logs, useCase }
}

describe('audit > show', () => {
  it('returns the entry with the object label', async () => {
    const { logs, useCase } = setup()
    const stored = await seedAuditEntry(logs, { url: '/tables/clientes/rows' })

    const result = await useCase.execute({ locale: 'pt-BR', _id: stored._id })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value).toMatchObject({
      _id: stored._id,
      url: '/tables/clientes/rows',
      content: { name: 'Fulano' },
      objectLabel: 'Clientes',
    })
  })

  it('answers 404 for an id the history does not have', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({
      locale: 'pt-BR',
      _id: '68b0000000000000000000ff',
    })

    expect(result.isLeft()).toBe(true)
    expect(result.value).toMatchObject({
      code: 'LOGGER_NOT_FOUND',
      status: 404,
      message: 'Registro de log não encontrado',
    })
  })
})
