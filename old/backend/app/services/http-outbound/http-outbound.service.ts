import type { LookupAddress } from 'node:dns'
import { lookup } from 'node:dns/promises'
import { BlockList } from 'node:net'
import type { LookupFunction } from 'node:net'

import { Service } from 'fastify-decorators'
import { Agent, fetch, Headers } from 'undici'
import type { RequestInit, Response } from 'undici'

import { Env } from '#start/env'

import type { OutboundOptions } from './http-outbound.contract'
import {
  OUTBOUND_REFUSAL,
  HttpOutboundContract,
  OutboundRefusedError,
} from './http-outbound.contract'

/**
 * Internal target, refused by default.
 *
 * `BlockList` is from `node:net` and already unwraps IPv4-mapped IPv6
 * (`::ffff:127.0.0.1` and `::ffff:7f00:1` match the IPv4 rules), which is the
 * classic loopback disguise.
 */
const PRIVATE_TARGETS = new BlockList()

// "this network", and the `0.0.0.0` that many stacks resolve as loopback
PRIVATE_TARGETS.addSubnet('0.0.0.0', 8, 'ipv4')
PRIVATE_TARGETS.addSubnet('10.0.0.0', 8, 'ipv4') // RFC 1918
PRIVATE_TARGETS.addSubnet('100.64.0.0', 10, 'ipv4') // CGNAT
PRIVATE_TARGETS.addSubnet('127.0.0.0', 8, 'ipv4') // loopback
// Link-local. It is here that 169.254.169.254 lives, the metadata endpoint of
// AWS, GCP, Azure and DigitalOcean: instance credentials through a GET.
PRIVATE_TARGETS.addSubnet('169.254.0.0', 16, 'ipv4')
PRIVATE_TARGETS.addSubnet('172.16.0.0', 12, 'ipv4') // RFC 1918
PRIVATE_TARGETS.addSubnet('192.0.0.0', 24, 'ipv4') // IETF
PRIVATE_TARGETS.addSubnet('192.168.0.0', 16, 'ipv4') // RFC 1918
PRIVATE_TARGETS.addSubnet('198.18.0.0', 15, 'ipv4') // benchmark
PRIVATE_TARGETS.addSubnet('224.0.0.0', 4, 'ipv4') // multicast
PRIVATE_TARGETS.addSubnet('240.0.0.0', 4, 'ipv4') // reservado + broadcast

PRIVATE_TARGETS.addAddress('::', 'ipv6') // unspecified
PRIVATE_TARGETS.addAddress('::1', 'ipv6') // loopback
PRIVATE_TARGETS.addSubnet('64:ff9b::', 96, 'ipv6') // NAT64
PRIVATE_TARGETS.addSubnet('fc00::', 7, 'ipv6') // unique local
PRIVATE_TARGETS.addSubnet('fe80::', 10, 'ipv6') // link-local
PRIVATE_TARGETS.addSubnet('ff00::', 8, 'ipv6') // multicast
PRIVATE_TARGETS.addSubnet('100::', 64, 'ipv6') // discard
// 6to4 and Teredo embed an IPv4 in the address: a `2002:7f00:0001::` is the
// loopback behind a tunnel. Neither is a legitimate API target.
PRIVATE_TARGETS.addSubnet('2002::', 16, 'ipv6')
PRIVATE_TARGETS.addSubnet('2001::', 32, 'ipv6')
PRIVATE_TARGETS.addSubnet('2001:db8::', 32, 'ipv6') // documentacao

/** Accepted schemes when the caller does not say otherwise. */
const DEFAULT_PROTOCOLS = ['http:', 'https:'] as const

/**
 * Hop cap. The redirect is the classic bypass: a public host answers
 * `302` to `http://169.254.169.254/`, and `fetch` follows it silently.
 */
const MAX_REDIRECTS = 3

/** Cap of an outbound call when the caller does not pass its own. */
const DEFAULT_TIMEOUT_MS = 15_000

/**
 * Credentials that do not cross to another origin on a redirect: the
 * automatic `fetch` drops them, and the manual hop needs to do the same.
 */
const CREDENTIAL_HEADERS: ReadonlySet<string> = new Set([
  'authorization',
  'cookie',
  'proxy-authorization',
])

const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308])

/**
 * Effective port when the URL does not bring one: `URL` leaves `port` empty on the default
 * port of a special scheme, and `mongodb:` without a port connects on 27017.
 * shortcut: `mongodb+srv:` gets each target port from the SRV, which this
 * guard does not see; it only checks the nominal 27017. Upgrade: check the port in
 * `guardedLookup` when the driver exposes the target.
 */
const DEFAULT_PORTS = new Map<string, string>([
  ['http:', '80'],
  ['https:', '443'],
  ['mongodb:', '27017'],
  ['mongodb+srv:', '27017'],
])

/** Familia do `dns.lookup` -> tipo do `BlockList`. */
const BLOCKLIST_TYPE = new Map<number, 'ipv4' | 'ipv6'>([
  [4, 'ipv4'],
  [6, 'ipv6'],
])

@Service()
export default class HttpOutboundService implements HttpOutboundContract {
  async assertOutboundUrl(
    raw: string | URL,
    options: OutboundOptions = {},
  ): Promise<URL> {
    const url = this.parseOutbound(raw, options)
    this.assertPort(url, options, url)
    if (options.allowPrivate !== true) await this.resolvePublic(url)
    return url
  }

  /**
   * The redirect is followed by hand (`redirect: 'manual'`) because the
   * automatic one of `fetch` does not go through the guard: a public host answering
   * `302` to `169.254.169.254` would be enough. Each hop connects only to the
   * approved address, and a hop to another origin loses the credentials and the
   * `allowPrivate` -- which applies to the target the operator configured, not
   * to where it redirects.
   */
  async safeFetch(
    raw: string | URL,
    init: RequestInit = {},
    options: OutboundOptions = {},
  ): Promise<Response> {
    const requested = this.parseOutbound(raw, options)
    const origin = requested.origin
    const timeout = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
    let signal: AbortSignal = timeout
    if (init.signal) signal = AbortSignal.any([init.signal, timeout])

    let target = this.parseOutbound(raw, options)
    let request: RequestInit = init

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const sameOrigin = target.origin === origin
      const allowPrivate = options.allowPrivate === true && sameOrigin
      this.assertPort(target, options, requested)

      let dispatcher: Agent | undefined
      if (!allowPrivate) {
        dispatcher = this.pinnedAgent(await this.resolvePublic(target))
      }

      const response = await fetch(target, {
        ...request,
        headers: this.hopHeaders(request.headers, sameOrigin),
        redirect: 'manual',
        signal,
        dispatcher,
      })

      if (!REDIRECT_STATUS.has(response.status)) return response

      const location = response.headers.get('location')
      if (!location) return response

      target = this.parseOutbound(new URL(location, target), options)

      // 303 (and, in practice, 301/302 after POST) becomes a GET without a body, which is
      // what the automatic `fetch` would do.
      if (response.status === 303) {
        request = { ...request, method: 'GET', body: undefined }
      }
    }

    throw this.blocked(
      target.href,
      `mais de ${MAX_REDIRECTS} redirecionamentos`,
    )
  }

  /**
   * `response.text()` reads everything before the caller can measure, and
   * `content-length` is whatever the remote server wants to say -- or nothing.
   */
  async readTextWithin(response: Response, maxBytes: number): Promise<string> {
    if (!response.body) return ''

    const reader = response.body.getReader()
    const chunks: Array<Uint8Array> = []
    let total = 0
    for (;;) {
      // The undici `ReadableStream` reads `any`; the `fetch` body is bytes.
      const read: { done: boolean; value?: unknown } = await reader.read()
      if (read.done) break
      const value = read.value
      if (!(value instanceof Uint8Array)) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel()
        throw new OutboundRefusedError(
          OUTBOUND_REFUSAL.RESPONSE_TOO_LARGE,
          `Resposta remota maior que ${maxBytes} bytes`,
          `${maxBytes} bytes`,
        )
      }
      chunks.push(value)
    }

    return Buffer.concat(chunks).toString('utf8')
  }

  /**
   * The Mongo driver resolves DNS on each socket -- on the first connection, on
   * each pool reconnection and on the targets of an SRV record. Checking only before
   * opening (`assertOutboundUrl`) left two doors: the zero-TTL host that
   * answers public at check time and `127.0.0.1` at connect time (DNS rebinding), and the
   * public SRV that points inside.
   */
  guardedLookup(options: OutboundOptions = {}): LookupFunction {
    return (hostname, lookupOptions, callback): void => {
      void this.answerLookup(
        hostname,
        lookupOptions.all === true,
        options,
        callback,
      )
    }
  }

  private blocked(target: string, reason: string): OutboundRefusedError {
    return new OutboundRefusedError(
      OUTBOUND_REFUSAL.TARGET_BLOCKED,
      `Destino não permitido: ${reason}`,
      `${target}: ${reason}`,
    )
  }

  /** URL scheme and host, and the already parsed URL. */
  /**
   * Is the target port in `OUTBOUND_ALLOWED_PORTS`, or is it the one the configured
   * target declared (`trustDeclaredPort`) and the hop stays on it? The
   * comparison is by scheme + host with port, not by `origin`, which is
   * `'null'` on a non-special scheme like `mongodb:`.
   */
  private assertPort(url: URL, options: OutboundOptions, requested: URL): void {
    const port = url.port || DEFAULT_PORTS.get(url.protocol) || ''
    if (Env.OUTBOUND_ALLOWED_PORTS.includes(port)) return

    const declared =
      options.trustDeclaredPort === true &&
      url.protocol === requested.protocol &&
      url.host === requested.host
    if (declared) return

    throw this.blocked(
      url.href,
      `porta ${port || '(sem porta)'} fora de OUTBOUND_ALLOWED_PORTS`,
    )
  }

  private parseOutbound(raw: string | URL, options: OutboundOptions): URL {
    const protocols = options.protocols ?? DEFAULT_PROTOCOLS

    let url: URL
    try {
      url = new URL(raw)
    } catch {
      throw this.blocked(String(raw), 'endereço inválido')
    }

    if (!protocols.includes(url.protocol)) {
      throw this.blocked(url.href, `esquema ${url.protocol} não é aceito`)
    }

    if (!url.hostname) throw this.blocked(url.href, 'endereço sem host')

    return url
  }

  /**
   * All addresses of the host. `URL` keeps IPv6 between brackets (`[::1]`);
   * the resolver does not understand them, and without stripping them here every literal IPv6 target
   * would fall as "does not resolve" instead of as an internal address.
   *
   * `all: true` because a host with A and AAAA must be refused when
   * ANY of the records is internal: checking only the first leaves the door
   * open through the other family. The error stays with the caller.
   */
  private async lookupAll(hostname: string): Promise<Array<LookupAddress>> {
    return lookup(hostname.replace(/^\[|\]$/g, ''), {
      all: true,
      verbatim: true,
    })
  }

  /**
   * Answers the socket `lookup` callback: the whole list when requested
   * (`all`), otherwise the first address.
   */
  private answerAddresses(
    addresses: Array<LookupAddress>,
    all: boolean,
    callback: Parameters<LookupFunction>[2],
  ): void {
    if (all) {
      callback(null, addresses)
      return
    }
    const [first] = addresses
    // The caller already refused the empty list; the guard only makes that visible to the type.
    if (!first) {
      callback(new Error('Nenhum endereço aprovado'), '', 0)
      return
    }
    callback(null, first.address, first.family)
  }

  /**
   * Resolves the host and checks each address. Returns the approved addresses,
   * which are the only ones `safeFetch` connects to.
   */
  private async resolvePublic(url: URL): Promise<Array<LookupAddress>> {
    let addresses: Array<LookupAddress>
    try {
      addresses = await this.lookupAll(url.hostname)
    } catch {
      throw this.blocked(url.href, 'host não resolve')
    }

    const refused = this.refusedAddress(addresses)
    if (refused) throw this.blocked(url.href, refused)

    return addresses
  }

  /**
   * The refusal reason of the first internal or unclassified address, or
   * `null` when all are public.
   */
  private refusedAddress(addresses: Array<LookupAddress>): string | null {
    for (const { address, family } of addresses) {
      const type = BLOCKLIST_TYPE.get(family)

      // A family other than 4 and 6 does not exist in `dns.lookup`. If it shows up, it is
      // a target we do not know how to classify, and an unclassified target does not
      // pass.
      if (!type) return `família de endereço ${family}`

      if (PRIVATE_TARGETS.check(address, type)) {
        return `${address} é um endereço interno`
      }
    }

    return null
  }

  private async answerLookup(
    hostname: string,
    all: boolean,
    options: OutboundOptions,
    callback: Parameters<LookupFunction>[2],
  ): Promise<void> {
    let addresses: Array<LookupAddress>
    try {
      addresses = await this.lookupAll(hostname)
    } catch (error) {
      let failure = new Error(`Host não resolve: ${hostname}`)
      if (error instanceof Error) failure = error
      callback(failure, '', 0)
      return
    }

    if (options.allowPrivate !== true) {
      const refused = this.refusedAddress(addresses)
      if (refused) {
        callback(new Error(`Destino não permitido: ${refused}`), '', 0)
        return
      }
    }

    if (!all && addresses.length === 0) {
      callback(new Error(`Host não resolve: ${hostname}`), '', 0)
      return
    }
    this.answerAddresses(addresses, all, callback)
  }

  /**
   * An `Agent` that only connects to the already approved addresses. Without it `fetch`
   * resolved DNS again when connecting, and a zero-TTL host answered a public IP
   * at check time and `169.254.169.254` at connect time (DNS rebinding).
   */
  private pinnedAgent(addresses: Array<LookupAddress>): Agent {
    return new Agent({
      connect: {
        lookup: (_hostname, options, callback): void => {
          this.answerAddresses(addresses, options.all === true, callback)
        },
      },
    })
  }

  /** Headers of the hop, without credentials when the origin changes. */
  private hopHeaders(
    headers: RequestInit['headers'],
    sameOrigin: boolean,
  ): Headers {
    const next = new Headers()
    new Headers(headers ?? undefined).forEach((value, key) => {
      if (!sameOrigin && CREDENTIAL_HEADERS.has(key)) return
      next.set(key, value)
    })
    return next
  }
}
