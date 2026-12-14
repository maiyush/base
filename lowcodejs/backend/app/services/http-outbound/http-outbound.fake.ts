import type { LookupFunction } from 'node:net'

import type { RequestInit } from 'undici'
import { Response } from 'undici'

import {
  OUTBOUND_REFUSAL,
  HttpOutboundContract,
  OutboundRefusedError,
} from './http-outbound.contract'

/** An address from TEST-NET-3 (RFC 5737): public, and never routed. */
const FAKE_ADDRESS = '203.0.113.10'

/**
 * Outbound HTTP without network or DNS, for unit specs of a consumer
 * (`domain.md` §10: mock only at the external boundary). The spec sets the
 * answer per URL in `routes` and the hosts the guard refuses in `blocked`;
 * every request lands in `requests`. An unknown URL answers 404. The SSRF
 * guard itself is proven against the real service (`http-outbound.unit.spec.ts`).
 */
export class HttpOutboundFake extends HttpOutboundContract {
  readonly routes = new Map<string, () => Response>()
  readonly blocked = new Set<string>()
  readonly requests: Array<{
    readonly url: string
    readonly init?: RequestInit
  }> = []

  /** Answers `body` as JSON for `url`. */
  respondJson(url: string, body: unknown, status = 200): this {
    this.routes.set(url, () => Response.json(body, { status }))
    return this
  }

  assertOutboundUrl(raw: string | URL): Promise<URL> {
    const url = new URL(raw)
    if (this.blocked.has(url.hostname)) {
      return Promise.reject(
        new OutboundRefusedError(
          OUTBOUND_REFUSAL.TARGET_BLOCKED,
          'Destino de saída não permitido',
          url.hostname,
        ),
      )
    }
    return Promise.resolve(url)
  }

  async safeFetch(raw: string | URL, init?: RequestInit): Promise<Response> {
    const url = await this.assertOutboundUrl(raw)
    this.requests.push({ url: url.href, init })
    const route = this.routes.get(url.href)
    if (!route) return new Response('', { status: 404 })
    return route()
  }

  async readTextWithin(response: Response, maxBytes: number): Promise<string> {
    const text = await response.text()
    if (Buffer.byteLength(text) > maxBytes) {
      throw new OutboundRefusedError(
        OUTBOUND_REFUSAL.RESPONSE_TOO_LARGE,
        'Resposta acima do limite',
        `${Buffer.byteLength(text)} > ${maxBytes}`,
      )
    }
    return text
  }

  guardedLookup(): LookupFunction {
    return (hostname, _options, callback) => {
      if (this.blocked.has(hostname)) {
        callback(
          new OutboundRefusedError(
            OUTBOUND_REFUSAL.TARGET_BLOCKED,
            'Destino de saída não permitido',
            hostname,
          ),
          '',
        )
        return
      }
      callback(null, FAKE_ADDRESS, 4)
    }
  }
}
