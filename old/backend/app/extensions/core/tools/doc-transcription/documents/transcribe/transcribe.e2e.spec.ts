import supertest from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import {
  DOC_CONFIG,
  DOC_TRANSCRIBE,
  PNG_HEADER,
  resetDocTranscription,
  RG_TYPE,
} from '#tests/doc-transcription-api-fixtures'
import { resetRateLimit } from '#tests/rate-limit-fixtures'

/**
 * Transcribe in the API suite (TOOL-05): without config or without a key, the reason;
 * each multipart part outside the rule with its code; a body that is not
 * multipart and a foreign origin refused; an internal target blocked by the outbound
 * guard, including the host that does not resolve.
 */
describe('E2E Doc Transcription Transcribe', () => {
  beforeEach(async () => {
    await resetDocTranscription()
    await resetRateLimit('doc-transcription')
  })
  afterEach(() => resetRateLimit('doc-transcription'))

  type Part = { documentTypeId?: string; file?: Buffer; type?: string }

  async function setup(): Promise<{
    configure: (body: object) => Promise<supertest.Response>
    transcribe: (part: Part, origin?: string) => supertest.Test
    cookies: string[]
    workspace: string
  }> {
    const { cookies, workspace } = await createAuthenticatedUser()
    return {
      cookies,
      workspace: workspace.slug,
      configure: async (body): Promise<supertest.Response> =>
        supertest(kernel.server)
          .patch(DOC_CONFIG)
          .set('Cookie', cookies)
          .set('x-workspace', workspace.slug)
          .send(body),
      transcribe: (part, origin = 'http://localhost:5173'): supertest.Test => {
        const request = supertest(kernel.server)
          .post(DOC_TRANSCRIBE)
          .set('Cookie', cookies)
          .set('x-workspace', workspace.slug)
          .set('Origin', origin)
        if (part.documentTypeId !== undefined)
          request.field('documentTypeId', part.documentTypeId)
        if (part.file)
          request.attach('file', part.file, {
            filename: 'doc.png',
            contentType: part.type ?? 'image/png',
          })
        return request
      },
    }
  }

  it('without config, API_NOT_CONFIGURED; with an address and no key, API_KEY_NOT_CONFIGURED', async () => {
    const ctx = await setup()
    const part = { documentTypeId: 'rg', file: PNG_HEADER }

    const none = await ctx.transcribe(part)
    await ctx.configure({
      apiUrl: 'https://api.exemplo.com/t',
      documentTypes: [RG_TYPE],
    })
    const noKey = await ctx.transcribe(part)

    expect(`${none.statusCode} ${none.body.code}`).toBe(
      '400 API_NOT_CONFIGURED',
    )
    expect(`${noKey.statusCode} ${noKey.body.code}`).toBe(
      '400 API_KEY_NOT_CONFIGURED',
    )
  })

  it('each multipart part outside the rule has its code; JSON and foreign origin refused', async () => {
    const ctx = await setup()
    await ctx.configure({
      apiUrl: 'https://transcritor.invalid/t',
      apiKey: 'k-123',
      documentTypes: [RG_TYPE],
    })

    const responses = [
      await ctx.transcribe({ documentTypeId: 'rg' }),
      await ctx.transcribe({ file: PNG_HEADER }),
      await ctx.transcribe({
        documentTypeId: 'x'.repeat(256),
        file: PNG_HEADER,
      }),
      await ctx.transcribe({ documentTypeId: 'rg', file: Buffer.alloc(0) }),
      await ctx.transcribe({ documentTypeId: 'nao-existe', file: PNG_HEADER }),
      await ctx.transcribe(
        { documentTypeId: 'rg', file: PNG_HEADER },
        'https://evil.example',
      ),
    ]
    const json = await supertest(kernel.server)
      .post(DOC_TRANSCRIBE)
      .set('Cookie', ctx.cookies)
      .set('x-workspace', ctx.workspace)
      .send({ documentTypeId: 'rg' })

    expect(
      responses.map(
        (response) => `${response.statusCode} ${response.body.code}`,
      ),
    ).toEqual([
      '400 FILE_REQUIRED',
      '400 DOCUMENT_TYPE_ID_REQUIRED',
      '422 VALIDATION_ERROR',
      '400 DOC_FILE_EMPTY',
      '400 DOCUMENT_TYPE_NOT_FOUND',
      '403 FORBIDDEN',
    ])
    expect(json.statusCode).toBe(400)
  })

  it('an internal target or one that does not resolve is blocked by the outbound guard', async () => {
    const ctx = await setup()
    const part = { documentTypeId: 'rg', file: PNG_HEADER }
    await ctx.configure({
      apiUrl: 'http://10.0.0.1/x',
      apiKey: 'k-123',
      documentTypes: [RG_TYPE],
    })

    const internal = await ctx.transcribe(part)
    await ctx.configure({
      apiUrl: 'https://transcritor.invalid/t',
      apiKey: 'k-123',
    })
    const unresolved = await ctx.transcribe(part)

    for (const response of [internal, unresolved]) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '400 API_URL_REJECTED',
      )
    }
  })

  // Each call takes an upload and calls the external API: without a quota, one
  // user in a loop burned CPU and the provider's credit (`backend.md` §4.10).
  it('the 11th transcription of the same user in the minute answers 429', async () => {
    const ctx = await setup()
    const part = { documentTypeId: 'rg', file: PNG_HEADER }

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const allowed = await ctx.transcribe(part)
      expect(allowed.statusCode).toBe(400)
    }
    const blocked = await ctx.transcribe(part)

    expect(blocked.statusCode).toBe(429)
    expect(blocked.body.code).toBe('TOO_MANY_REQUESTS')
  })
})
