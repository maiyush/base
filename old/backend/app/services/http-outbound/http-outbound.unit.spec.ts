/// <reference types="vite/client" />
import type * as Undici from 'undici'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Env } from '#start/env'
import { itemAt } from '#tests/item-fixtures'
import { useOutboundMocks } from '#tests/outbound-fixtures'

const lookupMock = vi.hoisted(() => vi.fn())
vi.mock('node:dns/promises', () => ({ lookup: lookupMock }))

// Only `fetch` is fake: `Agent`, `Headers` and `Response` are those of undici,
// which is the implementation `safeFetch` uses.
const fetchMock = vi.hoisted(() => vi.fn())
vi.mock('undici', async (importOriginal) => ({
  ...(await importOriginal<typeof Undici>()),
  fetch: fetchMock,
}))

const { Agent, Response } = await import('undici')
const { realOutbound } = await import('#tests/outbound-fixtures')
const { HttpOutboundFake } = await import('./http-outbound.fake')
const { HttpOutboundContract } = await import('./http-outbound.contract')

// No container: the real guard, over the fake `fetch` and DNS above.
const outbound = realOutbound()

/**
 * Several places of the backend open a connection to a URL the operator writes, and
 * the apps repository follows a URL coming from the remote catalog. None validated the scheme,
 * resolved DNS before connecting, refused an internal IP or limited
 * redirects.
 *
 * The two paths this spec covers and that the block list alone does NOT
 * close: the public domain that resolves to an internal IP, and the `302` to the
 * cloud metadata endpoint.
 */

/**
 * Fake resolver, so the spec does not depend on DNS: an IP literal resolves
 * to itself and `localhost` to the loopback, which is what the real `dns.lookup`
 * does.
 */
useOutboundMocks(lookupMock, fetchMock)

/** Resolves every host to `address`, as a DNS under attacker control would. */
function resolveTo(address: string, family: number): void {
  lookupMock.mockResolvedValue([{ address, family }])
}

/** Every `fetch` call answers `response()`. */
function respond(response: () => InstanceType<typeof Response>): void {
  fetchMock.mockImplementation(async () => response())
}

describe('http-outbound > scheme allowlist', () => {
  it.each(['file:///etc/passwd', 'gopher://host/', 'ftp://host/x'])(
    'refuses %s',
    async (url) => {
      await expect(outbound.assertOutboundUrl(url)).rejects.toMatchObject({
        code: 'OUTBOUND_TARGET_BLOCKED',
      })
    },
  )

  it('accepts the scheme declared by the caller', async () => {
    resolveTo('93.184.216.34', 4)

    const url = await outbound.assertOutboundUrl(
      'mongodb://exemplo.com:27017',
      {
        protocols: ['mongodb:', 'mongodb+srv:'],
      },
    )

    expect(url.hostname).toBe('exemplo.com')
  })
})

/**
 * A public target on any port was reachable: the SMTP, the Redis or the panel
 * of another service on the same public host answered the server. Outside
 * `OUTBOUND_ALLOWED_PORTS` only the port the configured target itself
 * declares (`trustDeclaredPort`) passes, and only for the same origin.
 */
describe('http-outbound > portas permitidas', () => {
  const original = Env.OUTBOUND_ALLOWED_PORTS

  beforeEach(() => {
    Env.OUTBOUND_ALLOWED_PORTS = ['80', '443']
    resolveTo('93.184.216.34', 4)
  })

  afterEach(() => {
    Env.OUTBOUND_ALLOWED_PORTS = original
  })

  it('accepts the scheme default port', async () => {
    await expect(
      outbound.assertOutboundUrl('https://exemplo.com/x'),
    ).resolves.toBeInstanceOf(URL)
    await expect(
      outbound.assertOutboundUrl('http://exemplo.com:80/x'),
    ).resolves.toBeInstanceOf(URL)
  })

  it('refuses a port outside the list', async () => {
    await expect(
      outbound.assertOutboundUrl('https://exemplo.com:6379/'),
    ).rejects.toMatchObject({ code: 'OUTBOUND_TARGET_BLOCKED' })
  })

  it('refuses the default mongodb port outside the list', async () => {
    await expect(
      outbound.assertOutboundUrl('mongodb://exemplo.com', {
        protocols: ['mongodb:'],
      }),
    ).rejects.toMatchObject({ code: 'OUTBOUND_TARGET_BLOCKED' })
  })

  it('accepts the port listed in OUTBOUND_ALLOWED_PORTS', async () => {
    Env.OUTBOUND_ALLOWED_PORTS = ['80', '443', '27017']

    await expect(
      outbound.assertOutboundUrl('mongodb://exemplo.com:27017', {
        protocols: ['mongodb:'],
      }),
    ).resolves.toBeInstanceOf(URL)
  })

  it('a port outside the list does not pass just for being an allowed internal target', async () => {
    await expect(
      outbound.assertOutboundUrl('http://localhost:9000', {
        allowPrivate: true,
      }),
    ).rejects.toMatchObject({ code: 'OUTBOUND_TARGET_BLOCKED' })
  })

  it('accepts the port the configured target declares', async () => {
    respond(() => new Response('ok', { status: 200 }))

    const response = await outbound.safeFetch(
      'http://ollama.example:11434/v1/chat',
      {},
      { trustDeclaredPort: true },
    )

    expect(response.status).toBe(200)
  })

  it('the declared port does not apply to the redirect to another origin', async () => {
    respond(
      () =>
        new Response(null, {
          status: 302,
          headers: { location: 'http://outro.example:11434/x' },
        }),
    )

    await expect(
      outbound.safeFetch(
        'http://ollama.example:11434/v1/chat',
        {},
        { trustDeclaredPort: true },
      ),
    ).rejects.toMatchObject({ code: 'OUTBOUND_TARGET_BLOCKED' })
  })
})

describe('http-outbound > destino interno', () => {
  it.each([
    ['loopback', 'http://127.0.0.1:9000/'],
    ['loopback por nome', 'http://localhost:9000/'],
    ['metadados de nuvem', 'http://169.254.169.254/latest/meta-data/'],
    ['RFC 1918 (10)', 'http://10.0.0.5/'],
    ['RFC 1918 (172.16)', 'http://172.16.3.4/'],
    ['RFC 1918 (192.168)', 'http://192.168.1.1/'],
    ['loopback IPv6', 'http://[::1]:8080/'],
    ['IPv4 mapeado em IPv6', 'http://[::ffff:127.0.0.1]/'],
    ['6to4 embutindo o loopback', 'http://[2002:7f00:1::]/'],
    ['Teredo', 'http://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/'],
  ])('refuses %s', async (_label, url) => {
    await expect(outbound.assertOutboundUrl(url)).rejects.toMatchObject({
      code: 'OUTBOUND_TARGET_BLOCKED',
    })
  })

  it('refuses a public domain that RESOLVES to an internal IP', async () => {
    resolveTo('169.254.169.254', 4)

    await expect(
      outbound.assertOutboundUrl('https://parece-inocente.example/'),
    ).rejects.toMatchObject({ code: 'OUTBOUND_TARGET_BLOCKED' })
  })

  it('refuses when only the AAAA record is internal', async () => {
    lookupMock.mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
      { address: '::1', family: 6 },
    ])

    await expect(
      outbound.assertOutboundUrl('https://duas-familias.example/'),
    ).rejects.toMatchObject({ code: 'OUTBOUND_TARGET_BLOCKED' })
  })

  it('accepts a public target', async () => {
    resolveTo('93.184.216.34', 4)

    const url = await outbound.assertOutboundUrl('https://exemplo.com/catalog')

    expect(url.href).toBe('https://exemplo.com/catalog')
  })

  it('allows internal only with allowPrivate, for the test S3 storage', async () => {
    const url = await outbound.assertOutboundUrl('http://localhost:9000', {
      allowPrivate: true,
    })

    expect(url.port).toBe('9000')
  })
})

describe('http-outbound > redirecionamento', () => {
  it('refuses the 302 that points to the metadata endpoint', async () => {
    resolveTo('93.184.216.34', 4)

    respond(
      () =>
        new Response(null, {
          status: 302,
          headers: { location: 'http://169.254.169.254/latest/meta-data/' },
        }),
    )

    await expect(
      outbound.safeFetch('https://exemplo.com/pacote'),
    ).rejects.toMatchObject({ code: 'OUTBOUND_TARGET_BLOCKED' })
  })

  it('stops after 3 hops', async () => {
    resolveTo('93.184.216.34', 4)

    respond(
      () =>
        new Response(null, {
          status: 302,
          headers: { location: 'https://exemplo.com/de-novo' },
        }),
    )

    await expect(
      outbound.safeFetch('https://exemplo.com/pacote'),
    ).rejects.toMatchObject({ code: 'OUTBOUND_TARGET_BLOCKED' })
  })

  it('returns the response when there is no redirect', async () => {
    resolveTo('93.184.216.34', 4)

    respond(() => new Response('ok', { status: 200 }))

    const response = await outbound.safeFetch('https://exemplo.com/pacote')
    expect(response.status).toBe(200)
  })
})

describe('http-outbound > conexao', () => {
  /**
   * Checking DNS and then letting `fetch` resolve again opens the
   * DNS rebinding window: zero TTL, public IP at check time and internal at connect time.
   */
  it('connects with an Agent pinned to the approved address, and with a timeout', async () => {
    resolveTo('93.184.216.34', 4)
    respond(() => new Response('ok', { status: 200 }))

    await outbound.safeFetch('https://exemplo.com/pacote')

    const [, init] = itemAt(fetchMock.mock.calls, 0)
    expect(init.dispatcher).toBeInstanceOf(Agent)
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('allowPrivate does not follow the redirect to another origin', async () => {
    respond(
      () =>
        new Response(null, {
          status: 302,
          headers: { location: 'http://169.254.169.254/latest/meta-data/' },
        }),
    )

    await expect(
      outbound.safeFetch(
        'http://localhost:9000/catalog',
        {},
        { allowPrivate: true },
      ),
    ).rejects.toMatchObject({ code: 'OUTBOUND_TARGET_BLOCKED' })
  })

  it('credentials do not cross to another origin', async () => {
    resolveTo('93.184.216.34', 4)
    fetchMock
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: 'https://outro.example/x' },
        }),
      )
      .mockResolvedValueOnce(new Response('ok', { status: 200 }))

    await outbound.safeFetch('https://exemplo.com/pacote', {
      headers: { Authorization: 'Bearer segredo', Accept: 'text/plain' },
    })

    const [, first] = itemAt(fetchMock.mock.calls, 0)
    const [, second] = itemAt(fetchMock.mock.calls, 1)
    expect(first.headers.get('authorization')).toBe('Bearer segredo')
    expect(second.headers.get('authorization')).toBeNull()
    expect(second.headers.get('accept')).toBe('text/plain')
  })
})

/**
 * Whoever opens the socket on their own (the Mongo driver) resolves DNS
 * again on each connection. The check before opening saw the host once;
 * `guardedLookup` is what refuses the internal IP at connect time.
 */
describe('http-outbound > guardedLookup', () => {
  type Answer = { error: Error | null; address: unknown; family?: number }

  function ask(
    hostname: string,
    options: { all?: boolean },
    allowPrivate = false,
  ): Promise<Answer> {
    return new Promise((resolve) => {
      outbound.guardedLookup({ allowPrivate })(
        hostname,
        options,
        (error, address, family) => resolve({ error, address, family }),
      )
    })
  }

  it('refuses the host that, at connect time, resolves inside', async () => {
    resolveTo('127.0.0.1', 4)
    const answer = await ask('publico.example', {})
    expect(answer.error?.message).toContain('127.0.0.1')
  })

  it('refuses when any record is internal, also with all', async () => {
    lookupMock.mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
      { address: '::1', family: 6 },
    ])
    const answer = await ask('publico.example', { all: true })
    expect(answer.error).not.toBeNull()
  })

  it('returns the public address in the shape the socket asked for', async () => {
    resolveTo('93.184.216.34', 4)
    expect(await ask('publico.example', {})).toMatchObject({
      error: null,
      address: '93.184.216.34',
      family: 4,
    })
    expect(await ask('publico.example', { all: true })).toMatchObject({
      error: null,
      address: [{ address: '93.184.216.34', family: 4 }],
    })
  })

  it('allows internal only with allowPrivate', async () => {
    const answer = await ask('localhost', {}, true)
    expect(answer).toMatchObject({ error: null, address: '127.0.0.1' })
  })
})

describe('http-outbound > readTextWithin', () => {
  it('reads the body within the cap', async () => {
    const text = await outbound.readTextWithin(new Response('abc'), 3)
    expect(text).toBe('abc')
  })

  it('stops at the cap instead of reading everything', async () => {
    await expect(
      outbound.readTextWithin(new Response('x'.repeat(1024)), 100),
    ).rejects.toMatchObject({ code: 'OUTBOUND_RESPONSE_TOO_LARGE' })
  })
})

describe('HttpOutboundFake', () => {
  it('honors the contract and answers the fixed route, keeping the request', async () => {
    const outboundFake = new HttpOutboundFake().respondJson(
      'https://repo.example.com/apps',
      { apps: [] },
    )

    expect(outboundFake).toBeInstanceOf(HttpOutboundContract)
    const response = await outboundFake.safeFetch(
      'https://repo.example.com/apps',
    )

    expect(await response.json()).toEqual({ apps: [] })
    expect(outboundFake.requests.map((request) => request.url)).toEqual([
      'https://repo.example.com/apps',
    ])
    expect(
      (await outboundFake.safeFetch('https://repo.example.com/x')).status,
    ).toBe(404)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuses the blocked host like the real guard, in fetch and in lookup', async () => {
    const outboundFake = new HttpOutboundFake()
    outboundFake.blocked.add('169.254.169.254')

    await expect(
      outboundFake.safeFetch('http://169.254.169.254/latest'),
    ).rejects.toMatchObject({ code: 'OUTBOUND_TARGET_BLOCKED' })
    const refused = await new Promise((resolve) => {
      outboundFake.guardedLookup()('169.254.169.254', {}, resolve)
    })
    expect(refused).toMatchObject({ code: 'OUTBOUND_TARGET_BLOCKED' })
  })

  it('cuts the response above the cap', async () => {
    await expect(
      new HttpOutboundFake().readTextWithin(new Response('x'.repeat(10)), 5),
    ).rejects.toMatchObject({ code: 'OUTBOUND_RESPONSE_TOO_LARGE' })
  })
})
