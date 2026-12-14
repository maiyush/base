import {
  ALLOWED_IMAGE_TYPES,
  ALLOWED_PDF_TYPES,
  CHAT_MAX_FILE_SIZE,
} from '@lowcodejs/shared'
import type { JsonObject, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import DocTranscriptionConfigService from '#extensions/core/tools/doc-transcription/doc-transcription-config.service'
import type { TranscribeResult } from '#extensions/core/tools/doc-transcription/doc-transcription.types'
import {
  OUTBOUND_REFUSAL,
  HttpOutboundContract,
  OutboundRefusedError,
} from '#services/http-outbound/http-outbound.contract'
import I18nService from '#services/i18n/i18n.service'
import { Env } from '#start/env'

type Payload = Merge<
  {
    readonly documentTypeId: string
    readonly fileBuffer: Buffer
    readonly filename: string
    readonly mimetype: string
  },
  WithLocale
>

/**
 * Ceiling of the body the external API returns. The response is a JSON with the
 * document fields -- kilobytes. Without a ceiling, `res.json()` read whatever the remote
 * server wanted to send into the process memory.
 */
export const TRANSCRIPTION_RESPONSE_MAX_BYTES = 2 * 1024 * 1024

/** Ceiling of the error body, which only goes to the log. */
const TRANSCRIPTION_ERROR_MAX_BYTES = 16 * 1024

/**
 * What the transcriber accepts: a photographed or scanned document.
 *
 * The route read `request.file()` without saying anything about type, so the ceiling was
 * the kernel's global one (200 MB) and the format was any. The file is read
 * whole into memory (`toBuffer`) and re-sent to an external API: without an
 * allowlist, the tool became an upload proxy to whatever address the
 * config pointed at, with content chosen by the caller.
 *
 * The set is the same as the chat attachment (images and PDF from `storage.entity`).
 * The chat also checks the byte signature; the transcriber does not.
 */
const ALLOWED_MIMETYPES: ReadonlySet<string> = new Set([
  ...ALLOWED_IMAGE_TYPES,
  ...ALLOWED_PDF_TYPES,
])

/** Ceiling of the document to transcribe. The same as the chat attachment. */
export const DOC_TRANSCRIPTION_MAX_FILE_SIZE = CHAT_MAX_FILE_SIZE

type Response = Either<HTTPException, TranscribeResult>

@Service()
export default class DocTranscriptionDocumentTranscribeUseCase {
  constructor(
    private readonly configService: DocTranscriptionConfigService,
    private readonly outbound: HttpOutboundContract,
    private readonly i18n: I18nService,
  ) {}

  /** Narrowing of the external API's (JSON) response, without an assertion over `unknown`. */
  private toRecord(value: unknown): JsonObject {
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value))
    }
    return {}
  }

  private toPrimitive(value: unknown): string | number | boolean | null {
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      return value
    }
    return null
  }

  async execute(input: Payload): Promise<Response> {
    const t = this.i18n.translator(input.locale)
    try {
      if (!ALLOWED_MIMETYPES.has(input.mimetype)) {
        return left(
          HTTPException.BadRequest(
            t({
              key: 'ext_core.doc_file_type_unsupported',
              params: { mimetype: input.mimetype },
            }),
            'DOC_FILE_TYPE_UNSUPPORTED',
          ),
        )
      }

      if (input.fileBuffer.byteLength > DOC_TRANSCRIPTION_MAX_FILE_SIZE) {
        return left(
          HTTPException.BadRequest(
            t('common.file_too_large_20mb'),
            'DOC_FILE_TOO_LARGE',
          ),
        )
      }

      if (input.fileBuffer.byteLength === 0) {
        return left(
          HTTPException.BadRequest(t('common.file_empty'), 'DOC_FILE_EMPTY'),
        )
      }

      const config = await this.configService.getOrCreate()

      if (!config.apiUrl) {
        return left(
          HTTPException.BadRequest(
            t('ext_core.doc_api_url_not_configured'),
            'API_NOT_CONFIGURED',
          ),
        )
      }

      if (!config.apiKey) {
        return left(
          HTTPException.BadRequest(
            t('ext_core.doc_api_key_not_configured'),
            'API_KEY_NOT_CONFIGURED',
          ),
        )
      }

      const docType = config.documentTypes.find(
        (dt) => dt.id === input.documentTypeId,
      )
      if (!docType) {
        return left(
          HTTPException.BadRequest(
            t('ext_core.doc_document_type_not_found'),
            'DOCUMENT_TYPE_NOT_FOUND',
          ),
        )
      }

      const formData = new FormData()
      // `Uint8Array` and not the raw `Buffer`: `@types/node` 26 types `Buffer` as
      // `Buffer<ArrayBufferLike>`, and `BlobPart` requires `Uint8Array<ArrayBuffer>`
      // - a `SharedArrayBuffer` underneath does not do. The view copies no bytes,
      // it only narrows the type of the buffer already in hand.
      const bytes = new Uint8Array(input.fileBuffer)
      const blob = new Blob([bytes], { type: input.mimetype })
      formData.append('document', blob, input.filename)
      formData.append('documentType', docType.id)
      formData.append('responseFields', JSON.stringify(docType.responseFields))
      if (config.model) formData.append('model', config.model)

      let rawData: unknown

      try {
        // `safeFetch`, and not `fetch`: `apiUrl` is the tool's configuration and went
        // straight to the network, with the API key in the `X-Api-Key` header. Since the
        // response body comes back in `raw`, pointing the URL at
        // `169.254.169.254` was not blind SSRF: it was a read of the instance
        // metadata returned to the client.
        // Document transcription takes tens of seconds; with no ceiling at all the
        // request hung for as long as the remote API wanted.
        const res = await this.outbound.safeFetch(
          config.apiUrl,
          {
            method: 'POST',
            headers: { 'X-Api-Key': config.apiKey },
            body: formData,
          },
          {
            timeoutMs: 120_000,
            // An API in the same compose/internal network: only with the explicit escape hatch.
            allowPrivate: Env.TRANSCRIPTION_ALLOW_PRIVATE_URL,
          },
        )

        if (!res.ok) {
          const errorText = await this.outbound.readTextWithin(
            res,
            TRANSCRIPTION_ERROR_MAX_BYTES,
          )
          logger.error(
            `[doc-transcription][transcribe] API retornou ${res.status}: ${errorText}`,
          )
          // The detail stays in the log above. Returning it to the client made the
          // transcription a read channel for the response of a server the
          // client did not choose, the same oracle the catalog already closed.
          return left(
            HTTPException.BadGateway(
              t('ext_core.doc_api_refused'),
              'TRANSCRIPTION_API_ERROR',
            ),
          )
        }

        const body = await this.outbound.readTextWithin(
          res,
          TRANSCRIPTION_RESPONSE_MAX_BYTES,
        )
        // The API answered: a body that is not JSON is a wrong contract (endpoint or
        // version), not "could not connect" -- which sent the operator
        // looking for a network problem.
        try {
          rawData = JSON.parse(body)
        } catch {
          logger.error(
            `[doc-transcription][transcribe] resposta nao e JSON: ${body.slice(0, 500)}`,
          )
          return left(
            HTTPException.BadGateway(
              t('ext_core.doc_api_invalid_response'),
              'TRANSCRIPTION_API_INVALID_RESPONSE',
            ),
          )
        }
      } catch (fetchError) {
        logger.error(
          { err: fetchError },
          '[doc-transcription][transcribe] Falha ao chamar API externa',
        )

        // A target refused by the guard is a wrong configuration, and not an API that is
        // down. The message does not repeat the address nor the resolved IP.
        if (
          fetchError instanceof OutboundRefusedError &&
          fetchError.code === OUTBOUND_REFUSAL.TARGET_BLOCKED
        ) {
          return left(
            HTTPException.BadRequest(
              t('ext_core.doc_api_url_rejected'),
              'API_URL_REJECTED',
            ),
          )
        }

        if (
          fetchError instanceof OutboundRefusedError &&
          fetchError.code === OUTBOUND_REFUSAL.RESPONSE_TOO_LARGE
        ) {
          return left(
            HTTPException.BadGateway(
              t('ext_core.doc_response_too_large'),
              'TRANSCRIPTION_RESPONSE_TOO_LARGE',
            ),
          )
        }

        return left(
          HTTPException.BadGateway(
            t('ext_core.doc_api_unreachable'),
            'TRANSCRIPTION_API_UNREACHABLE',
          ),
        )
      }

      const rawResponse = this.toRecord(rawData)
      // The external API returns { data: {...}, model, usage }
      // The fields payload is in .data, with a fallback to the root object
      const dataField = rawResponse['data']
      let raw = rawResponse
      if (dataField && typeof dataField === 'object')
        raw = this.toRecord(dataField)

      const fields = docType.responseFields.map((rf) => ({
        key: rf.key,
        label: rf.label,
        type: rf.type,
        value: this.toPrimitive(raw[rf.key]),
      }))

      // `raw` is only the cut of the keys declared in the document type. The
      // whole response of the remote API went to the client, with whatever it
      // wanted to send along.
      const declared: Record<string, unknown> = {}
      for (const rf of docType.responseFields) declared[rf.key] = raw[rf.key]

      return right({
        documentTypeId: docType.id,
        documentTypeName: docType.name,
        fields,
        raw: declared,
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[doc-transcription > transcribe][error]')
      return left(
        HTTPException.InternalServerError(
          t('ext_core.doc_internal_error'),
          'TRANSCRIPTION_INTERNAL_ERROR',
        ),
      )
    }
  }
}
