import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { createMenu, seedMenu } from '#tests/menu-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Pages Show Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  describe('GET /pages/:slug', () => {
    it('must return the page successfully', async () => {
      const { cookies } = await createAuthenticatedUser()

      await seedMenu({ html: '<h1>Dashboard Page</h1>' })

      const response = await supertest(kernel.server)
        .get('/pages/dashboard')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.name).toBe('Dashboard')
      expect(response.body.html).toBe('<h1>Dashboard Page</h1>')
    })

    it('removes script, inline handler and script URL from the page', async () => {
      const { cookies } = await createAuthenticatedUser()

      await seedMenu({
        html: '<p onclick="x()">a</p><script>alert(1)</script><a href="javascript:alert(1)">b</a><embed src=x>',
      })

      const response = await supertest(kernel.server)
        .get('/pages/dashboard')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.html).toBe('<p>a</p><a href="#alert(1)">b</a>')
    })

    it('sanitizes a stored page of unclosed openings in linear time', async () => {
      const { cookies } = await createAuthenticatedUser()

      await seedMenu({ html: '<embed'.repeat(83_000) })

      const started = performance.now()
      const response = await supertest(kernel.server)
        .get('/pages/dashboard')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(performance.now() - started).toBeLessThan(2_000)
    })
  })
})

/**
 * The page by slug in the API suite (MENU-05): the hidden one does not exist for the
 * regular one, the item that is not PAGE and the trashed one do not either, and an empty slug and a
 * visitor are refused.
 */
describe('E2E Page Show visibility', () => {
  beforeEach(async () => {
    await resetSuite(stores.menus)
  })

  it('hidden, of another type, trashed and non-existent answer 404; empty slug 422; visitor 401', async () => {
    const { cookies } = await createAuthenticatedUser()
    const plain = await createAuthenticatedUserInGroup({
      groupSlug: 'leitor-pagina',
      groupName: 'Leitor',
      permissionSlugs: [],
      email: 'leitor-pagina@lowcodejs.test',
    })
    const hidden = await createMenu(cookies, {
      name: 'Oculta',
      type: 'PAGE',
      html: '<p>x</p>',
      visibility: { kind: 'NOBODY', group: null },
    })
    const external = await createMenu(cookies, {
      name: 'Nao Pagina',
      type: 'EXTERNAL',
      url: '/x',
    })
    const gone = await createMenu(cookies, {
      name: 'Apagada',
      type: 'PAGE',
      html: '<p>y</p>',
    })
    await supertest(kernel.server)
      .patch(`/menu/${gone._id}/archive`)
      .set('Cookie', cookies)
      .expect(204)
    const page = (slug: string, who: string[] | null): supertest.Test => {
      const request = supertest(kernel.server).get(`/pages/${slug}`)
      if (who) request.set('Cookie', who)
      return request
    }

    const notFound = [
      await page(hidden.slug, plain.cookies),
      await page(external.slug, plain.cookies),
      await page(gone.slug, cookies),
      await page('nada-aqui', plain.cookies),
    ]
    const owner = await page(hidden.slug, cookies)
    const blank = await page('%20', plain.cookies)
    const anonymous = await page(hidden.slug, null)

    for (const response of notFound) {
      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('PAGE_NOT_FOUND')
    }
    expect(owner.statusCode).toBe(200)
    expect(blank.statusCode).toBe(422)
    expect(anonymous.statusCode).toBe(401)
  })
})
