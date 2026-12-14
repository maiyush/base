/// <reference types="vite/client" />
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * The environment is decided in the reader, by getter, so no caller compares
 * `NODE_ENV` strings on its own. The module is evaluated on import, hence the
 * `vi.resetModules()` before each import.
 */
async function bootIn(nodeEnv: string): Promise<{
  production: boolean
  test: boolean
  development: boolean
}> {
  vi.resetModules()
  vi.stubEnv('NODE_ENV', nodeEnv)
  vi.stubEnv('SETUP_BOOTSTRAP_SECRET', 'a-fixed-secret-for-this-spec')
  vi.stubEnv(
    'PASSWORDS_ENCRYPTION_KEY',
    'a-dedicated-encryption-key-for-this-spec-only',
  )
  const { Env } = await import('#start/env')
  return {
    production: Env.isProduction(),
    test: Env.isTest(),
    development: Env.isDevelopment(),
  }
}

describe('Env environment getters', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('reports production only in production', async () => {
    expect(await bootIn('production')).toEqual({
      production: true,
      test: false,
      development: false,
    })
  })

  it('reports test only in test', async () => {
    expect(await bootIn('test')).toEqual({
      production: false,
      test: true,
      development: false,
    })
  })

  // Without `NODE_ENV` the process is production: the `development` default silently
  // turned off the protections that only apply in production.
  it('falls back to production when NODE_ENV is unset', async () => {
    expect(await bootIn('')).toEqual({
      production: true,
      test: false,
      development: false,
    })
  })

  it('reports development only in development', async () => {
    expect(await bootIn('development')).toEqual({
      production: false,
      test: false,
      development: true,
    })
  })
})
