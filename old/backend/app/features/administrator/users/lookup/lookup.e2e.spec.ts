import { USER_STATUS } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { cleanDatabase, createIsolatedWorkspace } from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'

/**
 * User picker (`GET /users/lookup`).
 *
 * The forum composer, the mention and the USER field read `/users/paginated`, which
 * requires `MANAGE_USERS`: the registered one got 403 when opening the forum
 * (VIEW-FORUM-01a). The lookup asks for no capability, and that is why the cut and the
 * surface are what is tested here: environment members, active, name only.
 */
describe('E2E User Lookup Controller', () => {
  beforeEach(() => cleanDatabase())

  it('an account without any capability lists only the active members of its own environment, name only', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'lookup-alpha',
      permissionSlugs: [],
    })
    const beta = await createIsolatedWorkspace({
      slug: 'lookup-beta',
      permissionSlugs: [],
    })

    const response = await supertest(kernel.server)
      .get('/users/lookup')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(200)
    const ids = response.body.data.map((item: { _id: string }) => item._id)
    expect(ids).toContain(alpha.member.user._id)
    expect(ids).not.toContain(beta.member.user._id)
    // Nothing beyond the name: e-mail, group and status belong to the administrative listing.
    expect(Object.keys(response.body.data[0]).sort()).toEqual(['_id', 'name'])
    expect(JSON.stringify(response.body)).not.toContain('@')
  })

  it('without an environment (installation plane) the list is empty', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'lookup-sem-header',
      permissionSlugs: [],
    })

    const response = await supertest(kernel.server)
      .get('/users/lookup')
      .set('Cookie', alpha.member.cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body.data).toEqual([])
    expect(response.body.meta.total).toBe(0)
  })

  it('searches by name, not by e-mail, and leaves the inactive account out', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'lookup-busca',
      permissionSlugs: [],
      email: 'segredo-unico@example.com',
    })
    await stores.users
      .collection()
      .updateOne(
        { _id: alpha.member.user._id },
        { $set: { name: 'Fulana Lookup' } },
      )

    const byName = await supertest(kernel.server)
      .get('/users/lookup?search=fulana')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
    expect(byName.body.data).toEqual([
      { _id: alpha.member.user._id, name: 'Fulana Lookup' },
    ])

    const byEmail = await supertest(kernel.server)
      .get('/users/lookup?search=segredo-unico')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
    expect(byEmail.body.data).toEqual([])

    const perPage = await supertest(kernel.server)
      .get('/users/lookup?perPage=21')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
    // A short page on purpose: the picker does not sweep the environment.
    expect(perPage.statusCode).toBe(422)

    await stores.users
      .collection()
      .updateOne(
        { _id: alpha.member.user._id },
        { $set: { status: USER_STATUS.INACTIVE } },
      )
    // An inactive account is not offered to another member of the same environment.
    const other = await createIsolatedWorkspace({
      slug: 'lookup-busca-2',
      permissionSlugs: [],
    })
    await stores.workspaceMembers.create({
      workspace: other.workspace._id,
      user: alpha.member.user._id,
      groups: [],
    })
    const listed = await supertest(kernel.server)
      .get('/users/lookup?search=fulana')
      .set('Cookie', other.member.cookies)
      .set('x-workspace', other.workspace.slug)
    expect(listed.statusCode).toBe(200)
    expect(listed.body.data).toEqual([])
  })

  it('perPage above 20 answers 422 VALIDATION_ERROR; 20 passes', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'lookup-per-page',
      permissionSlugs: [],
    })

    const tooMany = await supertest(kernel.server)
      .get('/users/lookup?perPage=21')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
    expect(tooMany.statusCode).toBe(422)
    expect(tooMany.body.code).toBe('VALIDATION_ERROR')

    const max = await supertest(kernel.server)
      .get('/users/lookup?perPage=20')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
    expect(max.statusCode).toBe(200)
    expect(max.body.meta.perPage).toBe(20)
  })

  it('without a session answers 401', async () => {
    const response = await supertest(kernel.server).get('/users/lookup')
    expect(response.statusCode).toBe(401)
  })
})
