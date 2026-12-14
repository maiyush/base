import { describe, expect, it } from 'vitest'

import type { ErrorLogProps } from './error-log.entity'
import { ErrorLog } from './error-log.entity'

const AT = new Date('2026-10-16T12:00:00Z')

function stored(overrides: Partial<ErrorLogProps> = {}): ErrorLog {
  return ErrorLog.restore({
    id: 'error-1',
    statusCode: 500,
    message: 'Erro interno do servidor',
    cause: 'SERVER_ERROR',
    method: 'POST',
    url: '/tables/clientes/rows',
    user: 'user-1',
    errors: null,
    resolved: false,
    resolvedAt: null,
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  })
}

describe('ErrorLog.resolve', () => {
  it('marks the entry resolved at the given instant', () => {
    const errorLog = stored()

    errorLog.resolve(AT)

    expect(errorLog.snapshot()).toMatchObject({
      resolved: true,
      resolvedAt: AT,
    })
  })

  it('moves the instant when resolved again', () => {
    const errorLog = stored({ resolved: true, resolvedAt: new Date(0) })

    errorLog.resolve(AT)

    expect(errorLog.snapshot().resolvedAt).toEqual(AT)
  })
})

describe('ErrorLog.reopen', () => {
  it('drops the resolution and its instant', () => {
    const errorLog = stored({ resolved: true, resolvedAt: AT })

    errorLog.reopen()

    expect(errorLog.snapshot()).toMatchObject({
      resolved: false,
      resolvedAt: null,
    })
  })
})

describe('ErrorLog.restore', () => {
  it('keeps the stored state and does not share it by reference', () => {
    const errorLog = stored()

    const snapshot = errorLog.snapshot()
    errorLog.resolve(AT)

    expect(snapshot.resolved).toBe(false)
    expect(errorLog.id).toBe('error-1')
  })
})
