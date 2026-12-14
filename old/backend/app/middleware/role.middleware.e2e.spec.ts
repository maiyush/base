import { ROLE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'
import { installationGroup } from '#tests/user-seed-fixtures'

/**
 * The role through the group closure (`RoleMiddleware`), and not through the JWT `role`.
 * `[MASTER]` requires isMaster; a set with ADMINISTRATOR accepts MASTER or
 * ADMINISTRATOR. Routes: `GET /storage/migration/status` (MASTER) and
 * `GET /logs/paginated` (MASTER, ADMINISTRATOR).
 */
describe('RoleMiddleware', () => {
  /** An account with its own group that comes to have the ADMINISTRATOR system group. */
  async function administrator(): Promise<string[]> {
    const actor = await createAuthenticatedUserInGroup({
      groupSlug: 'virou-admin',
      groupName: 'Virou admin',
      permissionSlugs: [],
    })
    const group = await installationGroup(ROLE.ADMINISTRATOR)
    await stores.users
      .collection()
      .updateOne(
        { _id: actor.user._id },
        { $set: { group: group._id, groups: [group._id] } },
      )
    return actor.cookies
  }

  it('MASTER passes on both routes', async () => {
    const { cookies } = await createAuthenticatedUser()

    const master = await supertest(kernel.server)
      .get('/storage/migration/status')
      .set('Cookie', cookies)
    const privileged = await supertest(kernel.server)
      .get('/logs/paginated')
      .set('Cookie', cookies)

    expect(master.statusCode).toBe(200)
    expect(privileged.statusCode).toBe(200)
  })

  it('ADMINISTRATOR passes on the privileged route and is refused on the MASTER one', async () => {
    await createAuthenticatedUser()
    const cookies = await administrator()

    const privileged = await supertest(kernel.server)
      .get('/logs/paginated')
      .set('Cookie', cookies)
    const master = await supertest(kernel.server)
      .get('/storage/migration/status')
      .set('Cookie', cookies)

    expect(privileged.statusCode).toBe(200)
    expect(master.statusCode).toBe(403)
    expect(master.body.code).toBe('FORBIDDEN')
  })

  it('403 FORBIDDEN for whoever has no role at all', async () => {
    const registered = await createAuthenticatedUserInGroup({
      groupSlug: ROLE.REGISTERED,
      groupName: 'Registered',
      permissionSlugs: [],
    })

    const response = await supertest(kernel.server)
      .get('/logs/paginated')
      .set('Cookie', registered.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('FORBIDDEN')
  })
})
