import { Readable } from 'node:stream'

import { STORAGE_LOCATION, STORAGE_OPTIMIZATION } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'

import { Storage } from '#domain/storage/storage.entity'
import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { StorageRepository } from '#repositories/storage/storage.repository'
import I18nService from '#services/i18n/i18n.service'
import { StorageContract } from '#services/storage/storage.contract'
import type { StorageReadResponse } from '#services/storage/storage.contract'
import { provide } from '#tests/di-fixtures'
import { OWNER } from '#tests/storage-fixtures'

import {
  EXPORT_FILES_MAX_COUNT,
  EXPORT_MANIFEST_ENTRY,
  EXPORT_PACKAGE_ENTRY,
} from './export-files.service'
import ExportFilesService from './export-files.service'
import type { ExportFileRef } from './export-table.types'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

/** The bytes driver: what exists, and what was opened and in which order. */
class FakeDriver {
  readonly opened: string[] = []
  open = 0
  maxOpen = 0

  constructor(private readonly bytes: Map<string, string>) {}

  async exists(filename: string): Promise<boolean> {
    return this.bytes.has(filename)
  }

  async read(filename: string): Promise<StorageReadResponse> {
    const content = this.bytes.get(filename)
    if (content === undefined) throw new Error(`sem binario: ${filename}`)
    this.opened.push(filename)
    this.open++
    this.maxOpen = Math.max(this.maxOpen, this.open)
    const release = (): void => {
      this.open--
    }
    const stream = Readable.from(
      (async function* (): AsyncGenerator<Buffer> {
        yield Buffer.from(content)
        release()
      })(),
    )
    return { stream, size: content.length, mimetype: 'text/plain' }
  }
}

class FakeStorage {
  constructor(readonly driver: FakeDriver) {}
  forDriver(): FakeDriver {
    return this.driver
  }
}

async function seed(
  storages: StorageMemoryRepository,
  bytes: Map<string, string>,
  input: { originalName: string; content: string; withBinary?: boolean },
): Promise<string> {
  const id = storages.nextId()
  const filename = `acme/${id}`
  await storages.create(
    Storage.stored({
      id,
      filename,
      mimetype: 'text/plain',
      originalName: input.originalName,
      size: input.content.length,
      location: STORAGE_LOCATION.LOCAL,
      partSize: null,
      optimization: STORAGE_OPTIMIZATION.SKIPPED,
      owner: OWNER,
    }),
  )
  if (input.withBinary !== false) bytes.set(filename, input.content)
  return id
}

function setup(): {
  readonly storages: StorageMemoryRepository
  readonly bytes: Map<string, string>
  readonly driver: FakeDriver
  readonly files: ExportFilesService
} {
  const storages = new StorageMemoryRepository()
  const bytes = new Map<string, string>()
  const driver = new FakeDriver(bytes)
  return {
    storages,
    bytes,
    driver,
    files: configureServiceTest({
      service: ExportFilesService,
      mocks: [
        provide(StorageRepository, storages),
        provide(StorageContract, new FakeStorage(driver)),
      ],
    }),
  }
}

function ref(
  storageId: string,
  extra: Partial<ExportFileRef> = {},
): ExportFileRef {
  return {
    tableSlug: 'tarefas',
    rowId: 'row-1',
    fieldSlug: 'anexos',
    storageId,
    ...extra,
  }
}

async function readZip(stream: Readable): Promise<JSZip> {
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(Buffer.from(chunk))
  return JSZip.loadAsync(Buffer.concat(chunks))
}

describe('export with files > ExportFilesService', () => {
  it('puts the package, the manifest and each attachment in the row and field path', async () => {
    const { storages, bytes, files } = setup()
    const a = await seed(storages, bytes, {
      originalName: 'contrato.pdf',
      content: 'AAA',
    })
    const b = await seed(storages, bytes, {
      originalName: 'foto.png',
      content: 'BBB',
    })

    const plan = await files.plan(t, [
      ref(a),
      ref(b, { rowId: 'row-2', groupItem: 'item-9', fieldSlug: 'foto' }),
    ])
    if (plan.isLeft()) throw new Error('plano recusado')
    const zip = await readZip(
      files.archive({ packageJson: '{"ok":true}', plan: plan.value }),
    )

    expect(Object.keys(zip.files).sort()).toEqual(
      [
        EXPORT_MANIFEST_ENTRY,
        'arquivos/tarefas/row-1/anexos/contrato.pdf',
        'arquivos/tarefas/row-2/item-9/foto/foto.png',
        EXPORT_PACKAGE_ENTRY,
      ].sort(),
    )
    expect(
      await zip
        .file('arquivos/tarefas/row-1/anexos/contrato.pdf')
        ?.async('string'),
    ).toBe('AAA')
    expect(await zip.file(EXPORT_PACKAGE_ENTRY)?.async('string')).toBe(
      '{"ok":true}',
    )

    const manifest = JSON.parse(
      (await zip.file(EXPORT_MANIFEST_ENTRY)?.async('string')) ?? '{}',
    )
    expect(manifest.files).toHaveLength(2)
    expect(manifest.files[1]).toMatchObject({
      tableSlug: 'tarefas',
      rowId: 'row-2',
      groupItem: 'item-9',
      fieldSlug: 'foto',
      path: 'arquivos/tarefas/row-2/item-9/foto/foto.png',
      originalName: 'foto.png',
      mimetype: 'text/plain',
      size: 3,
    })
    expect(manifest.skipped).toEqual([])
  })

  it('a malicious name does not leave the field folder and a repeated name gets a number', async () => {
    const { storages, bytes, files } = setup()
    const evil = await seed(storages, bytes, {
      originalName: '../../etc/passwd',
      content: 'x',
    })
    const same1 = await seed(storages, bytes, {
      originalName: 'a.txt',
      content: '1',
    })
    const same2 = await seed(storages, bytes, {
      originalName: 'a.txt',
      content: '2',
    })

    const plan = await files.plan(t, [ref(evil), ref(same1), ref(same2)])
    if (plan.isLeft()) throw new Error('plano recusado')

    expect(plan.value.entries.map((entry) => entry.path)).toEqual([
      'arquivos/tarefas/row-1/anexos/_.._etc_passwd',
      'arquivos/tarefas/row-1/anexos/a.txt',
      'arquivos/tarefas/row-1/anexos/2-a.txt',
    ])
  })

  it('an attachment without a binary or without a record stays out and goes into the manifest', async () => {
    const { storages, bytes, files } = setup()
    const ok = await seed(storages, bytes, {
      originalName: 'ok.txt',
      content: 'ok',
    })
    const lost = await seed(storages, bytes, {
      originalName: 'perdido.txt',
      content: 'p',
      withBinary: false,
    })

    const plan = await files.plan(t, [ref(ok), ref(lost), ref('inexistente')])
    if (plan.isLeft()) throw new Error('plano recusado')

    expect(plan.value.entries).toHaveLength(1)
    expect(plan.value.skipped.map((skip) => skip.ref.storageId)).toEqual([
      lost,
      'inexistente',
    ])
    const zip = await readZip(
      files.archive({ packageJson: '{}', plan: plan.value }),
    )
    const manifest = JSON.parse(
      (await zip.file(EXPORT_MANIFEST_ENTRY)?.async('string')) ?? '{}',
    )
    expect(manifest.skipped).toHaveLength(2)
    expect(manifest.skipped[0].reason).toBe('FILE_NOT_FOUND')
  })

  it('refuses above the file ceiling without querying any record', async () => {
    const { files } = setup()
    const refs = Array.from({ length: EXPORT_FILES_MAX_COUNT + 1 }, (_, i) =>
      ref(`id-${i}`),
    )

    const plan = await files.plan(t, refs)

    expect(plan.isLeft()).toBe(true)
    expect(plan.value).toMatchObject({
      status: 422,
      code: 'EXPORT_FILES_LIMIT_EXCEEDED',
    })
  })

  it('opens one binary at a time, at read time, and not all at once', async () => {
    const { storages, bytes, driver, files } = setup()
    const ids: string[] = []
    for (let i = 0; i < 6; i++) {
      ids.push(
        await seed(storages, bytes, {
          originalName: `f${i}.txt`,
          content: `conteudo-${i}`,
        }),
      )
    }
    const plan = await files.plan(
      t,
      ids.map((id) => ref(id)),
    )
    if (plan.isLeft()) throw new Error('plano recusado')

    const stream = files.archive({ packageJson: '{}', plan: plan.value })
    expect(driver.opened).toEqual([])

    await readZip(stream)

    expect(driver.opened).toHaveLength(6)
    expect(driver.maxOpen).toBe(1)
  })
})
