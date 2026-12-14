import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createIsolatedWorkspace,
  createTableViaApi,
} from '#tests/auth-fixtures'
import { seedUser } from '#tests/user-seed-fixtures'
import {
  joinWorkspace,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

/**
 * The `@` of the card comment listed the whole workspace (`/users/lookup`);
 * the notification later dropped whoever does not read the card. The route
 * offers only who reads the table and the row.
 */
describe('E2E Row Mention Candidates Controller', () => {
  beforeEach(resetIsolationSuite)

  async function boardWithRow(): Promise<{
    alpha: Awaited<ReturnType<typeof createIsolatedWorkspace>>
    slug: string
    rowId: string
  }> {
    const alpha = await createIsolatedWorkspace({
      slug: 'alpha',
      permissionSlugs: [
        'CREATE_TABLE',
        'VIEW_TABLE',
        'UPDATE_TABLE',
        'CREATE_ROW',
        'VIEW_ROW',
      ],
    })
    const table = await createTableViaApi(alpha, 'Quadro')
    const row = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ nome: 'Card 1' })
    expect(row.statusCode, JSON.stringify(row.body)).toBe(201)
    return { alpha, slug: table.slug, rowId: String(row.body._id) }
  }

  it('offers who reads the table and the card, not the rest of the workspace', async () => {
    const { alpha, slug, rowId } = await boardWithRow()
    // A workspace member with no capability at all: the lookup offered them.
    const { user: noAccess } = await seedUser({
      name: 'Sem Acesso Ao Card',
      email: 'sem-acesso-card@lowcodejs.test',
    })
    await joinWorkspace(alpha, String(noAccess._id))

    const response = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/${rowId}/mention-candidates`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(200)
    const names = response.body.data.map((user: { name: string }) => user.name)
    expect(names).toContain(alpha.member.user.name)
    expect(names).not.toContain('Sem Acesso Ao Card')
    // Only `_id` and `name`, like the lookup: no e-mail.
    expect(JSON.stringify(response.body)).not.toContain('@lowcodejs.test')
  })

  it('404 ROW_NOT_FOUND for a row the table does not have', async () => {
    const { alpha, slug } = await boardWithRow()

    const response = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/507f1f77bcf86cd799439011/mention-candidates`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })
})
