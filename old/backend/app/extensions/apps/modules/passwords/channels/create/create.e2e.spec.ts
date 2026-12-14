import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import {
  CHANNELS,
  createChannel,
  MISSING_ID,
  resetVault,
  vaultUser,
} from '#tests/passwords-api-fixtures'

/**
 * Create channel in the API suite (MOD-03): the owner enters as the only member, a
 * member id that is not an account is left out, a regular account with the capability
 * creates its own channel and a body outside the rule is refused.
 */
describe('E2E Senhas Channel Create', () => {
  beforeEach(async () => {
    await resetVault()
  })

  it('the owner is the only member, without entries; a non-existent member is left out', async () => {
    const { cookies, user } = await createAuthenticatedUser()

    const channel = await createChannel(cookies, {
      name: 'Infra',
      description: null,
      private: false,
      members: [MISSING_ID],
    })

    expect(channel.entriesCount).toBe(0)
    expect(channel.members).toEqual([
      expect.objectContaining({ _id: user._id }),
    ])
  })

  it('a regular account with the capability creates its private channel', async () => {
    await createAuthenticatedUser()
    const member = await vaultUser('cofre-cria')

    const channel = await createChannel(member.cookies, {
      name: 'Pessoal',
      private: true,
    })

    expect(channel.owner).toMatchObject({ _id: member.user._id })
    expect(channel.private).toBe(true)
  })

  it('rejects an empty or long name, malformed member, private off-type and long description', async () => {
    const { cookies } = await createAuthenticatedUser()
    const bodies = [
      { name: '' },
      { name: 'n'.repeat(121) },
      { name: 'x', members: ['abc'] },
      { name: 'x', private: 'talvez' },
      { name: 'x', description: 'd'.repeat(2001) },
    ]

    for (const body of bodies) {
      const response = await supertest(kernel.server)
        .post(CHANNELS)
        .set('Cookie', cookies)
        .send(body)
      expect(
        `${response.statusCode} ${response.body.code}`,
        JSON.stringify(body),
      ).toBe('422 VALIDATION_ERROR')
    }
  })
})
