import { afterEach, describe, expect, it, vi } from 'vitest'

import type * as EnvModule from '#/env'

/**
 * `VITE_API_URL` is read once, when the module loads (`_standards/frontend.md`
 * §3.3): each case imports a fresh copy of `env.ts`. Vitest mirrors
 * `process.env` into `import.meta.env`, and `vitest.config.ts` sets the
 * default build value. This file runs in node, so `createIsomorphicFn` takes
 * the `.server()` branch (`isomorphic-fn.setup.ts`).
 */
async function loadEnv(): Promise<typeof EnvModule> {
  vi.resetModules()
  return import('#/env')
}

describe('Env on the server', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('takes the API address from VITE_API_URL', async () => {
    vi.stubEnv('VITE_API_URL', ' https://api.example ')

    const { Env } = await loadEnv()

    expect(Env.API_URL).toBe('https://api.example')
  })

  it('fails to load without VITE_API_URL, with no network default', async () => {
    vi.stubEnv('VITE_API_URL', '')

    await expect(loadEnv()).rejects.toThrow('VITE_API_URL')
  })

  it('fails to load with a malformed VITE_API_URL', async () => {
    vi.stubEnv('VITE_API_URL', 'not a url')

    await expect(loadEnv()).rejects.toThrow('VITE_API_URL')
  })

  it('reads the server-only variables from the process on every call', async () => {
    const { Env } = await loadEnv()

    vi.stubEnv('SERVER_API_URL', 'http://api:3000')
    vi.stubEnv('SERVER_URL', 'https://app.example')
    vi.stubEnv('CSP_ENFORCE', 'false')
    expect(Env.SERVER_API_URL).toBe('http://api:3000')
    expect(Env.SERVER_URL).toBe('https://app.example')
    expect(Env.CSP_ENFORCE).toBe(false)

    // Enforcing is the default (TASKS 1.29): unset or anything but "false".
    vi.stubEnv('CSP_ENFORCE', '')
    expect(Env.CSP_ENFORCE).toBe(true)
  })

  it('lets the Google Drive hosts into the CSP only on an explicit "true"', async () => {
    const { Env } = await loadEnv()

    vi.stubEnv('CSP_GOOGLE_DRIVE', '')
    expect(Env.CSP_GOOGLE_DRIVE).toBe(false)

    vi.stubEnv('CSP_GOOGLE_DRIVE', 'yes')
    expect(Env.CSP_GOOGLE_DRIVE).toBe(false)

    vi.stubEnv('CSP_GOOGLE_DRIVE', 'true')
    expect(Env.CSP_GOOGLE_DRIVE).toBe(true)
  })

  it('fails loudly on a malformed server-only URL', async () => {
    const { Env } = await loadEnv()

    vi.stubEnv('SERVER_API_URL', 'not a url')
    expect(() => Env.SERVER_API_URL).toThrow('SERVER_API_URL')
  })

  it('reads the storage origins of the CSP as origins, and fails on a malformed one', async () => {
    const { Env } = await loadEnv()

    vi.stubEnv('CSP_STORAGE_ORIGINS', '')
    expect(Env.CSP_STORAGE_ORIGINS).toEqual([])

    vi.stubEnv(
      'CSP_STORAGE_ORIGINS',
      'https://bucket.r2.example/path/ , https://s3.us-east-1.amazonaws.com',
    )
    expect(Env.CSP_STORAGE_ORIGINS).toEqual([
      'https://bucket.r2.example',
      'https://s3.us-east-1.amazonaws.com',
    ])

    vi.stubEnv('CSP_STORAGE_ORIGINS', 'https://ok.example,not a url')
    expect(() => Env.CSP_STORAGE_ORIGINS).toThrow('CSP_STORAGE_ORIGINS')
  })
})
