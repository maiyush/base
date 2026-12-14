import { Json } from '@lowcodejs/shared'
import type { JsonObject } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import type { Response } from 'undici'

import { HttpOutboundContract } from '#services/http-outbound/http-outbound.contract'

/**
 * Cap of a provider response body. A conversation with tool-calls stays
 * in the hundreds of KB; the cap only exists so that `LLM_BASE_URL` pointed to a
 * host that answers endlessly does not fill the API heap.
 */
export const LLM_RESPONSE_MAX_BYTES = 16 * 1024 * 1024

/**
 * Prefixes of each provider error messages. `statusTextFallback`: the
 * empty body of an error response falls back to `statusText` (only OpenAI-compat
 * does this; Anthropic always sends a body).
 */
type LlmHttpLabels = {
  invalid: string
  status: string
  statusTextFallback: boolean
}

/**
 * Reading the HTTP response of an LLM provider, common to the adapters. Concrete
 * service, no contract: it does no I/O of its own, it only reads the response the adapter
 * already received (`solid.md`, "Quando criar contrato").
 */
@Service()
export default class LlmHttpService {
  constructor(private readonly outbound: HttpOutboundContract) {}

  /**
   * The provider response JSON body, or the error it sent. An empty body counts as
   * `{}`; a body that is not JSON throws with the start of the text. It read without a cap:
   * `response.text()` gathers everything before anyone measures.
   */
  async readJson<T extends { error?: { message?: string } }>(
    response: Response,
    labels: LlmHttpLabels,
  ): Promise<T> {
    const raw = await this.outbound.readTextWithin(
      response,
      LLM_RESPONSE_MAX_BYTES,
    )
    let data: T
    try {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- LLM provider body: `T` is its API contract, which the caller chooses; nothing here checks it
      data = JSON.parse(raw || '{}')
    } catch {
      throw new Error(`${labels.invalid}: ${raw.slice(0, 200)}`)
    }

    if (!response.ok) {
      let message = raw.slice(0, 300)
      if (!message && labels.statusTextFallback) message = response.statusText
      const err = data.error
      if (
        err &&
        typeof err === 'object' &&
        'message' in err &&
        typeof err.message === 'string'
      ) {
        message = err.message
      }
      throw new Error(`${labels.status} ${response.status}: ${message}`)
    }

    return data
  }

  /** Arguments of a tool-call; empty text or broken JSON becomes `{}`. */
  parseToolArgs(raw: string | undefined): JsonObject {
    try {
      const parsed: unknown = JSON.parse(raw || '{}')
      return Json.objectFrom(parsed) ?? {}
    } catch {
      return {}
    }
  }
}
