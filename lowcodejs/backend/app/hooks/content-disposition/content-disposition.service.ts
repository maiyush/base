import type { FastifyReply, FastifyRequest } from 'fastify'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ResponseEnvelope } from '#core/response'
import { ErrorText } from '#exceptions/http.exception'
import I18nService from '#services/i18n/i18n.service'
import { StorageContract } from '#services/storage/storage.contract'
import type {
  DispositionMode,
  StorageDriver,
} from '#services/storage-config/storage-config.contract'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import StorageMetaCacheService from '#services/storage-meta-cache/storage-meta-cache.service'

/** `?download=` values that ask for display instead of download. */
const INLINE_REQUEST: ReadonlySet<string> = new Set(['0', 'false', 'inline'])

// Server-generated names: today a `randomUUID()`, before that 16 hex bytes,
// and before that a number of up to 8 digits. All three forms count, otherwise
// already stored files would lose the immutable cache. Everything else
// (logo-small.webp, etc.) is a `staticName` and can be overwritten under the
// same URL, so it needs revalidation in the browser.
const HASH_NAME_PATTERNS: ReadonlyArray<RegExp> = [
  /^\d{1,8}$/,
  /^[0-9a-f]{32}$/,
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
]

const STATIC_CACHE_CONTROL = 'no-cache, must-revalidate'
const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable'

@Service()
export default class ContentDispositionHookService {
  constructor(
    private readonly config: StorageConfigContract,
    private readonly metaCache: StorageMetaCacheService,
    private readonly storage: StorageContract,
    private readonly i18n: I18nService,
  ) {}

  /**
   * `attachment` by default, and `inline` only when the URL asks **and** the type is
   * in the image allowlist.
   *
   * It was the opposite: with no parameter at all the file came out `inline`, with the
   * `content-type` the upload declared. An `.html` or an `.svg` sent by
   * a user executed on the API origin, with the session of whoever opened the
   * link.
   */
  private resolveDisposition(
    download: string | null,
    mimetype: string | null,
  ): DispositionMode {
    // The allowlist and the rule live in the storage contract, because the S3 driver
    // consumes both too. Here only the translation of the URL `?download=`
    // into the boolean intention the rule expects stays.
    const wantsInline = download !== null && INLINE_REQUEST.has(download)

    return this.config.resolveDisposition(wantsInline, mimetype)
  }

  private isStaticFilename(filename: string): boolean {
    // The environment prefix (`<slug>/`) is part of the key, but not of the name:
    // without discarding it, every file of a non-default environment was classified
    // as static and lost the immutable cache.
    const base = filename.slice(filename.lastIndexOf('/') + 1)
    const dotIndex = base.lastIndexOf('.')
    let stem = base
    if (dotIndex !== -1) stem = base.slice(0, dotIndex)
    return !HASH_NAME_PATTERNS.some((pattern) => pattern.test(stem))
  }

  async handle(
    request: FastifyRequest,
    response: FastifyReply,
  ): Promise<void | FastifyReply> {
    if (!request.url.startsWith('/storage/')) return
    if (request.method !== 'GET' && request.method !== 'HEAD') return

    // This hook is global and the file name **is** the rest of the URL, so it
    // also matched a declared route: `GET /storage/migration/status` became
    // a request for the file `migration/status`, and the handler never ran --
    // the storage migration screen got a file 404. `is404` is what
    // separates the two cases, because routing has already happened when
    // `onRequest` runs: it only serves what no route claimed. A new GET route
    // under `/storage/` stays immune on its own, without an exception list to keep.
    if (!request.is404) return

    const [rawPath = '', rawQuery] = request.url.split('?')
    const filename = decodeURIComponent(rawPath.replace('/storage/', ''))

    // The key may carry the environment prefix (`<slug>/<name>`), and it is what
    // prevents one customer from overwriting another's file, and it enters the name itself
    // because the name **is** the key, on disk and on S3. Refusing `/` here
    // made every file of a non-default environment unservable. One level, never
    // more: `..`, a double slash and an absolute path stay refused.
    const segments = filename.split('/')
    const malformed =
      !filename ||
      filename.includes('..') ||
      segments.length > 2 ||
      segments.some((segment) => segment.length === 0)

    if (malformed) {
      // The complete envelope, like every API error: this hook answers directly
      // (it serves a stream) and does not go through `setErrorHandler`, so it builds the
      // `sendError` body — the same solution as the origin hook.
      ResponseEnvelope.sendError(
        response,
        400,
        this.i18n.t(request.locale, 'http.invalid_file_name'),
        'INVALID_PARAMETERS',
      )
      return response
    }

    const query = new URLSearchParams(rawQuery ?? '')

    // A URL signed by the local driver: the signature **is** the authorization, and an
    // invalid or expired signature cannot serve the file.
    if (query.has('signature')) {
      const signed = this.config.verifySignedUrl(
        rawPath,
        Object.fromEntries(query),
      )

      if (!signed) {
        ResponseEnvelope.sendError(
          response,
          403,
          this.i18n.t(request.locale, 'http.url_expired'),
          'FORBIDDEN',
        )
        return response
      }
    } else if (!this.config.isBrandingKey(filename)) {
      // Without a signature, only the visual identity: the login screen has no session
      // and loads logo and background through the Setting's raw `url`. Every other file
      // requires a signature, with no off switch (`STORAGE_REQUIRE_SIGNATURE`,
      // which opened all of storage at once, was retired).

      ResponseEnvelope.sendError(
        response,
        403,
        this.i18n.t(request.locale, 'http.url_unsigned'),
        'FORBIDDEN',
      )
      return response
    }

    const meta = await this.metaCache.resolve(filename)
    const mode = this.resolveDisposition(
      query.get('download'),
      meta?.mimetype ?? null,
    )

    // The header comes out even without metadata (legacy, or a freshly completed upload): without
    // it the browser decides on its own, which is the behaviour being
    // closed. The name falls back to the last segment of the key, because the environment
    // prefix is part of it but not of the file name.
    response.header(
      'content-disposition',
      this.config.contentDisposition(
        mode,
        meta?.originalName ?? filename.slice(filename.lastIndexOf('/') + 1),
      ),
    )

    // The document's own driver, with a double read during and after the
    // migration. Without a document in Mongo (legacy, or a race with the freshly
    // completed upload) it falls back to local, the historical driver.
    const declared = meta?.mimetype ?? null
    const primary = meta?.location ?? 'local'
    let secondary: StorageDriver = 'local'
    if (primary === 'local') secondary = 's3'

    try {
      await this.serve(primary, filename, request, response, declared)
    } catch (primaryErr) {
      const primaryMsg = ErrorText.errorMessage(primaryErr, 'erro desconhecido')
      logger.info(
        `[Storage] ${filename} ausente no driver primário (${primary}), tentando ${secondary}: ${primaryMsg}`,
      )
      try {
        await this.serve(secondary, filename, request, response, declared)
      } catch {
        ResponseEnvelope.sendError(
          response,
          404,
          this.i18n.t(request.locale, 'common.file_not_found'),
          'STORAGE_NOT_FOUND',
        )
      }
    }
    return response
  }

  /**
   * Reads from the requested driver. The choice of driver is deliberate here — a double read
   * during the migration —, but the **read** goes through the abstraction: before, the hook
   * reimplemented both with raw `node:fs` and `@aws-sdk`, just to build the
   * cache validators, which today come along with the body.
   */
  private async serve(
    driver: StorageDriver,
    filename: string,
    request: FastifyRequest,
    reply: FastifyReply,
    declared: string | null,
  ): Promise<void> {
    const file = await this.storage.forDriver(driver).read(filename)

    // The mimetype **declared** in the Storage document beats the driver's. The local
    // driver keeps no mimetype at all and returns a fixed `application/octet-stream`,
    // and with that header the browser downloads instead of displaying: on an
    // installation with local storage — the default — "open in a new tab" never opened
    // a PDF nor an image. On S3 the two values coincide, because there the mimetype is
    // stored on the object.
    let contentType = file.mimetype
    if (declared) contentType = declared

    reply.header('content-type', contentType)

    // The `content-type` comes from what the upload declared. Without `nosniff` the browser
    // may ignore it and guess from the content, and the guessing is the vector.
    reply.header('x-content-type-options', 'nosniff')

    if (this.isStaticFilename(filename)) {
      reply.header('cache-control', STATIC_CACHE_CONTROL)
      if (file.etag) reply.header('etag', file.etag)
      if (file.lastModified) {
        reply.header('last-modified', file.lastModified.toUTCString())
      }

      if (file.etag && request.headers['if-none-match'] === file.etag) {
        file.stream.destroy()
        reply.status(304).send()
        return
      }
    } else {
      reply.header('cache-control', IMMUTABLE_CACHE_CONTROL)
    }

    if (file.size > 0) reply.header('content-length', file.size)

    reply.send(file.stream)
  }
}
