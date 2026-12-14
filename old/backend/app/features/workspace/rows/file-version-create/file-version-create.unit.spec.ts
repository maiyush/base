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

import WorkspaceRowFileVersionCreateUseCase from './file-version-create.use-case'

const ROW_ID = '00000000000000000000aa01'
const FILE = FieldFactory.makeField({
  _id: 'f-arquivo',
  slug: 'arquivo',
  type: FIELD_TYPE.FILE,
})
const TABLE = TableFactory.makeTable({ slug: 'documentos', fields: [FILE] })

/** An upload finished by `owner`, in the memory storage. */
async function upload(w: MemoryWorld, owner: string): Promise<string> {
  const id = w.storages.nextId()
  await w.storages.create(
    Storage.stored({
      id,
      filename: `acme/${id}.pdf`,
      mimetype: 'application/pdf',
      originalName: 'v.pdf',
      size: 10,
      location: STORAGE_LOCATION.LOCAL,
      partSize: null,
      optimization: STORAGE_OPTIMIZATION.SKIPPED,
      owner,
    }),
  )
  return id
}

/** `documentos` with one row whose file is `current`. */
function seedRow(w: MemoryWorld, current: string): void {
  w.tables.seed(TABLE)
  w.rows.seed('documentos', {
    _id: ROW_ID,
    arquivo: [current],
    creator: 'u-1',
    trashedAt: null,
  })
}

const BASE = {
  slug: 'documentos',
  _id: ROW_ID,
  fieldId: 'f-arquivo',
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
  __isOwner: true,
}

describe('rows > file-version-create', () => {
  it('swaps the file and keeps the previous one as a version', async () => {
    const w = new MemoryWorld()
    const first = await upload(w, 'u-1')
    const second = await upload(w, 'u-1')
    seedRow(w, first)

    const result = await w
      .build(WorkspaceRowFileVersionCreateUseCase)
      .execute({ ...BASE, storage: second })

    expect(result.isRight()).toBe(true)
    const versions = await w.fileVersions.listOf({
      table: TABLE._id,
      row: ROW_ID,
      field: 'f-arquivo',
    })
    expect(versions.map((version) => version.storage)).toEqual([first])
    expect(versions[0]?.author).toBe('u-1')
  })

  it("answers 422 for someone else's upload and keeps the file", async () => {
    const w = new MemoryWorld()
    seedRow(w, 'placeholder')
    const alien = await upload(w, 'u-2')

    const result = await w
      .build(WorkspaceRowFileVersionCreateUseCase)
      .execute({ ...BASE, storage: alien })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'FILE_VERSION_STORAGE_UNKNOWN',
    })
    expect(w.rows.of('documentos')[0]?.['arquivo']).toEqual(['placeholder'])
  })

  it('answers 404 FIELD_NOT_FOUND for a field that is not a FILE', async () => {
    const w = new MemoryWorld()
    seedRow(w, 'placeholder')
    const mine = await upload(w, 'u-1')

    const result = await w
      .build(WorkspaceRowFileVersionCreateUseCase)
      .execute({ ...BASE, fieldId: 'nada', storage: mine })

    expect(result.value).toMatchObject({ status: 404, code: 'FIELD_NOT_FOUND' })
  })
})
