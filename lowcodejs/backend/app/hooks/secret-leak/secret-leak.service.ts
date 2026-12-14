import type { FastifyReply, FastifyRequest } from 'fastify'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { Env } from '#start/env'

import { SecretLeakHookContract } from './secret-leak.contract'

/**
 * The shapes of secrets that cannot come out in a response.
 *
 * They were only the bcrypt hash prefixes, under the argument that the other
 * secrets (API key, SMTP password) live in the Setting and its per-audience
 * projection was already tested. That held for the projection, not for the
 * dozens of routes that return whatever they want.
 *
 * Each pattern is **anchored** on a prefix or a known shape, never on
 * entropy: the legitimate response carries ids, slugs and S3 pre-signed URLs, with
 * a hexadecimal signature and `AKIA...` in the `X-Amz-Credential` inside it. A
 * greedy detector throws under `NODE_ENV=test`, brings down the whole e2e suite and
 * points to nothing. That is why `AKIA` stays out.
 */
/**
 * JWT: three base64url segments, and the first one starts with `eyJ` (`{"`).
 *
 * Same answer as `/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/`,
 * in linear time. That regex ran the first segment to the end of the string
 * from every `eyJ` and backtracked looking for the `.`: a stored row value of
 * `-eyJ` repeated, read on every response, froze the event loop for seconds.
 * Here the dotted shape is only tried at the start of a token run, so each
 * run is scanned a bounded number of times, and the `eyJ` is then looked up
 * inside the run before the first dot (at its start or after a `-`, which is
 * where `\b` holds inside a run).
 */
class JwtShape {
  private static readonly DOTTED =
    /(?<![A-Za-z0-9_-])(?=([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10})/g

  private static readonly HEADER = /(?:^|-)eyJ[A-Za-z0-9_-]{10}/

  static test(value: string): boolean {
    for (const match of value.matchAll(JwtShape.DOTTED)) {
      if (JwtShape.HEADER.test(match[1] ?? '')) return true
    }
    return false
  }
}

const SECRET_PATTERNS = {
  /** What `PasswordContract.hash` produces: `$2a$10$` + 53. */
  'hash bcrypt': /\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/,
  'token JWT': JwtShape,
  /** `Authorization: Bearer <token>` ecoado dentro do corpo. */
  'token portador': /\bBearer\s+[A-Za-z0-9._~+/-]{20,}/,
  /**
   * The OpenAI and Anthropic key — the Setting's `LLM_API_KEY`. No hyphen
   * after the prefix on purpose: `sk-` followed by a hyphen is a table slug.
   */
  'chave de API': /\bsk-(?:proj-|ant-api\d{2}-)?[A-Za-z0-9_]{20,}/,
  /** GitHub access token. */
  'token do GitHub': /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}/,
  /** Slack bot or user token. */
  'token do Slack': /\bxox[baprs]-[A-Za-z0-9-]{10,}/,
  /** Hash argon2 (`crypto.argon2` do Node, PHC string). */
  'hash argon2':
    /\$argon2(?:id|i|d)\$v=\d+\$m=\d+,t=\d+,p=\d+\$[A-Za-z0-9+/]{11,}\$[A-Za-z0-9+/]{16,}/,
  /**
   * A database, queue or SMTP URL with user and password (`DATABASE_URL`,
   * `REDIS_URL`, the string a connection error echoes). Quantifiers with a
   * ceiling: without it, `mongodb://` followed by long text without `@` cost
   * quadratic time.
   */
  'URL com credencial':
    /\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|rediss?|amqps?|smtps?):\/\/[^\s:/@]{1,256}:[^\s/@]{1,256}@/,
  /** The JWT key (`JWT_PRIVATE_KEY`) or any other in PEM. */
  'chave privada': /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/,
  /**
   * A Setting credential encrypted at rest (`enc:v<n>:iv:tag:data`, see
   * `secret-crypto.base.ts`): SMTP password, storage key, MCP token.
   * Encrypted, it only comes out in a response if someone returned the raw document.
   */
  'segredo cifrado':
    /\benc:v\d+:[A-Za-z0-9+/=]{16,}:[A-Za-z0-9+/=]{16,}:[A-Za-z0-9+/=]+/,
} as const

/**
 * The server's own secret, compared by value: the wizard bootstrap one,
 * the cookie one, the JWT key and the signing and encryption ones. It has no
 * recognizable shape, so the detection is by equality. Below 16
 * characters it stays out: a short value would match common text.
 */
const MIN_SERVER_SECRET_LENGTH = 16

/** The shortest pattern (`xox?-` + 10) needs 15 characters. */
const MIN_SECRET_LENGTH = 15

/**
 * Depth enough for a row with a fields group and a populated relation,
 * with room to spare: it was 6, and a secret at the seventh level passed silently. The sweep
 * is linear in the payload size, so the ceiling only cuts pathological recursion.
 */
const MAX_DEPTH = 16

/**
 * The already serialized body `onSend` reads: API data sent as a string
 * (CSV export, hand-built JSON). A page, a served file and a stream stay
 * out: they are not API data, and a user file may contain anything.
 */
const SENT_CONTENT_TYPES = ['text/csv', 'application/json'] as const

/** Where the secret was in the payload and what kind it is. */
type Leak = { path: string; kind: string }

/**
 * A detector, and not a fix: the row password mask belongs to the caller
 * (`RowSecrecyContract`), and a new route that forgets it just answers with the
 * hash inside. Masking inside every read would corrupt the read-modify-
 * write (the mask would become the stored value). So the leak stays loud: in
 * tests it throws and points to the route; in production it records and lets it pass.
 */
@Service()
export default class SecretLeakHookService implements SecretLeakHookContract {
  /** The requests whose object payload `preSerialization` already read. */
  private readonly scanned = new WeakSet<FastifyRequest>()

  /** Read once: `Env` is pinned at boot. */
  private readonly serverSecrets: ReadonlyArray<string> = [
    Env.SETUP_BOOTSTRAP_SECRET,
    Env.COOKIE_SECRET,
    Env.JWT_PRIVATE_KEY,
    Env.STORAGE_URL_SIGNING_KEY,
    Env.PASSWORDS_ENCRYPTION_KEY,
    Env.PASSWORDS_ENCRYPTION_KEY_PREVIOUS ?? '',
  ].filter((secret) => secret.length >= MIN_SERVER_SECRET_LENGTH)

  private matchSecret(value: string): string | null {
    if (value.length < MIN_SECRET_LENGTH) return null

    for (const [kind, pattern] of Object.entries(SECRET_PATTERNS)) {
      if (pattern.test(value)) return kind
    }

    if (this.serverSecrets.some((secret) => value.includes(secret))) {
      return 'segredo do servidor'
    }

    return null
  }

  /** The path to the first secret found, or `null`. */
  private findLeak(value: unknown, path: string, depth: number): Leak | null {
    if (depth > MAX_DEPTH) return null

    if (typeof value === 'string') {
      const kind = this.matchSecret(value)
      if (kind) return { path, kind }
      return null
    }

    if (Array.isArray(value)) {
      for (const [index, item] of value.entries()) {
        const found = this.findLeak(item, `${path}[${index}]`, depth + 1)
        if (found) return found
      }
      return null
    }

    if (!value || typeof value !== 'object') return null

    for (const [key, item] of Object.entries(value)) {
      let child = key
      if (path) child = `${path}.${key}`

      const found = this.findLeak(item, child, depth + 1)
      if (found) return found
    }

    return null
  }

  /**
   * `async` **is required**, and not style: Fastify's `onSendHookRunner`
   * passes `next` as the fourth argument and only goes on with the chain if the return is
   * a thenable. A synchronous handler that ignores `next` and returns a plain value
   * stops the response there, silently — every API route hangs. That is how it was when
   * this hook was born synchronous; that is why `boot:check` issues a request.
   */
  async handle(request: FastifyRequest, payload: unknown): Promise<unknown> {
    this.scanned.add(request)
    const leak = this.findLeak(payload, '', 0)
    if (!leak) return payload

    const where = `${request.method} ${request.url} -> ${leak.path}`
    const message = `[secret-leak] ${leak.kind} na resposta: ${where}`
    logger.error(message)

    // In tests the e2e needs to fail pointing to the route; in production the response
    // goes on, because bringing down the route because of the detection would be worse than the
    // already recorded leak itself.
    if (Env.isTest()) {
      throw new Error(message)
    }

    return payload
  }

  /**
   * `preSerialization` does not run when the payload is already a string, Buffer or
   * stream (https://fastify.dev/docs/latest/Reference/Hooks/#preserialization),
   * and every CSV export comes out like that. Here the serialized CSV and JSON body that
   * did not go through `handle` is read as text. `async` for the same reason as
   * `handle`.
   */
  async handleSent(
    request: FastifyRequest,
    reply: FastifyReply,
    payload: unknown,
  ): Promise<unknown> {
    if (this.scanned.has(request)) return payload
    if (typeof payload !== 'string') return payload

    const contentType = String(reply.getHeader('content-type') ?? '')
    const isData = SENT_CONTENT_TYPES.some((type) =>
      contentType.startsWith(type),
    )
    if (!isData) return payload

    return this.handle(request, payload)
  }
}
