/// <reference types="vite/client" />
import type { GroupConfiguration } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { beforeAll, describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { RowRepository } from '#repositories/row/row.repository'
import RowQueryService from '#services/row-query/row-query.service'
import { provide, useContainer } from '#tests/di-fixtures'

/**
 * A password field stores the bcrypt hash. Masked in the response, it still
 * answered a filter or a search: which rows matched `?senha=$2b$12$a` (and
 * `meta.total`) gave the hash away one character at a time.
 */

beforeAll(async () => {
  await useContainer()
})

function makeBuilder(): RowQueryService {
  return configureServiceTest({
    service: RowQueryService,
    mocks: [provide(RowRepository, new RowMemoryRepository())],
  })
}

const name = FieldFactory.makeTextShortField({ slug: 'nome' })
const password = FieldFactory.makePasswordField({ slug: 'senha' })
const access = FieldFactory.makeFieldGroupField('acessos')
const groups: GroupConfiguration[] = [
  {
    slug: 'acessos',
    name: 'Acessos',
    fields: [
      FieldFactory.makeTextShortField({ slug: 'login' }),
      FieldFactory.makePasswordField({ slug: 'segredo' }),
    ],
    _schema: {},
  },
]

describe('row-query > password fields are never predicates', () => {
  it('ignores a filter on a password field and keeps the others', async () => {
    const built = await makeBuilder().build(
      { senha: '$2b$12$a', nome: 'ana' },
      [name, password],
    )

    if (built.isLeft()) throw new Error('no overflow expected')
    expect(built.value).not.toHaveProperty('senha')
    expect(built.value).toHaveProperty('nome')
  })

  it('ignores a filter on a password subfield of a group', async () => {
    const built = await makeBuilder().build(
      { 'acessos-segredo': '$2b$12$a', 'acessos-login': 'ana' },
      [access],
      groups,
    )

    if (built.isLeft()) throw new Error('no overflow expected')
    expect(built.value).not.toHaveProperty(['acessos.segredo'])
    expect(built.value).toHaveProperty(['acessos.login'])
  })

  it('leaves password fields out of the search', async () => {
    const built = await makeBuilder().build(
      { search: '$2b$12$' },
      [name, password, access],
      groups,
    )

    if (built.isLeft()) throw new Error('no overflow expected')
    const serialized = JSON.stringify(built.value)
    expect(serialized).toContain('"nome"')
    expect(serialized).toContain('"acessos.login"')
    expect(serialized).not.toContain('"senha"')
    expect(serialized).not.toContain('"acessos.segredo"')
  })
})
