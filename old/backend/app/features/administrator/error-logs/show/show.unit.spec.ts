import { describe, expect, it } from 'vitest'

import { ErrorLogMemoryRepository } from '#repositories/error-log/error-log.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { tickingClock, seedErrorEntry } from '#tests/logger-fixtures'

import AdministratorErrorLogShowUseCase from './show.use-case'

describe('errors > show', () => {
  it('returns the entry, resolved or open', async () => {
    const errorLogs = new ErrorLogMemoryRepository(tickingClock())
    const stored = await seedErrorEntry(errorLogs, { statusCode: 422 })
    const useCase = new AdministratorErrorLogShowUseCase(
      errorLogs,
      new I18nService(),
    )

    const result = await useCase.execute({ locale: 'pt-BR', id: stored._id })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value).toMatchObject({
      _id: stored._id,
      statusCode: 422,
      url: '/tables/clientes/rows',
      resolved: false,
    })
  })

  it('answers 404 for an id the history does not have', async () => {
    const useCase = new AdministratorErrorLogShowUseCase(
      new ErrorLogMemoryRepository(tickingClock()),
      new I18nService(),
    )

    const result = await useCase.execute({
      locale: 'pt-BR',
      id: '68b0000000000000000000ff',
    })

    expect(result.isLeft()).toBe(true)
    expect(result.value).toMatchObject({
      code: 'ERROR_LOG_NOT_FOUND',
      status: 404,
      message: 'Registro de erro não encontrado',
    })
  })
})
