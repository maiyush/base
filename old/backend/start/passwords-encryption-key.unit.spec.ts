/// <reference types="vite/client" />
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * The key of the fields encrypted at rest is required and dedicated (a secret without a
 * default, `backend.md` §6). When missing, the encryption fell back to `COOKIE_SECRET`, and
 * rotating the cookie made the vault and the credentials unreadable. The boot refuses a
 * missing, short, example key or one equal to `COOKIE_SECRET`.
 */
async function bootWith(
  value: string,
): Promise<{ error: string | null; previous?: string }> {
  vi.resetModules()
  vi.stubEnv('PASSWORDS_ENCRYPTION_KEY', value)
  vi.stubEnv('COOKIE_SECRET', 'c'.repeat(64))
  const quiet = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  try {
    const { Env } = await import('#start/env')
    return { error: null, previous: Env.PASSWORDS_ENCRYPTION_KEY_PREVIOUS }
  } catch (error) {
    if (error instanceof Error) return { error: error.message }
    throw error
  } finally {
    quiet.mockRestore()
  }
}

describe('PASSWORDS_ENCRYPTION_KEY', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('brings the boot down without the key, instead of falling back to COOKIE_SECRET', async () => {
    expect((await bootWith('')).error).toBe('Invalid environment variables')
  })

  it('brings the boot down with the published example value', async () => {
    expect(
      (await bootWith('GENERATE_YOUR_OWN_PASSWORDS_ENCRYPTION_KEY')).error,
    ).toBe('Invalid environment variables')
  })

  it('brings the boot down with a short key', async () => {
    expect((await bootWith('f'.repeat(31))).error).toBe(
      'Invalid environment variables',
    )
  })

  it('brings the boot down with the same key as COOKIE_SECRET', async () => {
    expect((await bootWith('c'.repeat(64))).error).toBe(
      'Invalid environment variables',
    )
  })

  it('accepts the generated key (openssl rand -hex 32)', async () => {
    expect((await bootWith('f'.repeat(64))).error).toBeNull()
  })

  it('reads the optional previous transition key', async () => {
    vi.stubEnv('PASSWORDS_ENCRYPTION_KEY_PREVIOUS', 'chave-de-antes')

    expect(await bootWith('f'.repeat(64))).toEqual({
      error: null,
      previous: 'chave-de-antes',
    })
  })
})
