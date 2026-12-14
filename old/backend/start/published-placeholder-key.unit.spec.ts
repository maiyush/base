/// <reference types="vite/client" />
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * The HMAC key of the signed storage URLs is required and dedicated: without it
 * the signature fell back to `COOKIE_SECRET`, and whoever leaked one got the other. The
 * example value of `.env.example` (`GENERATE_YOUR_OWN_...`) is public, and
 * with it any reader of the repository forged a signed URL. The boot refuses
 * a missing, short, example key or one equal to `COOKIE_SECRET`.
 */
async function bootWith(value: string): Promise<string | null> {
  vi.resetModules()
  vi.stubEnv('STORAGE_URL_SIGNING_KEY', value)
  vi.stubEnv('COOKIE_SECRET', 'c'.repeat(64))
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

describe('STORAGE_URL_SIGNING_KEY', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('brings the boot down without the key', async () => {
    expect(await bootWith('')).toBe('Invalid environment variables')
  })

  it('brings the boot down with the published example value', async () => {
    expect(
      await bootWith('GENERATE_YOUR_OWN_STORAGE_URL_SIGNING_KEY_0000000000'),
    ).toBe('Invalid environment variables')
  })

  it('brings the boot down with a short key', async () => {
    expect(await bootWith('f'.repeat(31))).toBe('Invalid environment variables')
  })

  it('brings the boot down with the same key as COOKIE_SECRET', async () => {
    expect(await bootWith('c'.repeat(64))).toBe('Invalid environment variables')
  })

  it('accepts the generated key (openssl rand -hex 32)', async () => {
    expect(await bootWith('f'.repeat(64))).toBeNull()
  })
})
