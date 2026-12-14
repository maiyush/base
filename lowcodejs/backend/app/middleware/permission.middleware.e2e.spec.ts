import { AREA_CAPABILITY } from '@lowcodejs/shared'
import supertest from 'supertest'
import { describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'

/**
 * Area capability (`PermissionMiddleware`): MASTER through the closure passes, the
 * rest needs the capability in the groups closure. Route: `GET /extensions`,
 * which asks for `MANAGE_TOOLS`.
 */
describe('PermissionMiddleware', () => {
  it('whoever has the capability passes', async () => {
    const actor = await createAuthenticatedUserInGroup({
      groupSlug: 'ferramentas',
      groupName: 'Ferramentas',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_TOOLS],
    })

    const response = await supertest(kernel.server)
      .get('/extensions')
      .set('Cookie', actor.cookies)

    expect(response.statusCode).toBe(200)
  })

  it('403 FORBIDDEN for whoever has another capability', async () => {
    const actor = await createAuthenticatedUserInGroup({
      groupSlug: 'so-menu',
      groupName: 'So menu',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_MENU],
    })

    const response = await supertest(kernel.server)
      .get('/extensions')
      .set('Cookie', actor.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('FORBIDDEN')
  })

  it('MASTER passes without the capability in the group', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .get('/extensions')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
  })
})
