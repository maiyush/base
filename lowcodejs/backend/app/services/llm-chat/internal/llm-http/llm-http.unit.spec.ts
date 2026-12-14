import { Response } from 'undici'
import { describe, expect, it } from 'vitest'

import {
  OUTBOUND_REFUSAL,
  OutboundRefusedError,
} from '#services/http-outbound/http-outbound.contract'
import HttpOutboundService from '#services/http-outbound/http-outbound.service'
import LlmHttpService, {
  LLM_RESPONSE_MAX_BYTES,
} from '#services/llm-chat/internal/llm-http/llm-http.service'

/**
 * The provider body was read with `response.text()`, which gathers everything
 * before anyone can measure: an `LLM_BASE_URL` pointed at a host that answers
 * without end filled the API heap. It now stops at a ceiling.
 */
const LABELS = {
  invalid: 'Resposta inválida da API',
  status: 'API retornou',
  statusTextFallback: true,
}

type Reply = { error?: { message?: string }; ok?: boolean }

function build(): LlmHttpService {
  return new LlmHttpService(new HttpOutboundService())
}

describe('llm http > readJson', () => {
  it('reads the provider JSON as before', async () => {
    const data = await build().readJson<Reply>(
      new Response('{"ok":true}', { status: 200 }),
      LABELS,
    )

    expect(data).toEqual({ ok: true })
  })

  it('keeps the provider error message', async () => {
    const reading = build().readJson<Reply>(
      new Response('{"error":{"message":"quota"}}', { status: 429 }),
      LABELS,
    )

    await expect(reading).rejects.toThrow('API retornou 429: quota')
  })

  it('stops a body above the ceiling instead of buffering it', async () => {
    const reading = build().readJson<Reply>(
      new Response(Buffer.alloc(LLM_RESPONSE_MAX_BYTES + 1, 'a'), {
        status: 200,
      }),
      LABELS,
    )

    await expect(reading).rejects.toBeInstanceOf(OutboundRefusedError)
    await expect(reading).rejects.toMatchObject({
      code: OUTBOUND_REFUSAL.RESPONSE_TOO_LARGE,
    })
  })
})
