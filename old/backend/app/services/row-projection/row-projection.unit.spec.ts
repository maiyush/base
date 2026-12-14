import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'

import RowProjectionService from './row-projection.service'

const NAME = FieldFactory.makeTextShortField({ _id: 'f-nome', slug: 'nome' })
const SECRET = FieldFactory.makePasswordField({ _id: 'f-senha', slug: 'senha' })
const TABLE = TableFactory.makeTable({
  slug: 'clientes',
  fields: [NAME, SECRET],
})

describe('RowProjectionService', () => {
  it('the detail masks the stored password', async () => {
    const projection = new MemoryWorld().build(RowProjectionService)

    const row = await projection.detail(
      makeRow({ _id: 'r-1', nome: 'Ana', senha: '$argon2id$hash' }),
      { table: TABLE, actorUserId: 'u-1' },
    )

    expect(row['nome']).toBe('Ana')
    expect(row['senha']).not.toBe('$argon2id$hash')
  })

  it('the listing drops the fields the query already hid', async () => {
    const projection = new MemoryWorld().build(RowProjectionService)

    const [row] = await projection.list(
      [makeRow({ _id: 'r-1', nome: 'Ana', senha: '$argon2id$hash' })],
      { table: TABLE, actorUserId: 'u-1', hidden: new Set(['nome']) },
    )

    expect(row).not.toHaveProperty('nome')
    expect(row?.['senha']).not.toBe('$argon2id$hash')
  })
})

describe('RowProjectionService for the visitor without a session', () => {
  const creator = { _id: 'u-1', name: 'Ana', email: 'ana@lowcodejs.test' }

  it('drops the e-mail of the user refs; a session keeps it', async () => {
    const projection = new MemoryWorld().build(RowProjectionService)

    const visitor = await projection.detail(
      makeRow({ _id: 'r-1', nome: 'Ana', creator: { ...creator } }),
      { table: TABLE, actorUserId: undefined },
    )
    const signedIn = await projection.detail(
      makeRow({ _id: 'r-1', nome: 'Ana', creator: { ...creator } }),
      { table: TABLE, actorUserId: 'u-2' },
    )

    expect(JSON.stringify(visitor)).not.toContain(creator.email)
    expect(JSON.stringify(visitor)).toContain(creator.name)
    expect(JSON.stringify(signedIn)).toContain(creator.email)
  })
})
