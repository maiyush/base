import {
  FIELD_TYPE,
  STORAGE_LOCATION,
  STORAGE_OPTIMIZATION,
} from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { Storage } from '#domain/storage/storage.entity'
import { actorOf } from '#tests/actor-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { seedUser } from '#tests/user-fixtures'

import WorkspaceRowFileVersionsUseCase from './file-versions.use-case'

const ROW_ID = '00000000000000000000aa01'
const FILE = FieldFactory.makeField({
  _id: 'f-arquivo',
  slug: 'arquivo',
  type: FIELD_TYPE.FILE,
})
const TABLE = TableFactory.makeTable({ slug: 'documentos', fields: [FILE] })

/** An upload in the memory storage. */
async function upload(w: MemoryWorld): Promise<string> {
  const id = w.storages.nextId()
  await w.storages.create(
    Storage.stored({
      id,
      filename: `acme/${id}.pdf`,
      mimetype: 'application/pdf',
      originalName: `${id}.pdf`,
      size: 10,
      location: STORAGE_LOCATION.LOCAL,
      partSize: null,
      optimization: STORAGE_OPTIMIZATION.SKIPPED,
      owner: 'u-1',
    }),
  )
  return id
}

const PAYLOAD = {
  slug: 'documentos',
  _id: ROW_ID,
  fieldId: 'f-arquivo',
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
  isOwner: true,
}

describe('rows > file-versions', () => {
  it('answers the current file and the versions with their author', async () => {
    const w = new MemoryWorld()
    const author = await seedUser(w.users, { name: 'Ana' })
    const old = await upload(w)
    const now = await upload(w)
    w.tables.seed(TABLE)
    w.rows.seed('documentos', {
      _id: ROW_ID,
      arquivo: [now],
      trashedAt: null,
    })
    await w.fileVersions.add({
      table: TABLE._id,
      row: ROW_ID,
      field: 'f-arquivo',
      storage: old,
      author: author.id,
    })

    const result = await w
      .build(WorkspaceRowFileVersionsUseCase)
      .execute(PAYLOAD)

    expect(result.isRight()).toBe(true)
    if (!result.isRight()) return
    expect(result.value.current.map((file) => file._id)).toEqual([now])
    expect(result.value.versions).toMatchObject([
      { storage: { _id: old }, author: { _id: author.id, name: 'Ana' } },
    ])
  })

  it('answers 404 for a row the guard hides', async () => {
    const w = new MemoryWorld()
    w.tables.seed(TABLE)
    w.rows.seed('documentos', { _id: ROW_ID, arquivo: [], trashedAt: null })
    w.restrictRows().hidden.add(ROW_ID)

    const result = await w
      .build(WorkspaceRowFileVersionsUseCase)
      .execute(PAYLOAD)

    expect(result.value).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
  })
})
