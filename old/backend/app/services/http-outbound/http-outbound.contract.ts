import type { LookupFunction } from 'node:net'

import type { RequestInit, Response } from 'undici'

export type OutboundOptions = {
  /** Accepted schemes, with colon (`'https:'`). */
  readonly protocols?: ReadonlyArray<string>
  /**
   * Allows an internal target. It exists because there is a legitimate consumer in
   * development -- the test S3 storage of `backend/docker-compose.yml`
   * (`http://localhost:9100`), a source Mongo at
   * `127.0.0.1` --, and not to bypass the guard in production. Whoever turns this on
   * reads an explicit environment variable, and the default is always `false`.
   */
  readonly allowPrivate?: boolean
  /**
   * Accepts the requested URL port even outside `OUTBOUND_ALLOWED_PORTS`, only
   * for the same origin (a redirect to another origin goes back to the list). For the
   * target the administrator wrote in the Setting with the port spelled out --
   * `LLM_BASE_URL`, `MCP_SERVER_URL` --, never for a URL coming from outside.
   */
  readonly trustDeclaredPort?: boolean
  /** Cap of the whole call, redirects included. Default: 15 s. */
  readonly timeoutMs?: number
}

/** Why the guard refused: target or response size. */
export const OUTBOUND_REFUSAL = {
  TARGET_BLOCKED: 'OUTBOUND_TARGET_BLOCKED',
  RESPONSE_TOO_LARGE: 'OUTBOUND_RESPONSE_TOO_LARGE',
} as const

export type OutboundRefusal =
  (typeof OUTBOUND_REFUSAL)[keyof typeof OUTBOUND_REFUSAL]

/**
 * The guard refusal, as a fact and not as an HTTP response. The caller decides
 * what it becomes: the apps catalog translates it into `REPOSITORY_NOT_CONFIGURED`, the
 * transcription into `API_URL_REJECTED`, the import into `IMPORT_SOURCE_REJECTED`. The
 * error literal lives in the use-case, where `openapi:generate` reads it.
 */
export class OutboundRefusedError extends Error {
  constructor(
    readonly code: OutboundRefusal,
    message: string,
    /** The target and the reason, for the log; never goes to the client. */
    readonly detail: string,
  ) {
    super(message)
  }
}

/**
 * Single outbound target guard (SSRF).
 *
 * Several places of the backend open a connection to a URL the operator writes
 * (`REPOSITORY_URL`, `LLM_BASE_URL`, `STORAGE_ENDPOINT`, the transcription
 * `apiUrl`, the import connection string), and the apps repository follows
 * a URL coming from the remote catalog. None validated the scheme, resolved DNS
 * before connecting, refused an internal IP or limited redirects -- and
 * `MANAGE_SETTINGS` is enough to write any of them.
 *
 * A contract because it is external I/O (DNS and network): the consumer injects this token and
 * the spec swaps the implementation, instead of `vi.mock` of the module. Every refusal comes out
 * as `OutboundRefusedError`.
 */
export abstract class HttpOutboundContract {
  /**
   * Validates the scheme and host of an outbound URL and returns the already parsed URL.
   *
   * DNS is resolved BEFORE connecting and the resolved IP is checked: without that
   * a public domain pointing to `169.254.169.254` goes straight through.
   *
   * Caveat: whoever only calls this method and then opens the connection on their
   * own resolves DNS again when connecting. For HTTP, `safeFetch` connects
   * to the approved address; for a socket opened by a driver (the source Mongo),
   * `guardedLookup` checks the IP on each connection, SRV targets included. S3
   * still only goes through this check.
   */
  abstract assertOutboundUrl(
    raw: string | URL,
    options?: OutboundOptions,
  ): Promise<URL>

  /**
   * `fetch` with the target validated at each hop, redirects followed by
   * hand, the connection pinned to the approved address and credentials dropped when the
   * origin changes.
   */
  abstract safeFetch(
    raw: string | URL,
    init?: RequestInit,
    options?: OutboundOptions,
  ): Promise<Response>

  /** The response body as text, stopping at the byte cap. */
  abstract readTextWithin(response: Response, maxBytes: number): Promise<string>

  /**
   * Socket `lookup` that refuses an internal target **at connect time**,
   * for whoever opens the connection on their own (the Mongo driver).
   */
  abstract guardedLookup(options?: OutboundOptions): LookupFunction
}
