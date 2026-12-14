// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import type * as EnvModule from '#/env'

/**
 * The browser side: jsdom takes the `.client()` branch. The API address is the
 * one baked into the bundle at build time (`VITE_API_URL`), the same as on the
 * server.
 */
async function loadEnv(): Promise<typeof EnvModule> {
  vi.resetModules()
  return import('#/env')
}

describe('Env in the browser', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('takes the API address from the bundle', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.build.example')

    const { Env } = await loadEnv()

    expect(Env.API_URL).toBe('https://api.build.example')
  })

  // `SERVER_*` and `CSP_*` belong to the server process
  // (`_standards/frontend.md` §3.3): in the browser they never have a value, even if
  // the test environment `process.env` has them.
  it('never reads the server-only variables in the browser', async () => {
    const { Env } = await loadEnv()

    vi.stubEnv('SERVER_API_URL', 'http://api:3000')
    vi.stubEnv('SERVER_URL', 'https://app.example')
    vi.stubEnv('CSP_ENFORCE', 'false')
    vi.stubEnv('CSP_STORAGE_ORIGINS', 'https://bucket.r2.example')
    vi.stubEnv('CSP_GOOGLE_DRIVE', 'true')

    expect(Env.SERVER_API_URL).toBeUndefined()
    expect(Env.SERVER_URL).toBeUndefined()
    // The default, not the stubbed value: the browser never reads it.
    expect(Env.CSP_ENFORCE).toBe(true)
    expect(Env.CSP_STORAGE_ORIGINS).toEqual([])
    expect(Env.CSP_GOOGLE_DRIVE).toBe(false)
  })
})
