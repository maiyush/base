import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { provisionTable } from '#tests/table-api-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

describe('E2E Field Suggest Slug Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('suggests a unique slug from the name', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedTable({
      owner: user._id,
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
    })

    const free = await supertest(kernel.server)
      .post(`/tables/${table.slug}/fields/suggest-slug`)
      .set('Cookie', cookies)
      .send({ name: 'Data de Nascimento' })
    expect(free.statusCode).toBe(200)
    expect(free.body.slug).toBe('data-de-nascimento')

    const taken = await supertest(kernel.server)
      .post(`/tables/${table.slug}/fields/suggest-slug`)
      .set('Cookie', cookies)
      .send({ name: 'Nome' })
    expect(taken.statusCode).toBe(200)
    expect(taken.body.slug).not.toBe('nome')
    expect(taken.body.slug).toMatch(/^nome/)
  })

  it('normalizes accents and spaces; the slug of the nome field gets a suffix', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Sugere')
    const suggest = (name: string): supertest.Test =>
      supertest(kernel.server)
        .post(`/tables/${table.slug}/fields/suggest-slug`)
        .set('Cookie', cookies)
        .send({ name })

    const fresh = await suggest('Data de Nascimento')
    const taken = await suggest('Nome')

    expect(fresh.body).toEqual({ slug: 'data-de-nascimento' })
    expect(taken.body).toEqual({ slug: 'nome-2' })
  })

  it('422 VALIDATION_ERROR without name', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Sugere Neg')

    const response = await supertest(kernel.server)
      .post(`/tables/${table.slug}/fields/suggest-slug`)
      .set('Cookie', cookies)
      .send({})

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('requires authentication', async () => {
    const response = await supertest(kernel.server)
      .post('/tables/products/fields/suggest-slug')
      .send({ name: 'x' })
    expect(response.statusCode).toBe(401)
  })
})
