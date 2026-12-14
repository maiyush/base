import { afterEach, describe, expect, it } from 'vitest'

import { EnvReader } from '#start/env'

/**
 * `ALLOWED_ORIGINS` and `TRUST_PROXY` were renamed to `CORS_ORIGINS` and
 * `TRUSTED_PROXIES`. Installations still carry the old names in their `.env`,
 * and dropping them silently would put CORS and the proxy trust back on the
 * default, so the old name keeps working for one release cycle.
 */
describe('legacyAlias', () => {
  afterEach(() => {
    delete process.env.ALIAS_CURRENT_TEST
    delete process.env.ALIAS_LEGACY_TEST
  })

  it('fills the current key from the legacy one', () => {
    process.env.ALIAS_LEGACY_TEST = 'https://painel.exemplo.com'

    EnvReader.legacyAlias('ALIAS_CURRENT_TEST', 'ALIAS_LEGACY_TEST')

    expect(process.env.ALIAS_CURRENT_TEST).toBe('https://painel.exemplo.com')
  })

  it('keeps the current key when both are set', () => {
    process.env.ALIAS_CURRENT_TEST = '10.0.0.0/8'
    process.env.ALIAS_LEGACY_TEST = '172.16.0.0/12'

    EnvReader.legacyAlias('ALIAS_CURRENT_TEST', 'ALIAS_LEGACY_TEST')

    expect(process.env.ALIAS_CURRENT_TEST).toBe('10.0.0.0/8')
  })

  it('leaves the current key absent when neither is set', () => {
    EnvReader.legacyAlias('ALIAS_CURRENT_TEST', 'ALIAS_LEGACY_TEST')

    expect(process.env.ALIAS_CURRENT_TEST).toBeUndefined()
  })
})
