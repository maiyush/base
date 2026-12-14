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

import WorkspaceRowFileVersionRestoreUseCase from './file-version-restore.use-case'

const ROW_ID = '00000000000000000000aa01'
const OLD = '00000000000000000000bb01'
const NOW = '00000000000000000000bb02'
const FILE = FieldFactory.makeField({
  _id: 'f-arquivo',
  slug: 'arquivo',
  type: FIELD_TYPE.FILE,
})
const TABLE = TableFactory.makeTable({ slug: 'documentos', fields: [FILE] })
const TARGET = { table: TABLE._id, row: ROW_ID, field: 'f-arquivo' }

/** A finished upload of `u-1` with the given id. */
async function upload(w: MemoryWorld, id: string): Promise<void> {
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
}

/** `documentos` with the row on `NOW` and `OLD` kept as a version. */
async function world(): Promise<{ w: MemoryWorld; versionId: string }> {
  const w = new MemoryWorld()
  await upload(w, OLD)
  await upload(w, NOW)
  w.tables.seed(TABLE)
  w.rows.seed('documentos', {
    _id: ROW_ID,
    arquivo: [NOW],
    creator: 'u-1',
    trashedAt: null,
  })
  await w.fileVersions.add({ ...TARGET, storage: OLD, author: 'u-2' })
  const [version] = await w.fileVersions.listOf(TARGET)
  return { w, versionId: version?._id ?? '' }
}

const BASE = {
  slug: 'documentos',
  _id: ROW_ID,
  fieldId: 'f-arquivo',
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
  __isOwner: true,
}

describe('rows > file-version-restore', () => {
  it('brings the version back and keeps the current file in its place', async () => {
    const { w, versionId } = await world()

    const result = await w
      .build(WorkspaceRowFileVersionRestoreUseCase)
      .execute({ ...BASE, versionId })

    expect(result.value).toMatchObject({ _id: ROW_ID })
    expect(w.rows.of('documentos')[0]?.['arquivo']).toEqual([OLD])
    const versions = await w.fileVersions.listOf(TARGET)
    expect(versions.map((version) => version.storage)).toEqual([NOW])
  })

  it('answers 404 FILE_VERSION_NOT_FOUND for a version of another file', async () => {
    const { w } = await world()

    const result = await w
      .build(WorkspaceRowFileVersionRestoreUseCase)
      .execute({ ...BASE, versionId: '00000000000000000000cc09' })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'FILE_VERSION_NOT_FOUND',
    })
    expect(w.rows.of('documentos')[0]?.['arquivo']).toEqual([NOW])
  })
})
