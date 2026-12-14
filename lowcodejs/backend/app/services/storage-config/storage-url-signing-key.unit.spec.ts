import { afterEach, describe, expect, it } from 'vitest'

import type { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import StorageConfigService from '#services/storage-config/storage-config.service'
import { Env } from '#start/env'
import { fromContainer } from '#tests/di-fixtures'

/**
 * The HMAC key of the storage signed URL is only `STORAGE_URL_SIGNING_KEY`.
 *
 * They are different uses: the cookie stays in the browser, the signed URL circulates in
 * links and caches. The read no longer accepts a URL signed with `COOKIE_SECRET`:
 * whoever leaks the cookie secret does not forge a download.
 */

/**
 * The real graph, through the same production registry (`di-registry`), not a stub:
 * no collaborator is touched by the signature. A stub here would be 15 methods that
 * throw. The key is read from `Env` on every call, so the
 * container instance serves all cases.
 */
const buildService = fromContainer<StorageConfigContract>(StorageConfigService)

const PATH = '/files/abc/download'
const QUERY = { name: 'nota.pdf' }

function signedQuery(service: StorageConfigContract): Record<string, string> {
  const url = new URL(
    service.signedUrl({ path: PATH, query: QUERY, expiresIn: 900 }),
  )

  return Object.fromEntries(url.searchParams.entries())
}

describe('storage URL signature', () => {
  const originalKey = Env.STORAGE_URL_SIGNING_KEY

  afterEach(() => {
    Env.STORAGE_URL_SIGNING_KEY = originalKey
  })

  it('signs and checks with the dedicated key', () => {
    Env.STORAGE_URL_SIGNING_KEY = 'chave-dedicada-de-storage'
    const service = buildService()

    expect(service.verifySignedUrl(PATH, signedQuery(service))).toBe(true)
  })

  it('refuses the URL signed with COOKIE_SECRET', () => {
    const service = buildService()

    Env.STORAGE_URL_SIGNING_KEY = Env.COOKIE_SECRET
    const withCookieSecret = signedQuery(service)

    Env.STORAGE_URL_SIGNING_KEY = 'chave-dedicada-de-storage'

    expect(service.verifySignedUrl(PATH, withCookieSecret)).toBe(false)
  })

  it('refuses the signature of a third key', () => {
    const service = buildService()

    Env.STORAGE_URL_SIGNING_KEY = 'chave-de-outro-ambiente'
    const fromOtherWorkspace = signedQuery(service)

    Env.STORAGE_URL_SIGNING_KEY = 'chave-dedicada-de-storage'

    expect(service.verifySignedUrl(PATH, fromOtherWorkspace)).toBe(false)
  })

  it('refuses a URL without a signature and an expired URL', () => {
    Env.STORAGE_URL_SIGNING_KEY = 'chave-dedicada-de-storage'
    const service = buildService()

    expect(
      service.verifySignedUrl(PATH, { ...QUERY, expires: '9999999999' }),
    ).toBe(false)

    const expirada = signedQuery(service)
    expirada.expires = '1'

    expect(service.verifySignedUrl(PATH, expirada)).toBe(false)
  })
})
