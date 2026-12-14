import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  groupBinding,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedSampleTable, seedTable } from '#tests/table-seed-fixtures'

describe('E2E Table Send To Trash Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  describe('PATCH /tables/:slug/archive', () => {
    it('must send the table to the trash successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const { table } = await seedSampleTable(user._id)

      const response = await supertest(kernel.server)
        .patch(`/tables/${table.slug}/archive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.trashed).toBe(true)
      expect(response.body.trashedAt).toBeDefined()
    })

    /**
     * The screen only offers "Enviar para lixeira" to whoever has REMOVE_TABLE, and the
     * route accepted UPDATE_TABLE: the editor, without the button, sent the table
     * to the trash through the API.
     */
    it('refuses whoever can edit the table but not remove it', async () => {
      const master = await createAuthenticatedUser()
      const editor = await createAuthenticatedUserInGroup({
        groupSlug: 'editor-tabela',
        groupName: 'Editor de tabela',
        permissionSlugs: [
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.UPDATE_TABLE,
        ],
        email: 'editor-tabela@lowcodejs.test',
      })
      const { table } = await seedTable({
        owner: master.user._id,
        slug: 'so-edita',
        name: 'So edita',
        permissions: groupBinding(editor.groupId, [
          TABLE_PERMISSION.VIEW_TABLE,
          TABLE_PERMISSION.UPDATE_TABLE,
        ]),
      })

      const response = await supertest(kernel.server)
        .patch(`/tables/${table.slug}/archive`)
        .set('Cookie', editor.cookies)

      expect(response.statusCode).toBe(403)
    })
  })
})

describe('E2E Table Send To Trash refusals', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('answers a second trash with 409 ALREADY_TRASHED and keeps the first date', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedSampleTable(user._id)
    const trash = (): supertest.Test =>
      supertest(kernel.server)
        .patch(`/tables/${table.slug}/archive`)
        .set('Cookie', cookies)

    expect((await trash()).statusCode).toBe(200)
    const first = await stores.tables.collection().findOne({ _id: table._id })
    const again = await trash()

    expect(again.statusCode).toBe(409)
    expect(again.body.code).toBe('TABLE_ALREADY_ARCHIVED')
    const stored = await stores.tables.collection().findOne({ _id: table._id })
    expect(stored?.trashedAt).toEqual(first?.trashedAt)
  })

  it('answers 404 TABLE_NOT_FOUND for a slug that does not exist', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/tables/nao-existe/archive')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('TABLE_NOT_FOUND')
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server).patch(
      '/tables/my-table/archive',
    )

    expect(response.statusCode).toBe(401)
  })
})
