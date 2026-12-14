import { FIELD_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

const TREE = [
  {
    id: 'artigos',
    label: 'Artigos',
    children: [{ id: 'web', label: 'Web', children: [] }],
  },
  { id: 'livros', label: 'Livros', children: [] },
]

async function seedFolders(): Promise<{
  cookies: string[]
  fieldId: string
  create: (pastas: string[]) => Promise<string>
}> {
  const { cookies, user } = await createAuthenticatedUser()
  const { fields } = await seedTable({
    owner: user._id,
    fields: [
      fieldPayload({ name: 'Nome', slug: 'nome' }),
      fieldPayload({
        name: 'Pastas',
        slug: 'pastas',
        type: FIELD_TYPE.CATEGORY,
        multiple: true,
        showInFilter: true,
        category: TREE,
      }),
    ],
  })
  const field = fields.find((entry) => entry.slug === 'pastas')

  async function create(pastas: string[]): Promise<string> {
    const response = await supertest(kernel.server)
      .post('/tables/products/rows')
      .set('Cookie', cookies)
      .send({ nome: 'Doc', pastas })
    return String(response.body._id)
  }

  return { cookies, fieldId: String(field?._id), create }
}

describe('E2E Bulk Category Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('adds a folder without removing the others, and removes one', async () => {
    const { cookies, fieldId, create } = await seedFolders()
    const first = await create(['livros'])
    const second = await create([])

    const added = await supertest(kernel.server)
      .patch('/tables/products/rows/bulk-category')
      .set('Cookie', cookies)
      .send({ ids: [first, second], fieldId, addIds: ['web'] })

    expect(added.statusCode).toBe(200)
    expect(added.body.modified).toBe(2)

    const row = await supertest(kernel.server)
      .get(`/tables/products/rows/${first}`)
      .set('Cookie', cookies)
    expect([...row.body.pastas].sort()).toEqual(['livros', 'web'])

    const removed = await supertest(kernel.server)
      .patch('/tables/products/rows/bulk-category')
      .set('Cookie', cookies)
      .send({ ids: [first], fieldId, removeIds: ['livros'] })
    expect(removed.statusCode).toBe(200)

    const after = await supertest(kernel.server)
      .get(`/tables/products/rows/${first}`)
      .set('Cookie', cookies)
    expect(after.body.pastas).toEqual(['web'])
  })

  it('answers 404 FIELD_NOT_FOUND for a field that is not CATEGORY', async () => {
    const { cookies, create } = await seedFolders()
    const id = await create([])

    const response = await supertest(kernel.server)
      .patch('/tables/products/rows/bulk-category')
      .set('Cookie', cookies)
      .send({ ids: [id], fieldId: '507f1f77bcf86cd799439011', addIds: ['web'] })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('FIELD_NOT_FOUND')
  })

  it('reports an unknown folder per row and keeps the value', async () => {
    const { cookies, fieldId, create } = await seedFolders()
    const id = await create(['livros'])

    const response = await supertest(kernel.server)
      .patch('/tables/products/rows/bulk-category')
      .set('Cookie', cookies)
      .send({ ids: [id], fieldId, addIds: ['nao-existe'] })

    expect(response.statusCode).toBe(200)
    expect(response.body.modified).toBe(0)
    expect(response.body.errors[id]).toBeDefined()
  })
})
