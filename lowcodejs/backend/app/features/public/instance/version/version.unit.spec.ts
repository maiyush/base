import { describe, expect, it } from 'vitest'

import { Env } from '#start/env'
import { fromContainer } from '#tests/di-fixtures'

import PublicInstanceVersionUseCase from './version.use-case'

const useCase = fromContainer<PublicInstanceVersionUseCase>(
  PublicInstanceVersionUseCase,
)

describe('PublicInstanceVersionUseCase', () => {
  it('answers the running build and environment', async () => {
    const result = await useCase().execute()

    expect(result.isRight()).toBe(true)
    expect(result.value).toEqual({
      commit: Env.GIT_COMMIT ?? null,
      buildTime: Env.BUILD_TIME ?? null,
      environment: Env.NODE_ENV,
    })
  })
})
