import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import {
  DOC_CONFIG,
  resetDocTranscription,
  RG_TYPE,
} from '#tests/doc-transcription-api-fixtures'

/**
 * Store the transcriber config in the API suite (TOOL-05): the response says
 * there is a key without returning it, an empty key keeps the stored one, a repeated type is
 * 400 and a body outside the schema is 422.
 */
describe('E2E Doc Transcription Config Update', () => {
  beforeEach(async () => {
    await resetDocTranscription()
  })

  it('returns the model and the key indicator; an empty key keeps the stored one', async () => {
    const { cookies, workspace } = await createAuthenticatedUser()
    const patch = (body: object): supertest.Test =>
      supertest(kernel.server)
        .patch(DOC_CONFIG)
        .set('Cookie', cookies)
        .set('x-workspace', workspace.slug)
        .send(body)

    const saved = await patch({
      apiUrl: 'https://api.exemplo.com/transcribe',
      apiKey: 'k-123',
      model: 'm1',
      documentTypes: [RG_TYPE],
    })
    const kept = await patch({ apiKey: '' })

    expect(saved.statusCode).toBe(200)
    expect(saved.body).toMatchObject({
      apiUrl: 'https://api.exemplo.com/transcribe',
      model: 'm1',
      apiKeyConfigured: true,
    })
    expect(saved.body).not.toHaveProperty('apiKey')
    expect(JSON.stringify(saved.body)).not.toContain('k-123')
    expect(kept.statusCode).toBe(200)
    expect(kept.body.apiKeyConfigured).toBe(true)
  })

  it('repeated type 400; address, id, fields and field type outside the rule 422', async () => {
    const { cookies, workspace } = await createAuthenticatedUser()
    const patch = (body: object): supertest.Test =>
      supertest(kernel.server)
        .patch(DOC_CONFIG)
        .set('Cookie', cookies)
        .set('x-workspace', workspace.slug)
        .send(body)
    const field = { key: 'a', label: 'a', type: 'string' }
    const invalid = [
      { apiUrl: 'nao-url' },
      { documentTypes: [{ id: 'RG', name: 'x', responseFields: [field] }] },
      { documentTypes: [{ id: 'rg', name: 'x', responseFields: [] }] },
      {
        documentTypes: [
          { id: 'rg', name: 'x', responseFields: [{ ...field, type: 'xml' }] },
        ],
      },
    ]

    const duplicated = await patch({ documentTypes: [RG_TYPE, RG_TYPE] })
    for (const body of invalid) {
      const response = await patch(body)
      expect(
        `${response.statusCode} ${response.body.code}`,
        JSON.stringify(body),
      ).toBe('422 VALIDATION_ERROR')
    }

    expect(`${duplicated.statusCode} ${duplicated.body.code}`).toBe(
      '400 DUPLICATE_DOCUMENT_TYPE_ID',
    )
  })
})
