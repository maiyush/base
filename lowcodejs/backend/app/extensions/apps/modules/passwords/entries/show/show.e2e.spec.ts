import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import {
  CHANNELS,
  createChannel,
  createEntry,
  MISSING_ID,
  resetVault,
  vaultUser,
} from '#tests/passwords-api-fixtures'

/**
 * Show entry in the API suite: the only vault read that answers the secret decrypted,
 * so it must not be cached, a missing entry and one of another channel answer the same
 * 404, a non-member does not read it and malformed ids are refused.
 */
describe('E2E Senhas Entry Show', () => {
  beforeEach(async () => {
    await resetVault()
  })

  function show(cookies: string[], path: string): supertest.Test {
    return supertest(kernel.server)
      .get(`${CHANNELS}/${path}`)
      .set('Cookie', cookies)
  }

  it('answers the decrypted entry to a member, without cache', async () => {
    const { cookies } = await createAuthenticatedUser()
    const channel = await createChannel(cookies, {
      name: 'Infra',
      private: true,
    })
    const entry = await createEntry(cookies, channel._id, {
      title: 'Banco',
      secret: 'senha-do-banco',
      notes: 'nota-secreta',
    })

    const response = await show(cookies, `${channel._id}/entries/${entry._id}`)

    expect(response.statusCode).toBe(200)
    expect(response.body).toMatchObject({
      _id: entry._id,
      title: 'Banco',
      secret: 'senha-do-banco',
      notes: 'nota-secreta',
    })
    expect(response.headers['cache-control']).toContain('no-store')
  })

  it('a missing entry and one of another channel answer the same 404', async () => {
    const { cookies } = await createAuthenticatedUser()
    const channel = await createChannel(cookies, {
      name: 'Infra',
      private: true,
    })
    const other = await createChannel(cookies, { name: 'Outro', private: true })
    const entry = await createEntry(cookies, other._id)

    const missing = await show(cookies, `${channel._id}/entries/${MISSING_ID}`)
    const elsewhere = await show(cookies, `${channel._id}/entries/${entry._id}`)
    const noChannel = await show(cookies, `${MISSING_ID}/entries/${entry._id}`)

    for (const response of [missing, elsewhere]) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '404 PASSWORDS_ENTRY_NOT_FOUND',
      )
    }
    expect(`${noChannel.statusCode} ${noChannel.body.code}`).toBe(
      '404 PASSWORDS_CHANNEL_NOT_FOUND',
    )
  })

  it('a non-member 403 without the secret; a visitor 401', async () => {
    const { cookies } = await createAuthenticatedUser()
    const outsider = await vaultUser('cofre-le-entrada')
    const channel = await createChannel(cookies, {
      name: 'Infra',
      private: false,
    })
    const entry = await createEntry(cookies, channel._id, {
      title: 'DB',
      secret: 'segredo-alheio',
    })
    const path = `${channel._id}/entries/${entry._id}`

    const foreign = await show(outsider.cookies, path)
    const anonymous = await show([], path)

    expect(`${foreign.statusCode} ${foreign.body.code}`).toBe(
      '403 PASSWORDS_CHANNEL_ACCESS_DENIED',
    )
    expect(JSON.stringify(foreign.body)).not.toContain('segredo-alheio')
    expect(`${anonymous.statusCode} ${anonymous.body.code}`).toBe(
      '401 AUTHENTICATION_REQUIRED',
    )
  })

  it('rejects a malformed channel or entry id', async () => {
    const { cookies } = await createAuthenticatedUser()

    const badEntry = await show(cookies, `${MISSING_ID}/entries/abc`)
    const badChannel = await show(cookies, `abc/entries/${MISSING_ID}`)

    for (const response of [badEntry, badChannel]) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '422 VALIDATION_ERROR',
      )
    }
  })
})
