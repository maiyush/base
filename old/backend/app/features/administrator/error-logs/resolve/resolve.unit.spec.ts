import { describe, expect, it } from 'vitest'

import { ErrorLogMemoryRepository } from '#repositories/error-log/error-log.memory.repository'
import { DateFake } from '#services/date/date.fake'
import I18nService from '#services/i18n/i18n.service'
import {
  LOGGER_NOW,
  tickingClock,
  seedErrorEntry,
} from '#tests/logger-fixtures'

import AdministratorErrorLogResolveUseCase from './resolve.use-case'

function setup(): {
  readonly errorLogs: ErrorLogMemoryRepository
  readonly useCase: AdministratorErrorLogResolveUseCase
} {
  const errorLogs = new ErrorLogMemoryRepository(tickingClock())
  return {
    errorLogs,
    useCase: new AdministratorErrorLogResolveUseCase(
      errorLogs,
      new DateFake(LOGGER_NOW),
      new I18nService(),
    ),
  }
}

describe('errors > resolve', () => {
  it('marks the entry resolved now', async () => {
    const { errorLogs, useCase } = setup()
    const stored = await seedErrorEntry(errorLogs)

    const result = await useCase.execute({
      locale: 'pt-BR',
      id: stored._id,
      resolved: true,
    })

    expect(result.value).toEqual({ id: stored._id, resolved: true })
    expect(await errorLogs.detail(stored._id)).toMatchObject({
      resolved: true,
      resolvedAt: LOGGER_NOW,
    })
  })

  it('reopens a resolved entry and drops the instant', async () => {
    const { errorLogs, useCase } = setup()
    const stored = await seedErrorEntry(errorLogs)
    await useCase.execute({ locale: 'pt-BR', id: stored._id, resolved: true })

    const result = await useCase.execute({
      locale: 'pt-BR',
      id: stored._id,
      resolved: false,
    })

    expect(result.value).toEqual({ id: stored._id, resolved: false })
    expect(await errorLogs.detail(stored._id)).toMatchObject({
      resolved: false,
      resolvedAt: null,
    })
  })

  it('marking the same state again still finds the entry', async () => {
    const { errorLogs, useCase } = setup()
    const stored = await seedErrorEntry(errorLogs)

    const result = await useCase.execute({
      locale: 'pt-BR',
      id: stored._id,
      resolved: false,
    })

    expect(result.isRight()).toBe(true)
  })

  it('answers 404 for an id the history does not have', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({
      locale: 'pt-BR',
      id: '68b0000000000000000000ff',
      resolved: true,
    })

    expect(result.isLeft()).toBe(true)
    expect(result.value).toMatchObject({
      code: 'ERROR_LOG_NOT_FOUND',
      status: 404,
      message: 'Registro de erro não encontrado',
    })
  })
})
