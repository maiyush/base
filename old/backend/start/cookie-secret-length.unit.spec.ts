/// <reference types="vite/client" />
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * `COOKIE_SECRET` was only `required()`: presence and trim. An eight-character
 * secret came up without anyone complaining, and it does not sign only the session
 * cookie — it is also the fallback of the key of the signed storage URLs and of the
 * password vault key of the `passwords` module. Guessing that value means forging
 * the session of any user, signing any download and opening the vault.
 *
 * The boot dies, as it already dies with `TRUSTED_PROXIES` as a hop count. The
 * module is evaluated on import and throws there, so what the spec exercises is the
 * import — `vi.resetModules()` before each one, because the module memoizes the
 * result.
 */
async function bootWith(cookieSecret: string): Promise<string | null> {
  vi.resetModules()
  vi.stubEnv('COOKIE_SECRET', cookieSecret)
  // The module prints the list of problems before throwing; stderr stays
  // silent so the negative case does not pollute the suite output.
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

describe('COOKIE_SECRET', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('brings the boot down when it has fewer than 32 characters', async () => {
    expect(await bootWith('segredo1')).toBe('Invalid environment variables')
  })

  it('brings the boot down at the 31-character threshold', async () => {
    expect(await bootWith('a'.repeat(31))).toBe('Invalid environment variables')
  })

  it('accepts 32 characters', async () => {
    expect(await bootWith('a'.repeat(32))).toBeNull()
  })

  it('accepts what backend/scripts/credential-generator.sh generates (openssl rand -hex 32)', async () => {
    expect(await bootWith('f'.repeat(64))).toBeNull()
  })

  it('the message says how to generate an acceptable secret', async () => {
    const quiet = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true)
    vi.resetModules()
    vi.stubEnv('COOKIE_SECRET', 'curto')
    await expect(import('#start/env')).rejects.toThrow()
    expect(JSON.stringify(quiet.mock.calls)).toContain('openssl rand -hex 32')
    quiet.mockRestore()
  })
})
