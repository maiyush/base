import { describe, expect, it } from 'vitest'

import { TableFactory } from '#database/factories/table.factory'

import { RowMemoryRepository } from './row.memory.repository'
import { RowRepository } from './row.repository'

const TABLE = TableFactory.makeTable({ slug: 'clientes' })

describe('RowMemoryRepository > raw read and write', () => {
  it('honors the contract: it is a RowRepository', () => {
    expect(new RowMemoryRepository()).toBeInstanceOf(RowRepository)
  })

  it('reads only the live ones and filters by equality', async () => {
    const rows = new RowMemoryRepository()
    rows.seed(
      'clientes',
      { _id: 'a', nome: 'Ana', creator: 'u-1' },
      { _id: 'b', nome: 'Bia', creator: 'u-2' },
      { _id: 'c', nome: 'Cid', trashedAt: new Date(0) },
    )

    const all = await rows.findAllRaw(TABLE)
    const own = await rows.findAllRaw(TABLE, { filter: { creator: 'u-1' } })

    expect(all.map((row) => row._id)).toEqual(['a', 'b'])
    expect(own.map((row) => row._id)).toEqual(['a'])
  })

  it('a filter operator the memory does not understand fails, instead of ignoring', async () => {
    const rows = new RowMemoryRepository()
    rows.seed('clientes', { _id: 'a', nome: 'Ana' })

    await expect(
      rows.findAllRaw(TABLE, { filter: { nome: { $regex: 'A' } } }),
    ).rejects.toThrow('$regex')
  })

  it('insertRaw refuses an unsafe key and writes the rest with the creator', async () => {
    const rows = new RowMemoryRepository()

    const refused = await rows.insertRaw(TABLE, { 'a.b': 'x' })
    const inserted = await rows.insertRaw(TABLE, { nome: 'Ana' }, 'u-1')

    expect(refused.value).toEqual({ key: 'a.b' })
    expect(inserted.isRight()).toBe(true)
    expect(rows.of('clientes')).toEqual([
      expect.objectContaining({ nome: 'Ana', creator: 'u-1' }),
    ])
  })

  it('renameField takes the value to the new slug', async () => {
    const rows = new RowMemoryRepository()
    rows.seed('clientes', { _id: 'a', nome: 'Ana' })

    await rows.renameField(TABLE, 'nome', 'titulo')

    expect(rows.of('clientes')).toEqual([{ _id: 'a', titulo: 'Ana' }])
  })
})

describe('RowRepository.unsafeRawDocumentKey', () => {
  it.each(['endereco.rua', '$where', 'total$'])(
    'refuses the key %s before touching the collection',
    (key) => {
      expect(RowRepository.unsafeRawDocumentKey({ [key]: 'x' })).toBe(key)
    },
  )

  it('accepts the document the import package produces', () => {
    expect(
      RowRepository.unsafeRawDocumentKey({
        nome: 'Kirby',
        creator: 'u1',
        trashedAt: null,
      }),
    ).toBeNull()
  })
})
