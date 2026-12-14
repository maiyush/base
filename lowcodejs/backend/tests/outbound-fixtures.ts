import { isIP } from 'node:net'

import type { ServiceMock } from 'fastify-decorators/testing'
import { configureServiceTest } from 'fastify-decorators/testing'
import type { Mock } from 'vitest'
import { afterEach, beforeEach } from 'vitest'

import { HttpOutboundContract } from '#services/http-outbound/http-outbound.contract'
import HttpOutboundService from '#services/http-outbound/http-outbound.service'
import { provide } from '#tests/di-fixtures'

/**
 * The network egress harness of the SSRF specs. The `vi.hoisted`/`vi.mock` of
 * `node:dns/promises` and `undici` stay in each spec — they are hoisted per file and
 * do not work from inside a helper. Only the resolver and the hooks come from here.
 */

type LookupResult = Array<{ address: string; family: number }>

/**
 * A fake resolver, so the spec does not depend on DNS: an IP literal resolves
 * to itself and each host of `map` to its address. The rest falls into
 * `fallback` — an address, or `'ENOTFOUND'` to throw like the real DNS.
 */
export function fakeLookup(
  map: Record<string, string> = { localhost: '127.0.0.1' },
  fallback = 'ENOTFOUND',
): (hostname: string) => Promise<LookupResult> {
  return async (hostname: string): Promise<LookupResult> => {
    const family = isIP(hostname)
    if (family) return [{ address: hostname, family }]
    const address = map[hostname] ?? fallback
    if (address === 'ENOTFOUND') throw new Error('ENOTFOUND')
    return [{ address, family: isIP(address) }]
  }
}

/**
 * Plugs the resolver into `lookupMock` before each case and resets both mocks
 * afterwards.
 */
export function useOutboundMocks(
  lookupMock: Mock,
  fetchMock: Mock,
  resolver: (hostname: string) => Promise<LookupResult> = fakeLookup(),
): void {
  beforeEach(() => {
    lookupMock.mockImplementation(resolver)
  })

  afterEach(() => {
    lookupMock.mockReset()
    fetchMock.mockReset()
  })
}

/**
 * The real egress guard, for a unit spec that builds the consumer with
 * `configureServiceTest` without the container: the fake `fetch` and DNS come in
 * through the spec's `vi.mock`, and the guard really runs over them.
 */
export function realOutbound(): HttpOutboundContract {
  return configureServiceTest({ service: HttpOutboundService })
}

/** The `configureServiceTest` mock that delivers `outbound` through the token. */
export function provideOutbound(
  outbound: HttpOutboundContract = realOutbound(),
): ServiceMock {
  return provide(HttpOutboundContract, outbound)
}
