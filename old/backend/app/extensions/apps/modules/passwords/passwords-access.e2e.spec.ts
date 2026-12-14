import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { setExtensionEnabled } from '#tests/extension-seed-fixtures'
import {
  CHANNELS,
  createChannel,
  createEntry,
  MISSING_ID,
  resetVault,
} from '#tests/passwords-api-fixtures'

const BASE = '/e/apps/passwords'
const SECRET = 'senha-do-banco-de-producao'

/**
 * The vault was readable by any authenticated account.
 *
 * `canView` returned `true` for **any** `private: false` channel, and
 * `GET .../entries` returns `secret` and `notes` decrypted. A freshly created account
 * listed channels, took an id and read the passwords. The module's 8 routes had only
 * `AuthenticationMiddleware`, with no capability at all.
 */
describe('E2E Senhas Access Control', () => {
  beforeEach(async () => {
    await resetVault()
  })

  /** A **non-private** channel with a password inside, created by the owner. */
  async function seedOpenChannel(): Promise<string> {
    const { cookies } = await createAuthenticatedUser()

    const channel = await supertest(kernel.server)
      .post(`${BASE}/channels`)
      .set('Cookie', cookies)
      .send({ name: 'Infra', private: false })

    expect(channel.statusCode).toBe(201)

    const entry = await supertest(kernel.server)
      .post(`${BASE}/channels/${channel.body._id}/entries`)
      .set('Cookie', cookies)
      .send({ title: 'Banco', secret: SECRET, notes: 'nota-secreta' })

    expect(entry.statusCode).toBe(201)

    return channel.body._id
  }

  /** A regular account, with the vault capability and no link to the channel. */
  async function outsider(): Promise<string[]> {
    const account = await createAuthenticatedUserInGroup({
      groupSlug: 'cofre-comum',
      groupName: 'Comum',
      permissionSlugs: ['USE_PASSWORD_VAULT'],
      email: 'cofre-comum@lowcodejs.test',
    })

    return account.cookies
  }

  it('a regular account does not read the passwords of a non-private channel', async () => {
    const channelId = await seedOpenChannel()
    const cookies = await outsider()

    const response = await supertest(kernel.server)
      .get(`${BASE}/channels/${channelId}/entries`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('PASSWORDS_CHANNEL_ACCESS_DENIED')
    expect(JSON.stringify(response.body)).not.toContain(SECRET)
  })

  it('a regular account still sees that the channel exists', async () => {
    const channelId = await seedOpenChannel()
    const cookies = await outsider()

    const response = await supertest(kernel.server)
      .get(`${BASE}/channels`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    const ids = response.body.map((channel: { _id: string }) => channel._id)
    expect(ids).toContain(channelId)
    expect(JSON.stringify(response.body)).not.toContain(SECRET)
  })

  it('a channel member keeps reading the passwords', async () => {
    const { cookies: ownerCookies } = await createAuthenticatedUser()

    const channel = await supertest(kernel.server)
      .post(`${BASE}/channels`)
      .set('Cookie', ownerCookies)
      .send({ name: 'Infra', private: false })

    await supertest(kernel.server)
      .post(`${BASE}/channels/${channel.body._id}/entries`)
      .set('Cookie', ownerCookies)
      .send({ title: 'Banco', secret: SECRET })

    const response = await supertest(kernel.server)
      .get(`${BASE}/channels/${channel.body._id}/entries`)
      .set('Cookie', ownerCookies)

    expect(response.statusCode).toBe(200)
    expect(JSON.stringify(response.body)).not.toContain(SECRET)
    const shown = await supertest(kernel.server)
      .get(
        `${BASE}/channels/${channel.body._id}/entries/${response.body[0]._id}`,
      )
      .set('Cookie', ownerCookies)
    expect(shown.body.secret).toBe(SECRET)
  })

  it('without the vault capability no route answers', async () => {
    const withoutCapabilityValue = await createAuthenticatedUserInGroup({
      groupSlug: 'sem-cofre',
      groupName: 'Sem cofre',
      permissionSlugs: ['VIEW_ROW'],
      email: 'sem-cofre@lowcodejs.test',
    })

    const response = await supertest(kernel.server)
      .get(`${BASE}/channels`)
      .set('Cookie', withoutCapabilityValue.cookies)

    expect(response.statusCode).toBe(403)
  })

  /** The vault's 9 routes, with a valid body where there is a body (MOD-03). */
  const ROUTES: Array<['get' | 'post' | 'put' | 'delete', string, object?]> = [
    ['get', CHANNELS],
    ['post', CHANNELS, { name: 'x' }],
    ['put', `${CHANNELS}/${MISSING_ID}`, { name: 'x' }],
    ['delete', `${CHANNELS}/${MISSING_ID}`],
    ['get', `${CHANNELS}/${MISSING_ID}/entries`],
    ['post', `${CHANNELS}/${MISSING_ID}/entries`, { title: 't', secret: 's' }],
    ['get', `${CHANNELS}/${MISSING_ID}/entries/${MISSING_ID}`],
    ['put', `${CHANNELS}/${MISSING_ID}/entries/${MISSING_ID}`, { title: 't' }],
    ['delete', `${CHANNELS}/${MISSING_ID}/entries/${MISSING_ID}`],
  ]

  async function statuses(cookies: string[]): Promise<string[]> {
    const out: string[] = []
    for (const [method, path, body] of ROUTES) {
      const agent = supertest(kernel.server)
      const response = await agent[method](path)
        .set('Cookie', cookies)
        .send(body)
      out.push(`${response.statusCode} ${response.body.code}`)
    }
    return out
  }

  it('visitor 401 on the 9 routes; disabled 404, but the capability comes first', async () => {
    const { cookies } = await createAuthenticatedUser()
    const common = await createAuthenticatedUserInGroup({
      groupSlug: 'sem-cofre-desligado',
      groupName: 'Sem cofre',
      permissionSlugs: [],
      email: 'sem-cofre-desligado@lowcodejs.test',
    })

    const anonymous = await statuses([])
    await setExtensionEnabled({
      pkg: 'apps',
      extensionId: 'passwords',
      enabled: false,
    })
    const disabled = await statuses(cookies)
    const withoutCapability = await statuses(common.cookies)

    expect(new Set(anonymous)).toEqual(new Set(['401 AUTHENTICATION_REQUIRED']))
    expect(new Set(disabled)).toEqual(new Set(['404 EXTENSION_NOT_ACTIVE']))
    expect(new Set(withoutCapability)).toEqual(new Set(['403 FORBIDDEN']))
  })

  /**
   * `backend.md` §4.6: the listing hides a private channel from whoever is not
   * in it, so every channel route answers it exactly like a missing channel
   * (status, code and message). The 403 of each route stays for a channel the
   * actor sees (public), covered in each route's spec.
   */
  it('a private channel the account is not in answers like a missing one on the 7 channel routes', async () => {
    const { cookies } = await createAuthenticatedUser()
    const outsiderCookies = await outsider()
    const channel = await createChannel(cookies, {
      name: 'Infra',
      private: true,
    })
    const entry = await createEntry(cookies, channel._id, {
      title: 'Banco',
      secret: SECRET,
    })

    const channelRoutes = (
      channelId: string,
    ): Array<['get' | 'post' | 'put' | 'delete', string, object?]> => [
      ['put', `${CHANNELS}/${channelId}`, { name: 'x' }],
      ['delete', `${CHANNELS}/${channelId}`],
      ['get', `${CHANNELS}/${channelId}/entries`],
      ['post', `${CHANNELS}/${channelId}/entries`, { title: 't', secret: 's' }],
      ['get', `${CHANNELS}/${channelId}/entries/${entry._id}`],
      ['put', `${CHANNELS}/${channelId}/entries/${entry._id}`, { title: 't' }],
      ['delete', `${CHANNELS}/${channelId}/entries/${entry._id}`],
    ]
    const answers = async (channelId: string): Promise<string[]> => {
      const out: string[] = []
      for (const [method, path, body] of channelRoutes(channelId)) {
        const agent = supertest(kernel.server)
        const response = await agent[method](path)
          .set('Cookie', outsiderCookies)
          .send(body)
        expect(JSON.stringify(response.body)).not.toContain(SECRET)
        out.push(
          `${response.statusCode} ${response.body.code} ${response.body.message}`,
        )
      }
      return out
    }

    const missing = await answers(MISSING_ID)
    const hidden = await answers(channel._id)

    expect(missing[0]).toMatch(/^404 PASSWORDS_CHANNEL_NOT_FOUND /)
    expect(new Set(missing).size).toBe(1)
    expect(hidden).toEqual(missing)
    const kept = await supertest(kernel.server)
      .get(`${CHANNELS}/${channel._id}/entries/${entry._id}`)
      .set('Cookie', cookies)
    expect(kept.body.secret).toBe(SECRET)
  })
})
