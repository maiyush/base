/// <reference types="vite/client" />
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * Redis keeps the e-mail queue and the rate limiter counter. Without
 * `requirepass`, any process on the compose network reads and deletes both. In
 * production the boot refuses a `REDIS_URL` without a password; outside it, the
 * developer's local Redis is still accepted.
 */
async function bootWith(
  nodeEnv: string,
  redisUrl: string,
): Promise<string | null> {
  vi.resetModules()
  vi.stubEnv('NODE_ENV', nodeEnv)
  vi.stubEnv('SETUP_BOOTSTRAP_SECRET', 'a-fixed-secret-for-this-spec')
  vi.stubEnv(
    'PASSWORDS_ENCRYPTION_KEY',
    'a-dedicated-encryption-key-for-this-spec-only',
  )
  vi.stubEnv('REDIS_URL', redisUrl)
  const quiet = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  try {
    await import('#start/env')
    return null
  } catch (error) {
    if (error instanceof Error) return error.message
    throw error
  } finally {
    quiet.mockRestore()
  }
}

describe('REDIS_URL', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('brings the boot down in production when the URL has no password', async () => {
    expect(await bootWith('production', 'redis://redis:6379')).toBe(
      'Invalid environment variables',
    )
  })

  it('brings the boot down in production when the URL is not a URL', async () => {
    expect(await bootWith('production', 'redis:6379 sem esquema')).toBe(
      'Invalid environment variables',
    )
  })

  it('accepts the URL with a password in production', async () => {
    expect(
      await bootWith('production', 'redis://:f00dcafe@redis:6379'),
    ).toBeNull()
  })

  it('accepts the URL without a password outside production', async () => {
    expect(await bootWith('development', 'redis://localhost:6479')).toBeNull()
  })
})
