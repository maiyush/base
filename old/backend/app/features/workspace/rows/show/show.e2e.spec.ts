import {
  FIELD_TYPE,
  PERMISSION_TARGET,
  TABLE_PERMISSION,
} from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createOutsider,
  grantBinding,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import {
  addRow,
  provisionTable,
  provisionVisibilityTable,
} from '#tests/table-api-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

describe('E2E Table Row Show Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('GET /tables/:slug/rows/:_id', () => {
    it('must return the row successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      await seedTable({
        owner: user._id,
      })

      const createResponse = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ name: 'Product 1' })

      const rowId = createResponse.body._id

      const response = await supertest(kernel.server)
        .get(`/tables/products/rows/${rowId}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body._id).toBe(rowId)
      expect(response.body.name).toBe('Product 1')
    })

    it('non-existent id 404, malformed 422, visitor 401 and whoever does not reach the table 404', async () => {
      const { cookies } = await createAuthenticatedUser()
      const outsider = await createOutsider()
      const table = await provisionTable(cookies, 'Ler Linha')
      const rowId = await addRow(cookies, table.slug, { nome: 'linha' })
      const read = (id: string, who: string[] | null): supertest.Test => {
        const request = supertest(kernel.server).get(
          `/tables/${table.slug}/rows/${id}`,
        )
        if (who) request.set('Cookie', who)
        return request
      }

      const missing = await read('000000000000000000000000', cookies)
      const malformed = await read('abc', cookies)
      const anonymous = await read(rowId, null)
      const hidden = await read(rowId, outsider.cookies)

      expect(missing.statusCode).toBe(404)
      expect(missing.body.code).toBe('ROW_NOT_FOUND')
      expect(malformed.statusCode).toBe(422)
      expect(malformed.body.code).toBe('VALIDATION_ERROR')
      expect(anonymous.statusCode).toBe(401)
      expect(anonymous.body.code).toBe('AUTHENTICATION_REQUIRED')
      expect(hidden.statusCode).toBe(404)
      expect(hidden.body.code).toBe('TABLE_NOT_FOUND')
    })
  })
})

/**
 * The read under field visibility (FLD-09): outside the group one does not see the
 * group field; owner and ADMIN member see everything; a field without permissions is born
 * public.
 */
describe('E2E Row Show field visibility', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('outside the group one sees neither interno nor sigilo; owner and ADMIN see everything; sem-perm is public', async () => {
    const { cookies } = await createAuthenticatedUser()
    const vis = await provisionVisibilityTable(cookies)
    const read = (who: string[]): supertest.Test =>
      supertest(kernel.server)
        .get(`/tables/${vis.slug}/rows/${vis.rowId}`)
        .set('Cookie', who)

    const stranger = await read(vis.stranger.cookies)
    const custom = await read(vis.custom.cookies)
    const everything = [await read(cookies), await read(vis.admin.cookies)]

    expect(stranger.statusCode).toBe(200)
    expect(stranger.body.interno).toBeUndefined()
    expect(stranger.body.sigilo).toBeUndefined()
    expect(custom.body['sem-perm']).toBe('v')
    for (const response of everything)
      expect(response.body).toMatchObject({ sigilo: 's', interno: 'i' })
  })
})

/**
 * A public table read with no session hands out the name of who created the
 * row, not the e-mail (the same rule as the table `owner` in `tables/show`).
 * A signed-in reader still gets the e-mail.
 */
describe('E2E Row read by a visitor of a public table', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  async function seedPublicRow(): Promise<{
    cookies: string[]
    rowId: string
    email: string
  }> {
    const { cookies, user } = await createAuthenticatedUser()
    await seedTable({
      owner: user._id,
      // The native CREATOR field is what populates the user ref.
      fields: [
        fieldPayload(),
        fieldPayload({
          name: 'Criado por',
          slug: 'creator',
          type: FIELD_TYPE.CREATOR,
        }),
      ],
      permissions: grantBinding(
        { kind: PERMISSION_TARGET.PUBLIC, group: null },
        [TABLE_PERMISSION.VIEW_TABLE, TABLE_PERMISSION.VIEW_ROW],
      ),
    })
    const created = await supertest(kernel.server)
      .post('/tables/products/rows')
      .set('Cookie', cookies)
      .send({ name: 'Product 1' })
    expect(created.statusCode).toBe(201)
    return { cookies, rowId: String(created.body._id), email: user.email }
  }

  it('the detail and the list leave the e-mail out for the visitor', async () => {
    const { rowId, email } = await seedPublicRow()

    const detail = await supertest(kernel.server).get(
      `/tables/products/rows/${rowId}`,
    )
    expect(detail.statusCode).toBe(200)
    expect(JSON.stringify(detail.body)).not.toContain(email)

    const list = await supertest(kernel.server).get(
      '/tables/products/rows/paginated',
    )
    expect(list.statusCode).toBe(200)
    expect(list.body.data).toHaveLength(1)
    expect(JSON.stringify(list.body)).not.toContain(email)
  })

  it('a signed-in reader still gets the e-mail of the creator', async () => {
    const { cookies, rowId, email } = await seedPublicRow()

    const detail = await supertest(kernel.server)
      .get(`/tables/products/rows/${rowId}`)
      .set('Cookie', cookies)

    expect(detail.statusCode).toBe(200)
    expect(JSON.stringify(detail.body)).toContain(email)
  })
})
