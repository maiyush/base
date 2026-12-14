import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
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
import { stores } from '#tests/stores-fixtures'

/**
 * Delete channel in the API suite (MOD-03): takes the entries along, only the owner
 * deletes, and after that every channel route answers 404.
 */
describe('E2E Senhas Channel Delete', () => {
  beforeEach(async () => {
    await resetVault()
  })

  function countEntries(): Promise<number> {
    return TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.passwordEntries.collection().countDocuments({}),
    )
  }

  it('deletes with the entries; another account 403; afterwards every channel route 404', async () => {
    const { cookies } = await createAuthenticatedUser()
    const outsider = await vaultUser('cofre-apaga')
    const channel = await createChannel(cookies, {
      name: 'Infra',
      private: false,
    })
    await createEntry(cookies, channel._id)
    const at = `${CHANNELS}/${channel._id}`

    const foreign = await supertest(kernel.server)
      .delete(at)
      .set('Cookie', outsider.cookies)
    const entriesBefore = await countEntries()
    const removed = await supertest(kernel.server)
      .delete(at)
      .set('Cookie', cookies)
    const entriesAfter = await countEntries()
    const after: Array<['get' | 'put' | 'post' | 'delete', string, object?]> = [
      ['get', `${at}/entries`],
      ['delete', at],
      ['put', at, { name: 'x' }],
      ['post', `${at}/entries`, { title: 'x', secret: 'y' }],
      ['put', `${at}/entries/${MISSING_ID}`, { title: 'x' }],
      ['delete', `${at}/entries/${MISSING_ID}`],
    ]

    expect(`${foreign.statusCode} ${foreign.body.code}`).toBe(
      '403 PASSWORDS_CHANNEL_OWNER_REQUIRED',
    )
    expect(removed.statusCode).toBe(200)
    expect(removed.body).toEqual({ _id: channel._id })
    expect(entriesBefore).toBe(1)
    expect(entriesAfter).toBe(0)
    for (const [method, path, body] of after) {
      const agent = supertest(kernel.server)
      const response = await agent[method](path)
        .set('Cookie', cookies)
        .send(body)
      expect(`${response.statusCode} ${response.body.code}`, path).toBe(
        '404 PASSWORDS_CHANNEL_NOT_FOUND',
      )
    }
  })
})
